import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { vehicleState } from '../state/worldState';

const MAX_SEGMENTS = 900; // Ring buffer capacity (shared between left & right rear tires -> ~450 dual steps)
const MARK_HALF_WIDTH = 0.21;
const MAX_AGE_SECONDS = 16.0;
const MIN_STEP_DIST = 0.38;
const MAX_STEP_GAP = 4.5; // Prevents stretched ribbons across Fast Travel or teleports

const SKID_VERTEX_SHADER = /* glsl */ `
  attribute float aBirth;
  attribute float aStrength;
  uniform float uTime;
  uniform float uMaxAge;
  varying float vFade;

  void main() {
    float age = uTime - aBirth;
    float fade = 1.0 - smoothstep(uMaxAge * 0.45, uMaxAge, age);
    vFade = fade * aStrength * step(0.0, age) * step(age, uMaxAge);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKID_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  varying float vFade;

  void main() {
    if (vFade <= 0.008) discard;
    gl_FragColor = vec4(0.06, 0.065, 0.075, vFade * 0.62);
  }
`;

interface TirePrevPoint {
  valid: boolean;
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
}

export function TireMarks() {
  const meshRef = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);
  const cursorRef = useRef(0);
  const prevLeft = useRef<TirePrevPoint>({ valid: false, x: 0, y: 0, z: 0, rx: 1, rz: 0 });
  const prevRight = useRef<TirePrevPoint>({ valid: false, x: 0, y: 0, z: 0, rx: 1, rz: 0 });

  // Pre-allocated ring buffer geometry (zero GC per frame, zero memory leaks)
  const { geometry, material, positions, births, strengths } = useMemo(() => {
    const vertCount = MAX_SEGMENTS * 4;
    const positions = new Float32Array(vertCount * 3);
    const births = new Float32Array(vertCount);
    const strengths = new Float32Array(vertCount);
    const indices = new Uint32Array(MAX_SEGMENTS * 6);

    births.fill(-999);
    strengths.fill(0);

    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const vb = i * 4;
      const ib = i * 6;
      indices[ib + 0] = vb + 0;
      indices[ib + 1] = vb + 1;
      indices[ib + 2] = vb + 2;
      indices[ib + 3] = vb + 2;
      indices[ib + 4] = vb + 1;
      indices[ib + 5] = vb + 3;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aBirth', new THREE.BufferAttribute(births, 1));
    geometry.setAttribute('aStrength', new THREE.BufferAttribute(strengths, 1));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: SKID_VERTEX_SHADER,
      fragmentShader: SKID_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uMaxAge: { value: MAX_AGE_SECONDS },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    });

    return { geometry, material, positions, births, strengths };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const now = timeRef.current;
    material.uniforms.uTime.value = now;

    // Emit dark rubber skid marks on asphalt when drifting or hard braking!
    const shouldMark =
      vehicleState.onRoad &&
      vehicleState.totalSpeed > 5.0 &&
      (vehicleState.isDrifting || vehicleState.isHardBraking);

    if (!shouldMark) {
      prevLeft.current.valid = false;
      prevRight.current.valid = false;
      return;
    }

    const strength = vehicleState.isDrifting
      ? Math.min(1, 0.45 + vehicleState.lateralSlip / 10)
      : 0.58;

    let dirty = false;

    const emitForTire = (
      prev: TirePrevPoint,
      x: number,
      y: number,
      z: number,
      rx: number,
      rz: number
    ) => {
      const myY = y + 0.06;
      if (!prev.valid) {
        prev.valid = true;
        prev.x = x;
        prev.y = myY;
        prev.z = z;
        prev.rx = rx;
        prev.rz = rz;
        return;
      }

      const d = Math.hypot(x - prev.x, z - prev.z);
      if (d < MIN_STEP_DIST) return;
      if (d > MAX_STEP_GAP) {
        prev.x = x;
        prev.y = myY;
        prev.z = z;
        prev.rx = rx;
        prev.rz = rz;
        return;
      }

      const slot = cursorRef.current;
      cursorRef.current = (cursorRef.current + 1) % MAX_SEGMENTS;
      const vb = slot * 4;
      const pOff = vb * 3;

      // Quad edge A (previous contact) -> edge B (current contact)
      positions[pOff + 0] = prev.x - prev.rx * MARK_HALF_WIDTH;
      positions[pOff + 1] = prev.y;
      positions[pOff + 2] = prev.z - prev.rz * MARK_HALF_WIDTH;

      positions[pOff + 3] = prev.x + prev.rx * MARK_HALF_WIDTH;
      positions[pOff + 4] = prev.y;
      positions[pOff + 5] = prev.z + prev.rz * MARK_HALF_WIDTH;

      positions[pOff + 6] = x - rx * MARK_HALF_WIDTH;
      positions[pOff + 7] = myY;
      positions[pOff + 8] = z - rz * MARK_HALF_WIDTH;

      positions[pOff + 9] = x + rx * MARK_HALF_WIDTH;
      positions[pOff + 10] = myY;
      positions[pOff + 11] = z + rz * MARK_HALF_WIDTH;

      for (let k = 0; k < 4; k++) {
        births[vb + k] = now;
        strengths[vb + k] = strength;
      }

      prev.x = x;
      prev.y = myY;
      prev.z = z;
      prev.rx = rx;
      prev.rz = rz;
      dirty = true;
    };

    const rx = Math.cos(vehicleState.heading);
    const rz = -Math.sin(vehicleState.heading);

    emitForTire(
      prevLeft.current,
      vehicleState.rearLeft.x,
      vehicleState.rearLeft.y,
      vehicleState.rearLeft.z,
      rx,
      rz
    );
    emitForTire(
      prevRight.current,
      vehicleState.rearRight.x,
      vehicleState.rearRight.y,
      vehicleState.rearRight.z,
      rx,
      rz
    );

    if (dirty) {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aBirth.needsUpdate = true;
      geometry.attributes.aStrength.needsUpdate = true;
    }
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}
