import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createSoftSmokeSpriteTexture } from '../world/PuneSignTextures';
import { vehicleState } from '../state/worldState';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  baseScale: number;
  growFactor: number;
  peakAlpha: number;
  r: number;
  g: number;
  b: number;
}

const MAX_SMOKE = 120; // Soft wispy asphalt drift smoke billboards
const MAX_DUST = 120;  // Grounded radial off-road dust + tiny boost embers

const BILLBOARD_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aRot;
  attribute vec3 aColor;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    vColor = aColor;

    vec3 center = instanceMatrix[3].xyz;
    float scaleX = length(instanceMatrix[0].xyz);
    float scaleY = length(instanceMatrix[1].xyz);

    float cs = cos(aRot);
    float sn = sin(aRot);
    vec2 local = vec2(
      position.x * cs - position.y * sn,
      position.x * sn + position.y * cs
    );

    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 worldPos = center + camRight * (local.x * scaleX) + camUp * (local.y * scaleY);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const BILLBOARD_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float a = tex.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * tex.rgb, a);
  }
`;

function createPool(size: number): ParticleSlot[] {
  return Array.from({ length: size }, () => ({
    active: false,
    x: 0,
    y: -200,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rot: 0,
    vRot: 0,
    life: 0,
    maxLife: 0.55,
    baseScale: 0.35,
    growFactor: 1.6,
    peakAlpha: 0.3,
    r: 1,
    g: 1,
    b: 1,
  }));
}

interface PoolBuffers {
  geo: THREE.PlaneGeometry;
  alphaAttr: THREE.InstancedBufferAttribute;
  rotAttr: THREE.InstancedBufferAttribute;
  colorAttr: THREE.InstancedBufferAttribute;
  alphas: Float32Array;
  rots: Float32Array;
  colors: Float32Array;
}

function createPoolBuffers(count: number): PoolBuffers {
  const geo = new THREE.PlaneGeometry(1, 1);
  const alphas = new Float32Array(count);
  const rots = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  colors.fill(1);
  const alphaAttr = new THREE.InstancedBufferAttribute(alphas, 1);
  const rotAttr = new THREE.InstancedBufferAttribute(rots, 1);
  const colorAttr = new THREE.InstancedBufferAttribute(colors, 3);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  rotAttr.setUsage(THREE.DynamicDrawUsage);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aRot', rotAttr);
  geo.setAttribute('aColor', colorAttr);
  return { geo, alphaAttr, rotAttr, colorAttr, alphas, rots, colors };
}

export function Particles() {
  const smokeRef = useRef<THREE.InstancedMesh>(null);
  const dustRef = useRef<THREE.InstancedMesh>(null);

  const smokePool = useMemo(() => createPool(MAX_SMOKE), []);
  const dustPool = useMemo(() => createPool(MAX_DUST), []);

  const cursors = useRef({
    smoke: 0,
    dust: 0,
    smokeAccum: 0,
    dustAccum: 0,
    boostAccum: 0,
  });

  // Pre-allocated radial billboard sprite assets & zero-GC pool buffers
  const assets = useMemo(() => {
    const spriteTex = createSoftSmokeSpriteTexture();
    const smokeBuffers = createPoolBuffers(MAX_SMOKE);
    const dustBuffers = createPoolBuffers(MAX_DUST);
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: spriteTex } },
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dustMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: spriteTex } },
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { spriteTex, smokeBuffers, dustBuffers, smokeMat, dustMat };
  }, []);

  const scratch = useMemo(() => ({ obj: new THREE.Object3D() }), []);

  useEffect(() => {
    return () => {
      assets.smokeBuffers.geo.dispose();
      assets.dustBuffers.geo.dispose();
      assets.smokeMat.dispose();
      assets.dustMat.dispose();
      assets.spriteTex.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const c = cursors.current;
    const { obj } = scratch;

    const fwdX = -Math.sin(vehicleState.heading);
    const fwdZ = -Math.cos(vehicleState.heading);
    const rightX = Math.cos(vehicleState.heading);
    const rightZ = -Math.sin(vehicleState.heading);

    // 1) Soft wispy white tire smoke during asphalt drifts / hard braking
    if (
      vehicleState.onRoad &&
      vehicleState.totalSpeed > 5.5 &&
      (vehicleState.isDrifting || vehicleState.isHardBraking)
    ) {
      const rate = vehicleState.isDrifting ? 0.032 : 0.06;
      c.smokeAccum += dt;
      if (c.smokeAccum >= rate) {
        c.smokeAccum = 0;
        const tires = [vehicleState.rearLeft, vehicleState.rearRight];
        for (let t = 0; t < 2; t++) {
          const tire = tires[t];
          const slot = smokePool[c.smoke++ % MAX_SMOKE];
          slot.active = true;
          slot.x = tire.x + (Math.random() - 0.5) * 0.22;
          slot.y = tire.y + 0.16;
          slot.z = tire.z + (Math.random() - 0.5) * 0.22;
          slot.vx = -fwdX * 0.9 + (Math.random() - 0.5) * 1.1;
          slot.vy = 0.28 + Math.random() * 0.45;
          slot.vz = -fwdZ * 0.9 + (Math.random() - 0.5) * 1.1;
          slot.rot = Math.random() * Math.PI * 2;
          slot.vRot = (Math.random() - 0.5) * 1.6;
          slot.life = 0;
          slot.maxLife = 0.48 + Math.random() * 0.26;
          slot.baseScale = vehicleState.isDrifting ? 0.34 + Math.random() * 0.22 : 0.28;
          slot.growFactor = 1.9;
          slot.peakAlpha = vehicleState.isDrifting ? 0.32 : 0.22;
          slot.r = 0.93;
          slot.g = 0.94;
          slot.b = 0.96;
        }
      }
    }

    // 2) Subtle, grounded warm dust puffs tucked low under off-road tires
    if (!vehicleState.onRoad && vehicleState.totalSpeed > 4.0) {
      const speedNorm = Math.min(1, vehicleState.totalSpeed / 34);
      const rate = 0.068 - speedNorm * 0.032;
      c.dustAccum += dt;
      if (c.dustAccum >= rate) {
        c.dustAccum = 0;
        const r = vehicleState.surface === 'sand' ? 0.84 : 0.72;
        const g = vehicleState.surface === 'sand' ? 0.69 : 0.61;
        const b = vehicleState.surface === 'sand' ? 0.48 : 0.47;
        const tires = [vehicleState.rearLeft, vehicleState.rearRight];
        for (let t = 0; t < 2; t++) {
          const tire = tires[t];
          const slot = dustPool[c.dust++ % MAX_DUST];
          slot.active = true;
          slot.x = tire.x + (Math.random() - 0.5) * 0.28;
          slot.y = tire.y + 0.14;
          slot.z = tire.z + (Math.random() - 0.5) * 0.28;
          slot.vx = -fwdX * (0.7 + speedNorm * 1.4) + (Math.random() - 0.5) * 1.3;
          slot.vy = 0.2 + Math.random() * 0.36;
          slot.vz = -fwdZ * (0.7 + speedNorm * 1.4) + (Math.random() - 0.5) * 1.3;
          slot.rot = Math.random() * Math.PI * 2;
          slot.vRot = (Math.random() - 0.5) * 1.4;
          slot.life = 0;
          slot.maxLife = 0.44 + Math.random() * 0.22;
          slot.baseScale = 0.28 + speedNorm * 0.18;
          slot.growFactor = 1.55;
          slot.peakAlpha = 0.24 + speedNorm * 0.12;
          slot.r = r;
          slot.g = g;
          slot.b = b;
        }
      }
    }

    // 3) Crisp tiny amber exhaust sparks during Nitro Boost
    if (vehicleState.isBoosting) {
      c.boostAccum += dt;
      if (c.boostAccum >= 0.03) {
        c.boostAccum = 0;
        const warm = Math.random() > 0.35;
        for (const ex of [-0.56, 0.56]) {
          const slot = dustPool[c.dust++ % MAX_DUST];
          slot.active = true;
          slot.x = vehicleState.x - fwdX * 2.52 + rightX * ex;
          slot.y = vehicleState.y + 0.44;
          slot.z = vehicleState.z - fwdZ * 2.52 + rightZ * ex;
          slot.vx = -fwdX * 3.8 + (Math.random() - 0.5) * 0.9;
          slot.vy = 0.15 + Math.random() * 0.35;
          slot.vz = -fwdZ * 3.8 + (Math.random() - 0.5) * 0.9;
          slot.rot = Math.random() * Math.PI * 2;
          slot.vRot = (Math.random() - 0.5) * 3.0;
          slot.life = 0;
          slot.maxLife = 0.16 + Math.random() * 0.1;
          slot.baseScale = 0.15 + Math.random() * 0.08;
          slot.growFactor = 0.85;
          slot.peakAlpha = 0.68;
          slot.r = warm ? 0.99 : 1.0;
          slot.g = warm ? 0.58 : 0.88;
          slot.b = warm ? 0.22 : 0.32;
        }
      }
    }

    const stepPool = (
      mesh: THREE.InstancedMesh | null,
      pool: ParticleSlot[],
      buf: PoolBuffers,
      max: number
    ) => {
      if (!mesh) return;
      for (let i = 0; i < max; i++) {
        const s = pool[i];
        if (!s.active) {
          buf.alphas[i] = 0;
          obj.position.set(0, -200, 0);
          obj.scale.setScalar(0.001);
        } else {
          s.life += dt;
          if (s.life >= s.maxLife) {
            s.active = false;
            buf.alphas[i] = 0;
            obj.position.set(0, -200, 0);
            obj.scale.setScalar(0.001);
          } else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.z += s.vz * dt;
            s.vx *= Math.exp(-2.2 * dt);
            s.vz *= Math.exp(-2.2 * dt);
            s.rot += s.vRot * dt;

            const t = s.life / s.maxLife;
            // Smooth quick ramp-in and gentle exponential fade-out
            const fade = Math.min(1, t / 0.16) * (1 - t) * (1 - t);
            const scale = s.baseScale * (0.75 + t * s.growFactor);
            obj.position.set(s.x, s.y, s.z);
            obj.scale.setScalar(Math.max(0.001, scale));
            buf.alphas[i] = s.peakAlpha * fade;
            buf.rots[i] = s.rot;
            buf.colors[i * 3] = s.r;
            buf.colors[i * 3 + 1] = s.g;
            buf.colors[i * 3 + 2] = s.b;
          }
        }
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      buf.alphaAttr.needsUpdate = true;
      buf.rotAttr.needsUpdate = true;
      buf.colorAttr.needsUpdate = true;
    };

    stepPool(smokeRef.current, smokePool, assets.smokeBuffers, MAX_SMOKE);
    stepPool(dustRef.current, dustPool, assets.dustBuffers, MAX_DUST);
  });

  return (
    <group name="vehicle-particles">
      <instancedMesh
        ref={smokeRef}
        args={[assets.smokeBuffers.geo, assets.smokeMat, MAX_SMOKE]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={dustRef}
        args={[assets.dustBuffers.geo, assets.dustMat, MAX_DUST]}
        frustumCulled={false}
      />
    </group>
  );
}
