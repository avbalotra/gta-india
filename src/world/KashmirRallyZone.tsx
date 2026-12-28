import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hash2 } from './Biomes';
import { fbm2D, ridgedFbm2D } from './PbrTextures';
import { getTerrainHeight } from './RoadGraph';
import {
  attachSnowSssAndAoHook,
  createCabinWoodTexture,
  createContactAoTexture,
  createGulmargSignTexture,
  createHornOkPleaseTexture,
  createRallyBadgeTexture,
  createSnowPowderMaps,
  createSnowRutRoadMaps,
} from '../engine/SnowPBRMaterials';
import type { SnowSssUniforms } from '../engine/SnowPBRMaterials';
import { perfState, skyState, vehicleState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

// Smooth S-curve spine of the Gulmarg Snow Pass inside Pune's open road-free NW strip
// (minD > 120m from all OSM roads, hugging the eastern shoreline of the reflective meltwater lake!)
const PASS_Z_START = 6;
const PASS_Z_END = -414;
const PASS_LEN = PASS_Z_START - PASS_Z_END;
const ROAD_HALF_WIDTH = 6.2;

export function getGulmargCenterX(z: number): number {
  const t = Math.max(0, Math.min(1, (PASS_Z_START - z) / PASS_LEN));
  return -268 + Math.sin(t * Math.PI * 2.1) * 14.5 - t * 6.0;
}

export function getGulmargTangent(z: number): { tx: number; tz: number } {
  const eps = 1.5;
  const x0 = getGulmargCenterX(z + eps);
  const x1 = getGulmargCenterX(z - eps);
  const dx = x1 - x0;
  const dz = -eps * 2;
  const len = Math.hypot(dx, dz) || 1;
  return { tx: dx / len, tz: dz / len };
}

export function isInsideGulmargPass(x: number, z: number, pad = 0): boolean {
  if (z > PASS_Z_START + pad || z < PASS_Z_END - pad) return false;
  const cx = getGulmargCenterX(z);
  return Math.abs(x - cx) < ROAD_HALF_WIDTH + 30 + pad;
}

interface ConvoySlot {
  t: number; // 0..1 along pass
  speed: number;
  laneOffset: number;
  num: string;
  paint: string;
}

const CONVOY_DEFS: ConvoySlot[] = [
  { t: 0.16, speed: 0.032, laneOffset: -2.2, num: '12', paint: '#d97706' },
  { t: 0.42, speed: 0.029, laneOffset: -2.1, num: '19', paint: '#b91c1c' },
  { t: 0.72, speed: 0.031, laneOffset: 2.3, num: '24', paint: '#0f766e' },
];

const MAX_SPRAY = 72;

interface KashmirRallyZoneProps {
  quality: GraphicsQuality;
  visible: boolean;
}

export function KashmirRallyZone({ quality, visible }: KashmirRallyZoneProps) {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const pineLowRef = useRef<THREE.InstancedMesh>(null);
  const pineMidRef = useRef<THREE.InstancedMesh>(null);
  const snowCapRef = useRef<THREE.InstancedMesh>(null);
  const aoDiscRef = useRef<THREE.InstancedMesh>(null);
  const railPostRef = useRef<THREE.InstancedMesh>(null);
  const sprayRef = useRef<THREE.InstancedMesh>(null);
  const convoyRefs = useRef<(THREE.Group | null)[]>([]);
  const flagRefs = useRef<(THREE.Mesh | null)[]>([]);

  const snowUniforms = useRef<SnowSssUniforms>({
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.35, -0.7) },
    uSunColor: { value: new THREE.Color('#ffd9a8') },
    uSssStrength: { value: 0.52 },
    uRutAoStrength: { value: 0.28 },
    uWindAmp: { value: 0.06 },
  });

  // Procedural snow, rut road, AO, signage & cabin textures (disposed on unmount)
  const assets = useMemo(() => {
    const snowPowder = createSnowPowderMaps(8, 12);
    const rutRoad = createSnowRutRoadMaps(16);
    const contactAo = createContactAoTexture();
    const gulmargSign = createGulmargSignTexture();
    const hornPlate = createHornOkPleaseTexture();
    const cabinWood = createCabinWoodTexture();
    const badges = CONVOY_DEFS.map((c) => createRallyBadgeTexture(c.num));
    return { snowPowder, rutRoad, contactAo, gulmargSign, hornPlate, cabinWood, badges };
  }, []);

  // Curved rutted snow rally road geometry
  const roadGeo = useMemo(() => {
    const segs = 68;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const z = PASS_Z_START - f * PASS_LEN;
      const cx = getGulmargCenterX(z);
      const { tx, tz } = getGulmargTangent(z);
      const rx = -tz;
      const rz = tx;
      const y = Math.max(0.45, getTerrainHeight(cx, z)) + 0.14;
      pos.push(cx - rx * ROAD_HALF_WIDTH, y, z - rz * ROAD_HALF_WIDTH);
      pos.push(cx + rx * ROAD_HALF_WIDTH, y, z + rz * ROAD_HALF_WIDTH);
      uv.push(0, f);
      uv.push(1, f);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('uv2', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // Multi-octave fBM/ridged sculpted snow banks flanking both sides of the rally pass
  const snowBanksGeo = useMemo(() => {
    const zSegs = 64;
    const xSegs = 6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    for (const side of [-1, 1] as const) {
      const baseV = pos.length / 3;
      for (let iz = 0; iz <= zSegs; iz++) {
        const fz = iz / zSegs;
        const z = PASS_Z_START + 10 - fz * (PASS_LEN + 20);
        const cx = getGulmargCenterX(z);
        const { tx, tz } = getGulmargTangent(z);
        const rx = -tz;
        const rz = tx;

        for (let ix = 0; ix <= xSegs; ix++) {
          const fx = ix / xSegs;
          const off = ROAD_HALF_WIDTH - 0.4 + fx * 34;
          const px = cx + rx * side * off;
          const pz = z + rz * side * off;
          const baseY = Math.max(0.45, getTerrainHeight(px, pz));
          // Smooth berm crest rising beside shoulder, then tapering gracefully into terrain
          const berm = Math.sin(fx * Math.PI) * (side > 0 ? 5.8 : 2.1);
          const ridge = ridgedFbm2D(px * 0.042, pz * 0.042, 4) * 3.4 * fx * (1 - fx * 0.45);
          const drift = fbm2D(px * 0.09, pz * 0.09, 3) * 1.1;
          const endFade = Math.min(1, Math.min(fz * 8, (1 - fz) * 8));
          const h = baseY + (berm + ridge + drift) * endFade * (fx > 0 ? 1 : 0.15) - (fx === 1 ? 0.45 : 0);

          pos.push(px, h, pz);
          uv.push(fx * 2, fz * 10);
        }
      }
      const row = xSegs + 1;
      for (let iz = 0; iz < zSegs; iz++) {
        for (let ix = 0; ix < xSegs; ix++) {
          const a = baseV + iz * row + ix;
          const b = a + 1;
          const c = a + row;
          const d = c + 1;
          if (side > 0) idx.push(a, c, b, b, c, d);
          else idx.push(a, b, c, b, d, c);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('uv2', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // Deterministic instanced deodar/pine forest + timber cabins + snowguard posts
  const layout = useMemo(() => {
    const trees: { x: number; y: number; z: number; sc: number; rotY: number; col: string }[] = [];
    const railPosts: { x: number; y: number; z: number; rotY: number }[] = [];
    const cabins: { x: number; y: number; z: number; rotY: number; w: number; d: number }[] = [];

    const pineColors = ['#183a2b', '#1e4633', '#244e39', '#163427'];

    // Snow-dusted deodar/pine forest framing both sides outside driving lane
    for (let i = 0; i < 165; i++) {
      const f = i / 165;
      const z = PASS_Z_START - f * PASS_LEN;
      const cx = getGulmargCenterX(z);
      const { tx, tz } = getGulmargTangent(z);
      const side = i % 2 === 0 ? 1 : -1;
      const minOff = side > 0 ? ROAD_HALF_WIDTH + 4.8 : ROAD_HALF_WIDTH + 4.2;
      const off = minOff + hash2(i * 11.3, 41.7) * (side > 0 ? 24 : 10.5);
      const px = cx + -tz * side * off;
      const pz = z + tx * side * off;
      const y = Math.max(0.45, getTerrainHeight(px, pz));
      const sc = 0.78 + hash2(px, pz) * 0.68;
      trees.push({
        x: px,
        y,
        z: pz,
        sc,
        rotY: hash2(pz, px) * Math.PI * 2,
        col: pineColors[i % pineColors.length],
      });
    }

    // Timber alpine guardrail posts along outer bends
    for (let z = PASS_Z_START - 12; z > PASS_Z_END + 12; z -= 14) {
      const cx = getGulmargCenterX(z);
      const { tx, tz } = getGulmargTangent(z);
      const rotY = Math.atan2(-tx, -tz);
      for (const side of [-1, 1] as const) {
        const px = cx + -tz * side * (ROAD_HALF_WIDTH + 0.55);
        const pz = z + tx * side * (ROAD_HALF_WIDTH + 0.55);
        railPosts.push({ x: px, y: Math.max(0.45, getTerrainHeight(px, pz)) + 0.58, z: pz, rotY });
      }
    }

    // Warm-lit Kashmiri timber alpine cabins nestled on the east ridge shoulder
    for (const cz of [-68, -155, -245, -335]) {
      const cx = getGulmargCenterX(cz);
      const { tx, tz } = getGulmargTangent(cz);
      const px = cx + -tz * 17.5;
      const pz = cz + tx * 17.5;
      cabins.push({
        x: px,
        y: Math.max(0.45, getTerrainHeight(px, pz)) + 0.65,
        z: pz,
        rotY: Math.atan2(tz, -tx) + Math.PI * 0.5,
        w: 6.4 + (Math.abs(cz) % 2) * 1.4,
        d: 5.2,
      });
    }

    const signZ = -34;
    const signCx = getGulmargCenterX(signZ);
    const signT = getGulmargTangent(signZ);
    const signPos = {
      x: signCx + -signT.tz * (ROAD_HALF_WIDTH + 2.4),
      y: Math.max(0.45, getTerrainHeight(signCx, signZ)),
      z: signZ + signT.tx * (ROAD_HALF_WIDTH + 2.4),
      rotY: Math.atan2(-signT.tx, -signT.tz) + Math.PI,
    };

    return { trees, railPosts, cabins, signPos };
  }, []);

  // Materials with SSS + Rut AO + roughness/normal maps (safe fallback on Low!)
  const materials = useMemo(() => {
    const roadMat = new THREE.MeshStandardMaterial({
      map: assets.rutRoad.colorMap,
      normalMap: quality !== 'low' ? assets.rutRoad.normalMap : undefined,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: quality !== 'low' ? assets.rutRoad.roughnessMap : undefined,
      aoMap: quality !== 'low' ? assets.rutRoad.aoMap : undefined,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.08,
    });

    const snowMat = new THREE.MeshStandardMaterial({
      map: assets.snowPowder.colorMap,
      normalMap: quality !== 'low' ? assets.snowPowder.normalMap : undefined,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: quality !== 'low' ? assets.snowPowder.roughnessMap : undefined,
      aoMap: quality !== 'low' ? assets.snowPowder.aoMap : undefined,
      aoMapIntensity: 0.65,
      roughness: 0.96,
      metalness: 0.02,
    });

    const pineMat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.02,
    });

    const snowCapMat = new THREE.MeshStandardMaterial({
      color: '#ebf2fa',
      roughness: 0.88,
      metalness: 0.02,
    });

    const sprayMat = new THREE.MeshBasicMaterial({
      color: '#e6f0fa',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    if (quality !== 'low') {
      attachSnowSssAndAoHook(snowMat, snowUniforms.current, 'kashmir-snow-sss-v1', false);
      attachSnowSssAndAoHook(pineMat, snowUniforms.current, 'kashmir-pine-sss-v1', true);
      attachSnowSssAndAoHook(snowCapMat, snowUniforms.current, 'kashmir-cap-sss-v1', true);
    }

    return { roadMat, snowMat, pineMat, snowCapMat, sprayMat };
  }, [assets, quality]);

  // Populate static instanced meshes once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < layout.trees.length; i++) {
      const tr = layout.trees[i];
      if (trunkRef.current) {
        dummy.position.set(tr.x, tr.y + 1.8 * tr.sc, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(0.32 * tr.sc, 3.6 * tr.sc, 0.32 * tr.sc);
        dummy.updateMatrix();
        trunkRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (pineLowRef.current) {
        dummy.position.set(tr.x, tr.y + 4.3 * tr.sc, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(2.45 * tr.sc, 4.4 * tr.sc, 2.45 * tr.sc);
        dummy.updateMatrix();
        pineLowRef.current.setMatrixAt(i, dummy.matrix);
        col.set(tr.col);
        pineLowRef.current.setColorAt(i, col);
      }
      if (pineMidRef.current) {
        dummy.position.set(tr.x, tr.y + 6.9 * tr.sc, tr.z);
        dummy.rotation.set(0, tr.rotY + 0.5, 0);
        dummy.scale.set(1.85 * tr.sc, 3.8 * tr.sc, 1.85 * tr.sc);
        dummy.updateMatrix();
        pineMidRef.current.setMatrixAt(i, dummy.matrix);
        col.set(tr.col).multiplyScalar(1.12);
        pineMidRef.current.setColorAt(i, col);
      }
      if (snowCapRef.current) {
        dummy.position.set(tr.x, tr.y + 8.3 * tr.sc, tr.z);
        dummy.rotation.set(0, tr.rotY + 0.3, 0);
        dummy.scale.set(1.38 * tr.sc, 2.1 * tr.sc, 1.38 * tr.sc);
        dummy.updateMatrix();
        snowCapRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (aoDiscRef.current) {
        dummy.position.set(tr.x, tr.y + 0.12, tr.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(2.85 * tr.sc, 2.85 * tr.sc, 1);
        dummy.updateMatrix();
        aoDiscRef.current.setMatrixAt(i, dummy.matrix);
      }
    }
    for (const m of [trunkRef.current, pineLowRef.current, pineMidRef.current, snowCapRef.current, aoDiscRef.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    if (railPostRef.current) {
      for (let i = 0; i < layout.railPosts.length; i++) {
        const rp = layout.railPosts[i];
        dummy.position.set(rp.x, rp.y, rp.z);
        dummy.rotation.set(0, rp.rotY, 0);
        dummy.scale.set(0.16, 1.15, 0.16);
        dummy.updateMatrix();
        railPostRef.current.setMatrixAt(i, dummy.matrix);
      }
      railPostRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [layout]);

  // Pooled kicked-up snow powder spray behind convoy 4x4s (zero GC per frame!)
  const sprayPool = useMemo(
    () =>
      Array.from({ length: MAX_SPRAY }, () => ({
        active: false,
        x: 0,
        y: -200,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.6,
        scale: 0.3,
      })),
    []
  );
  const convoyState = useMemo(() => CONVOY_DEFS.map((c) => ({ ...c })), []);
  const sprayCursor = useRef({ idx: 0, accum: 0 });
  const scratch = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      roadGeo.dispose();
      snowBanksGeo.dispose();
      materials.roadMat.dispose();
      materials.snowMat.dispose();
      materials.pineMat.dispose();
      materials.snowCapMat.dispose();
      materials.sprayMat.dispose();
      assets.snowPowder.dispose();
      assets.rutRoad.dispose();
      assets.contactAo.dispose();
      assets.gulmargSign.dispose();
      assets.hornPlate.dispose();
      assets.cabinWood.dispose();
      assets.badges.forEach((b) => b.dispose());
    };
  }, [roadGeo, snowBanksGeo, materials, assets]);

  useFrame(({ clock }, delta) => {
    if (!visible) return;
    const dt = Math.min(delta, 0.05);
    const tNow = clock.elapsedTime;

    // Update Gulmarg proximity flag (triggers RallyHUD automatically when driving the pass!)
    perfState.inGulmargZone = isInsideGulmargPass(vehicleState.x, vehicleState.z, 18);

    // Animate snow/pine SSS & wind uniforms
    const su = snowUniforms.current;
    su.uTime.value += dt;
    su.uSunDir.value.set(skyState.sunDirX, Math.max(0.08, skyState.sunDirY), skyState.sunDirZ).normalize();
    const gold = Math.max(0, 1 - Math.abs(skyState.sunElevation - 0.14) / 0.28) * (1 - skyState.nightFactor * 0.55);
    su.uSunColor.value.setRGB(1.0, 0.88 - gold * 0.22, 0.72 - gold * 0.35);
    su.uSssStrength.value = (0.38 + gold * 0.45) * (1 - skyState.nightFactor * 0.85);
    su.uWindAmp.value = quality === 'high' ? 0.08 : 0.05;

    // Advance 3 AI Rally Convoy 4x4s cleanly along snow pass
    const sc = sprayCursor.current;
    sc.accum += dt;
    const spawnNow = sc.accum > 0.08;
    if (spawnNow) sc.accum = 0;

    for (let i = 0; i < convoyState.length; i++) {
      const c = convoyState[i];
      c.t = (c.t + c.speed * dt) % 1;
      const z = PASS_Z_START - c.t * PASS_LEN;
      const cx = getGulmargCenterX(z);
      const { tx, tz } = getGulmargTangent(z);
      const rx = -tz;
      const rz = tx;
      const px = cx + rx * c.laneOffset;
      const pz = z + rz * c.laneOffset;
      const py = Math.max(0.45, getTerrainHeight(px, pz)) + 0.16;

      const grp = convoyRefs.current[i];
      if (grp) {
        grp.position.set(px, py, pz);
        grp.rotation.set(0, Math.atan2(-tx, -tz), 0);
      }
      const fl = flagRefs.current[i];
      if (fl) {
        fl.rotation.y = Math.sin(tNow * 8.5 + i * 2.1) * 0.28;
      }
      if (spawnNow) {
        const slot = sprayPool[sc.idx++ % MAX_SPRAY];
        slot.active = true;
        slot.x = px - tx * 2.3 + (Math.random() - 0.5) * 1.4;
        slot.y = py + 0.28;
        slot.z = pz - tz * 2.3 + (Math.random() - 0.5) * 1.4;
        slot.vx = -tx * 1.2 + (Math.random() - 0.5) * 1.1;
        slot.vy = 0.5 + Math.random() * 0.7;
        slot.vz = -tz * 1.2 + (Math.random() - 0.5) * 1.1;
        slot.life = 0;
        slot.maxLife = 0.55 + Math.random() * 0.35;
        slot.scale = 0.28 + Math.random() * 0.24;
      }
    }

    // Step kicked-up backlit snow powder spray instanced pool
    const sm = sprayRef.current;
    if (sm) {
      for (let i = 0; i < MAX_SPRAY; i++) {
        const s = sprayPool[i];
        if (!s.active) {
          scratch.position.set(0, -200, 0);
          scratch.scale.setScalar(0.001);
        } else {
          s.life += dt;
          if (s.life >= s.maxLife) {
            s.active = false;
            scratch.position.set(0, -200, 0);
            scratch.scale.setScalar(0.001);
          } else {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.z += s.vz * dt;
            const k = s.life / s.maxLife;
            const scNow = s.scale * (0.7 + k * 1.8) * (1 - k * 0.68);
            scratch.position.set(s.x, s.y, s.z);
            scratch.scale.setScalar(Math.max(0.001, scNow));
          }
        }
        scratch.updateMatrix();
        sm.setMatrixAt(i, scratch.matrix);
      }
      sm.instanceMatrix.needsUpdate = true;
    }
  });

  if (!visible) return null;

  return (
    <group name="kashmir-rally-zone">
      {/* 1. Tire-rutted snow/slush rally pass carriageway */}
      <mesh geometry={roadGeo} material={materials.roadMat} receiveShadow />

      {/* 2. Multi-octave fBM/ridged sculpted snow banks with SSS */}
      <mesh geometry={snowBanksGeo} material={materials.snowMat} receiveShadow />

      {/* 3. GULMARG roadside signboard */}
      <group position={[layout.signPos.x, layout.signPos.y, layout.signPos.z]} rotation={[0, layout.signPos.rotY, 0]}>
        {[-1.5, 1.5].map((px) => (
          <mesh key={px} position={[px, 2.0, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.1, 4.0, 7]} />
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 3.65, 0.08]} castShadow>
          <boxGeometry args={[4.4, 1.65, 0.12]} />
          <meshStandardMaterial map={assets.gulmargSign} roughness={0.42} />
        </mesh>
      </group>

      {/* 4. Instanced Snow-Dusted Deodar / Pine Forest + Contact AO Discs */}
      <instancedMesh ref={trunkRef} args={[undefined, undefined, layout.trees.length]} castShadow={quality !== 'low'}>
        <cylinderGeometry args={[0.45, 0.65, 1, 6]} />
        <meshStandardMaterial color="#4b3727" roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={pineLowRef} args={[undefined, materials.pineMat, layout.trees.length]} castShadow={quality !== 'low'} receiveShadow>
        <coneGeometry args={[1, 1, 7]} />
      </instancedMesh>
      <instancedMesh ref={pineMidRef} args={[undefined, materials.pineMat, layout.trees.length]} castShadow={quality !== 'low'} receiveShadow>
        <coneGeometry args={[1, 1, 7]} />
      </instancedMesh>
      <instancedMesh ref={snowCapRef} args={[undefined, materials.snowCapMat, layout.trees.length]} receiveShadow>
        <coneGeometry args={[1, 1, 7]} />
      </instancedMesh>
      <instancedMesh ref={aoDiscRef} args={[undefined, undefined, layout.trees.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={assets.contactAo} transparent depthWrite={false} opacity={0.85} />
      </instancedMesh>

      {/* 5. Timber Alpine Snowguard Posts */}
      <instancedMesh ref={railPostRef} args={[undefined, undefined, layout.railPosts.length]} castShadow={quality === 'high'}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#ea580c" roughness={0.62} />
      </instancedMesh>

      {/* 6. Warm-lit Kashmiri Timber Alpine Cabins */}
      {layout.cabins.map((cb, i) => (
        <group key={`cabin-${i}`} position={[cb.x, cb.y, cb.z]} rotation={[0, cb.rotY, 0]}>
          {/* Grounded Contact AO apron */}
          <mesh position={[0, -0.46, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[cb.w * 1.45, cb.d * 1.45]} />
            <meshBasicMaterial map={assets.contactAo} transparent depthWrite={false} opacity={0.78} />
          </mesh>
          {/* Stone plinth foundation */}
          <mesh position={[0, 0.35, 0]} receiveShadow>
            <boxGeometry args={[cb.w + 0.4, 0.9, cb.d + 0.4]} />
            <meshStandardMaterial color="#57534e" roughness={0.94} />
          </mesh>
          {/* Deodar timber cabin body */}
          <mesh position={[0, 2.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[cb.w, 2.7, cb.d]} />
            <meshStandardMaterial map={assets.cabinWood} roughness={0.88} />
          </mesh>
          {/* Steep pitched snow-laden roof */}
          <mesh position={[0, 4.35, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[cb.w * 0.84, 2.45, 4]} />
            <meshStandardMaterial map={assets.snowPowder.colorMap} roughness={0.9} />
          </mesh>
          {/* Stone chimney */}
          <mesh position={[cb.w * 0.25, 4.7, -cb.d * 0.2]}>
            <boxGeometry args={[0.75, 1.8, 0.75]} />
            <meshStandardMaterial color="#44403c" roughness={0.94} />
          </mesh>
          {/* Warm glowing amber windows catching selective bloom! */}
          {[-1.55, 1.55].map((wx) => (
            <mesh key={wx} position={[wx, 2.05, cb.d * 0.5 + 0.04]}>
              <planeGeometry args={[1.35, 1.05]} />
              <meshBasicMaterial color="#ffb84d" toneMapped={false} />
            </mesh>
          ))}
          <mesh position={[0, 1.45, cb.d * 0.5 + 0.05]}>
            <planeGeometry args={[1.1, 1.9]} />
            <meshStandardMaterial color="#3b2314" roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* 7. AI Rally Convoy 4x4s (badges, flags, HORN OK PLEASE, volumetric headlight cones!) */}
      {CONVOY_DEFS.map((cv, i) => (
        <group
          key={cv.num}
          ref={(el) => {
            convoyRefs.current[i] = el;
          }}
        >
          {/* Ground Contact AO under bumpers */}
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.2, 5.6]} />
            <meshBasicMaterial map={assets.contactAo} transparent depthWrite={false} opacity={0.8} />
          </mesh>
          {/* Clearcoated 4x4 rally chassis */}
          <mesh position={[0, 0.92, 0.1]} castShadow receiveShadow>
            <boxGeometry args={[1.95, 0.78, 4.0]} />
            <meshPhysicalMaterial color={cv.paint} metalness={0.34} roughness={0.22} clearcoat={0.9} clearcoatRoughness={0.1} />
          </mesh>
          <mesh position={[0, 1.56, 0.25]} castShadow>
            <boxGeometry args={[1.76, 0.62, 2.35]} />
            <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.7} />
          </mesh>
          {/* Tubular roof rack */}
          <mesh position={[0, 1.98, 0.3]}>
            <boxGeometry args={[1.66, 0.1, 2.1]} />
            <meshStandardMaterial color="#111827" metalness={0.5} roughness={0.45} />
          </mesh>
          {/* Rear-mounted spare tire + Rally number badge */}
          <group position={[0, 1.18, 2.22]} rotation={[Math.PI / 2, 0, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.45, 0.45, 0.32, 16]} />
              <meshStandardMaterial color="#181b20" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.36, 18]} />
              <meshBasicMaterial map={assets.badges[i]} />
            </mesh>
          </group>
          {/* Iconic HORN OK PLEASE rear bumper plate */}
          <mesh position={[0, 0.66, 2.18]}>
            <planeGeometry args={[1.38, 0.32]} />
            <meshBasicMaterial map={assets.hornPlate} />
          </mesh>
          {/* Fluttering rally whip flag */}
          <group position={[-0.82, 2.0, 1.2]}>
            <mesh position={[0, 0.65, 0]}>
              <cylinderGeometry args={[0.025, 0.03, 1.3, 6]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh
              ref={(el) => {
                flagRefs.current[i] = el;
              }}
              position={[0.28, 1.14, 0]}
            >
              <boxGeometry args={[0.56, 0.32, 0.03]} />
              <meshBasicMaterial color={i % 2 === 0 ? '#f97316' : '#facc15'} />
            </mesh>
          </group>
          {/* Headlights, taillights & additive volumetric headlight cones */}
          {[-0.65, 0.65].map((hx) => (
            <group key={hx} position={[hx, 0.96, -1.96]}>
              <mesh>
                <boxGeometry args={[0.32, 0.2, 0.08]} />
                <meshBasicMaterial color="#fff9db" toneMapped={false} />
              </mesh>
              <mesh position={[0, -0.35, -6.5]} rotation={[Math.PI / 2 + 0.05, 0, 0]}>
                <coneGeometry args={[1.75, 13.0, 10, 1, true]} />
                <meshBasicMaterial
                  color="#fff3c4"
                  transparent
                  opacity={quality === 'low' ? 0 : 0.085}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ))}
          {[-0.78, 0.78].map((tx) => (
            <mesh key={tx} position={[tx, 0.96, 2.12]}>
              <boxGeometry args={[0.26, 0.32, 0.06]} />
              <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
            </mesh>
          ))}
          {/* 4 wheels */}
          {[[-0.98, -1.25], [0.98, -1.25], [-0.98, 1.25], [0.98, 1.25]].map(([wx, wz], wi) => (
            <mesh key={wi} position={[wx, 0.44, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.44, 0.44, 0.34, 14]} />
              <meshStandardMaterial color="#181b20" roughness={0.92} />
            </mesh>
          ))}
        </group>
      ))}

      {/* 8. Backlit kicked-up snow powder spray pool */}
      <instancedMesh ref={sprayRef} args={[undefined, materials.sprayMat, MAX_SPRAY]} frustumCulled={false}>
        <sphereGeometry args={[0.5, 6, 5]} />
      </instancedMesh>
    </group>
  );
}
