import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { vehicleState } from '../state/worldState';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  growFactor: number;
}

const MAX_SMOKE = 120; // Soft white asphalt drift smoke puffs
const MAX_DUST = 110;  // Warm surface-colored off-road dust / snow spray + boost embers

function createPool(size: number): ParticleSlot[] {
  return Array.from({ length: size }, () => ({
    active: false,
    x: 0,
    y: -200,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.7,
    baseScale: 0.5,
    growFactor: 2.0,
  }));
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

  // Pre-allocated geometries, materials & scratch objects (zero leaks, zero GC!)
  const assets = useMemo(() => {
    const geo = new THREE.DodecahedronGeometry(0.52, 0);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      roughness: 1,
    });
    const dustMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      roughness: 1,
    });
    return { geo, smokeMat, dustMat };
  }, []);

  const scratch = useMemo(
    () => ({
      obj: new THREE.Object3D(),
      color: new THREE.Color(),
    }),
    []
  );

  // Initialize instance color buffer safely on mount
  useEffect(() => {
    if (dustRef.current) {
      scratch.color.set('#d2a679');
      for (let i = 0; i < MAX_DUST; i++) {
        dustRef.current.setColorAt(i, scratch.color);
      }
      if (dustRef.current.instanceColor) {
        dustRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [scratch]);

  useEffect(() => {
    return () => {
      assets.geo.dispose();
      assets.smokeMat.dispose();
      assets.dustMat.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const c = cursors.current;
    const { obj, color } = scratch;

    const fwdX = -Math.sin(vehicleState.heading);
    const fwdZ = -Math.cos(vehicleState.heading);
    const rightX = Math.cos(vehicleState.heading);
    const rightZ = -Math.sin(vehicleState.heading);

    // 1) Spawn crisp white tire smoke bursts during asphalt drifts / hard braking
    if (
      vehicleState.onRoad &&
      vehicleState.totalSpeed > 6 &&
      (vehicleState.isDrifting || vehicleState.isHardBraking)
    ) {
      const rate = vehicleState.isDrifting ? 0.028 : 0.055;
      c.smokeAccum += dt;
      if (c.smokeAccum >= rate) {
        c.smokeAccum = 0;
        const tires = [vehicleState.rearLeft, vehicleState.rearRight];
        for (let t = 0; t < 2; t++) {
          const tire = tires[t];
          const slot = smokePool[c.smoke++ % MAX_SMOKE];
          slot.active = true;
          slot.x = tire.x + (Math.random() - 0.5) * 0.25;
          slot.y = tire.y + 0.22;
          slot.z = tire.z + (Math.random() - 0.5) * 0.25;
          slot.vx = -fwdX * 1.4 + (Math.random() - 0.5) * 2.1;
          slot.vy = 1.0 + Math.random() * 1.4;
          slot.vz = -fwdZ * 1.4 + (Math.random() - 0.5) * 2.1;
          slot.life = 0;
          slot.maxLife = 0.55 + Math.random() * 0.35;
          slot.baseScale = vehicleState.isDrifting ? 0.62 + Math.random() * 0.32 : 0.42;
          slot.growFactor = 2.4;
        }
      }
    }

    // 2) Spawn surface-matched off-road dust / snow trails behind rear wheels!
    if (!vehicleState.onRoad && vehicleState.totalSpeed > 4.5 && dustRef.current) {
      const speedNorm = Math.min(1, vehicleState.totalSpeed / 36);
      const rate = 0.075 - speedNorm * 0.042;
      c.dustAccum += dt;
      if (c.dustAccum >= rate) {
        c.dustAccum = 0;
        const tint =
          vehicleState.surface === 'snow'
            ? '#e2eef8'
            : vehicleState.surface === 'sand'
              ? '#dfb073'
              : '#b89b6e';
        color.set(tint);
        const tires = [vehicleState.rearLeft, vehicleState.rearRight];
        for (let t = 0; t < 2; t++) {
          const tire = tires[t];
          const idx = c.dust++ % MAX_DUST;
          const slot = dustPool[idx];
          slot.active = true;
          slot.x = tire.x + (Math.random() - 0.5) * 0.4;
          slot.y = tire.y + 0.26;
          slot.z = tire.z + (Math.random() - 0.5) * 0.4;
          slot.vx = -fwdX * (1.2 + speedNorm * 2.4) + (Math.random() - 0.5) * 2.6;
          slot.vy = 1.2 + Math.random() * 1.9;
          slot.vz = -fwdZ * (1.2 + speedNorm * 2.4) + (Math.random() - 0.5) * 2.6;
          slot.life = 0;
          slot.maxLife = 0.6 + Math.random() * 0.4;
          slot.baseScale = 0.55 + speedNorm * 0.55;
          slot.growFactor = 2.6;
          dustRef.current.setColorAt(idx, color);
        }
        if (dustRef.current.instanceColor) {
          dustRef.current.instanceColor.needsUpdate = true;
        }
      }
    }

    // 3) Subtle glowing warm exhaust sparks during Nitro Boost!
    if (vehicleState.isBoosting && dustRef.current) {
      c.boostAccum += dt;
      if (c.boostAccum >= 0.032) {
        c.boostAccum = 0;
        color.set(Math.random() > 0.35 ? '#fb923c' : '#fde047');
        for (const ex of [-0.52, 0.52]) {
          const idx = c.dust++ % MAX_DUST;
          const slot = dustPool[idx];
          slot.active = true;
          slot.x = vehicleState.x - fwdX * 2.6 + rightX * ex;
          slot.y = vehicleState.y + 0.4;
          slot.z = vehicleState.z - fwdZ * 2.6 + rightZ * ex;
          slot.vx = -fwdX * 5.2 + (Math.random() - 0.5) * 1.5;
          slot.vy = 0.35 + Math.random() * 0.7;
          slot.vz = -fwdZ * 5.2 + (Math.random() - 0.5) * 1.5;
          slot.life = 0;
          slot.maxLife = 0.22 + Math.random() * 0.14;
          slot.baseScale = 0.24 + Math.random() * 0.12;
          slot.growFactor = 0.5;
          dustRef.current.setColorAt(idx, color);
        }
        if (dustRef.current.instanceColor) {
          dustRef.current.instanceColor.needsUpdate = true;
        }
      }
    }

    // Step smoke instanced pool
    if (smokeRef.current) {
      for (let i = 0; i < MAX_SMOKE; i++) {
        const s = smokePool[i];
        if (!s.active) {
          obj.position.set(0, -200, 0);
          obj.scale.setScalar(0.001);
        } else {
          s.life += dt;
          if (s.life >= s.maxLife) {
            s.active = false;
            obj.position.set(0, -200, 0);
            obj.scale.setScalar(0.001);
          } else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.z += s.vz * dt;
            s.vx *= Math.exp(-1.5 * dt);
            s.vz *= Math.exp(-1.5 * dt);
            const t = s.life / s.maxLife;
            const scale = s.baseScale * (0.65 + t * s.growFactor) * (1 - t * 0.65);
            obj.position.set(s.x, s.y, s.z);
            obj.rotation.set(t * 1.8, i * 0.7, t * 1.2);
            obj.scale.setScalar(Math.max(0.001, scale));
          }
        }
        obj.updateMatrix();
        smokeRef.current.setMatrixAt(i, obj.matrix);
      }
      smokeRef.current.instanceMatrix.needsUpdate = true;
    }

    // Step dust/snow/spark instanced pool
    if (dustRef.current) {
      for (let i = 0; i < MAX_DUST; i++) {
        const s = dustPool[i];
        if (!s.active) {
          obj.position.set(0, -200, 0);
          obj.scale.setScalar(0.001);
        } else {
          s.life += dt;
          if (s.life >= s.maxLife) {
            s.active = false;
            obj.position.set(0, -200, 0);
            obj.scale.setScalar(0.001);
          } else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.z += s.vz * dt;
            s.vx *= Math.exp(-1.8 * dt);
            s.vz *= Math.exp(-1.8 * dt);
            const t = s.life / s.maxLife;
            const scale = s.baseScale * (0.7 + t * s.growFactor) * (1 - t * 0.72);
            obj.position.set(s.x, s.y, s.z);
            obj.rotation.set(t * 2.1, i * 0.5, t * 1.4);
            obj.scale.setScalar(Math.max(0.001, scale));
          }
        }
        obj.updateMatrix();
        dustRef.current.setMatrixAt(i, obj.matrix);
      }
      dustRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="vehicle-particles">
      <instancedMesh
        ref={smokeRef}
        args={[assets.geo, assets.smokeMat, MAX_SMOKE]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={dustRef}
        args={[assets.geo, assets.dustMat, MAX_DUST]}
        frustumCulled={false}
      />
    </group>
  );
}
