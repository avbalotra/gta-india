import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hash2 } from './Biomes';
import { ROAD_SEGMENTS, getTerrainHeight } from './RoadNetwork';
import {
  TOLL_PLAZA_ARC,
  getMainHighwayLength,
  registerStaticCollider,
  sampleRoadAtArcLength,
  unregisterStaticCollidersByPrefix,
} from './TrafficSystem';
import { skyState } from '../state/worldState';

interface GantryDef {
  targetX: number;
  targetZ: number;
  lineTop: string;
  lineBot: string;
}

const HIGHWAY_GANTRIES: GantryDef[] = [
  { targetX: -96, targetZ: -292, lineTop: '← DELHI 45 KM', lineBot: 'CHANDIGARH ↑  ·  NH-44' },
  { targetX: -206, targetZ: -64, lineTop: 'MUMBAI →', lineBot: 'MARINE DRIVE  ·  22 KM' },
  { targetX: -268, targetZ: -212, lineTop: 'JAIPUR · THAR →', lineBot: 'RAJASTHAN HIGHWAY' },
  { targetX: -148, targetZ: 210, lineTop: 'GOA · KOCHI ↓', lineBot: 'KANYAKUMARI  ·  NH-66' },
  { targetX: 222, targetZ: 6, lineTop: 'KOLKATA →', lineBot: 'HOWRAH DELTA BRIDGE' },
  { targetX: 62, targetZ: -380, lineTop: 'SHIMLA · LEH ↑', lineBot: 'HIMALAYAN PASS' },
  { targetX: -48, targetZ: 432, lineTop: 'KANYAKUMARI', lineBot: 'SOUTHERN CAPE  ·  NH-44' },
];

function createHighwaySignTexture(lineTop: string, lineBot: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  // Classic Indian NH highway green reflective signboard
  ctx.fillStyle = '#0f6b3e';
  ctx.fillRect(0, 0, 512, 144);

  // Crisp white border inset
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.strokeRect(10, 10, 492, 124);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lineTop, 256, 54);

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 22px "Space Grotesk", sans-serif';
  ctx.fillText(lineBot, 256, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTollBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 86, 512, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BHARAT EXPRESSWAY  ·  TOLL PLAZA', 256, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDhabaSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CHAI  ·  DHABA', 128, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export function RoadProps() {
  const kmBaseRef = useRef<THREE.InstancedMesh>(null);
  const kmCapRef = useRef<THREE.InstancedMesh>(null);
  const reflectorRef = useRef<THREE.InstancedMesh>(null);
  const reflectorMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const dhabaBulbMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const textures = useMemo(() => {
    const signTextures = HIGHWAY_GANTRIES.map((g) => createHighwaySignTexture(g.lineTop, g.lineBot));
    const tollTex = createTollBannerTexture();
    const dhabaTex = createDhabaSignTexture();
    return { signTextures, tollTex, dhabaTex };
  }, []);

  // Compute all grounded prop coordinates strictly OUTSIDE drivable lanes
  const propsData = useMemo(() => {
    const totalLen = getMainHighwayLength();
    const scratch = { x: 0, y: 0, z: 0, tx: 0, tz: 1, halfWidth: 6.2, pitch: 0 };

    // 1) Overhead highway gantries snapped to exact graph edge samples (never inside junctions!)
    const allMainSamples = ROAD_SEGMENTS.filter(
      (s) =>
        s.id === 'hwy_rajasthan_mumbai' ||
        s.id === 'marine_drive' ||
        s.id === 'hwy_konkan_south' ||
        s.id === 'hwy_east_delta' ||
        s.id === 'hwy_himalaya_pass' ||
        s.id === 'hwy_punjab_delhi'
    ).flatMap((s) => s.samples);

    const gantries = HIGHWAY_GANTRIES.map((g, idx) => {
      let best = allMainSamples[0];
      let bestD = Infinity;
      for (const s of allMainSamples) {
        const d = Math.hypot(s.x - g.targetX, s.z - g.targetZ);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      return {
        idx,
        x: best.x,
        y: best.y,
        z: best.z,
        rotY: Math.atan2(-best.tx, -best.tz),
        span: best.halfWidth * 2 + 3.2,
      };
    });

    // 2) Yellow-and-black kilometer stones spaced evenly along outer left highway edge
    const kmStones: Placement[] = [];
    for (let s = 35; s < totalLen - 20; s += 54) {
      sampleRoadAtArcLength('main_highway', s, scratch);
      // Skip river bridge and Marine Drive seawall
      if (Math.hypot(scratch.x - 244, scratch.z + 83) < 42) continue;
      if (scratch.x < -196 && scratch.z > -42 && scratch.z < 66) continue;
      const rx = -scratch.tz;
      const rz = scratch.tx;
      const px = scratch.x - rx * (scratch.halfWidth + 1.45);
      const pz = scratch.z - rz * (scratch.halfWidth + 1.45);
      const y = getTerrainHeight(px, pz);
      kmStones.push({
        x: px,
        y: Math.max(scratch.y - 0.1, y),
        z: pz,
        rotY: Math.atan2(-scratch.tx, -scratch.tz),
      });
    }

    // 3) Roadside Chai Stalls / Dhaba Canopies tucked safely 6m off asphalt
    const dhabaTargets = [
      { x: -115, z: -292, side: 1, awning: '#0284c7' }, // Punjab plains
      { x: -135, z: -365, side: -1, awning: '#ea580c' }, // Upper Punjab
      { x: -66, z: -222, side: 1, awning: '#dc2626' }, // Delhi outskirts
      { x: -245, z: -215, side: 1, awning: '#d97706' }, // Rajasthan highway
      { x: -282, z: -135, side: -1, awning: '#0f766e' }, // Gujarat approach
      { x: -158, z: 192, side: 1, awning: '#2563eb' }, // Goa coastal stretch
      { x: -86, z: 365, side: 1, awning: '#15803d' }, // Kerala palm stop
      { x: 185, z: 45, side: -1, awning: '#c026d3' }, // Odisha / Kolkata approach
      { x: 312, z: -168, side: 1, awning: '#ea580c' }, // Northeast hill chai stop
    ];
    const dhabas = dhabaTargets.map((dt, idx) => {
      let best = allMainSamples[0];
      let bestD = Infinity;
      for (const s of allMainSamples) {
        const d = Math.hypot(s.x - dt.x, s.z - dt.z);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      const rx = -best.tz;
      const rz = best.tx;
      const px = best.x + rx * dt.side * (best.halfWidth + 6.4);
      const pz = best.z + rz * dt.side * (best.halfWidth + 6.4);
      const y = getTerrainHeight(px, pz);
      return {
        idx,
        x: px,
        y: Math.max(2.0, y),
        z: pz,
        // Face toward the highway road!
        rotY: Math.atan2(best.x - px, best.z - pz),
        awning: dt.awning,
        jitter: hash2(idx, 19),
      };
    });

    // 4) Blinking amber cat's-eye road reflectors along mountain pass curves, Marine Drive, Sea Link & Bridge
    const reflectors: Placement[] = [];
    for (const seg of ROAD_SEGMENTS) {
      if (seg.id !== 'hwy_himalaya_pass' && seg.id !== 'marine_drive' && seg.id !== 'mumbai_sealink' && seg.id !== 'hwy_east_delta') continue;
      for (let i = 0; i < seg.samples.length; i += 2) {
        const s = seg.samples[i];
        const isMountain = s.z < -335;
        const isMarine = s.kind === 'marine' || s.kind === 'sealink';
        if (!isMountain && !isMarine && !s.isBridge) continue;
        const rx = -s.tz;
        const rz = s.tx;
        reflectors.push({ x: s.x, y: s.y + 0.19, z: s.z, rotY: 0 });
        if (isMountain || isMarine) {
          reflectors.push({ x: s.x + rx * (s.halfWidth - 0.55), y: s.y + 0.19, z: s.z + rz * (s.halfWidth - 0.55), rotY: 0 });
          reflectors.push({ x: s.x - rx * (s.halfWidth - 0.55), y: s.y + 0.19, z: s.z - rz * (s.halfWidth - 0.55), rotY: 0 });
        }
      }
    }

    // Toll Plaza transform
    const tollRotY = Math.atan2(-TOLL_PLAZA_ARC.tx, -TOLL_PLAZA_ARC.tz);

    return { gantries, kmStones, dhabas, reflectors, tollRotY };
  }, []);

  // Register Toll Plaza outer pillar colliders (leaving wide 5m lanes open through center!)
  useEffect(() => {
    const rx = -TOLL_PLAZA_ARC.tz;
    const rz = TOLL_PLAZA_ARC.tx;
    registerStaticCollider({
      id: 'toll_pillar_left',
      x: TOLL_PLAZA_ARC.x - rx * 8.4,
      z: TOLL_PLAZA_ARC.z - rz * 8.4,
      radius: 1.4,
    });
    registerStaticCollider({
      id: 'toll_pillar_right',
      x: TOLL_PLAZA_ARC.x + rx * 8.4,
      z: TOLL_PLAZA_ARC.z + rz * 8.4,
      radius: 1.4,
    });
    return () => {
      unregisterStaticCollidersByPrefix('toll_');
    };
  }, []);

  // Populate instanced km stones & road reflectors
  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (kmBaseRef.current && kmCapRef.current) {
      for (let i = 0; i < propsData.kmStones.length; i++) {
        const k = propsData.kmStones[i];
        dummy.position.set(k.x, k.y + 0.36, k.z);
        dummy.rotation.set(0, k.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kmBaseRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(k.x, k.y + 0.9, k.z);
        dummy.updateMatrix();
        kmCapRef.current.setMatrixAt(i, dummy.matrix);
      }
      kmBaseRef.current.instanceMatrix.needsUpdate = true;
      kmCapRef.current.instanceMatrix.needsUpdate = true;
    }

    if (reflectorRef.current) {
      for (let i = 0; i < propsData.reflectors.length; i++) {
        const r = propsData.reflectors[i];
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        reflectorRef.current.setMatrixAt(i, dummy.matrix);
      }
      reflectorRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [propsData]);

  // Animate dusk/night dhaba string bulbs & gently blinking amber cat's-eye road reflectors
  useFrame(({ clock }) => {
    const dusk = Math.max(0, Math.min(1, (0.22 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
    const blink = 0.65 + Math.sin(clock.elapsedTime * 3.8) * 0.35;
    if (reflectorMatRef.current) {
      const b = 0.35 + dusk * 0.65 * blink;
      reflectorMatRef.current.color.setRGB(1.0 * b, 0.72 * b, 0.18 * b);
    }
    if (dhabaBulbMatRef.current) {
      const db = 0.48 + dusk * 0.52;
      dhabaBulbMatRef.current.color.setRGB(1.0 * db, 0.85 * db, 0.45 * db);
    }
  });

  useEffect(() => {
    return () => {
      textures.signTextures.forEach((t) => t.dispose());
      textures.tollTex.dispose();
      textures.dhabaTex.dispose();
    };
  }, [textures]);

  return (
    <group name="india-road-props">
      {/* 1. Overhead Green Highway Gantries & Signboards */}
      {propsData.gantries.map((g) => (
        <group key={g.idx} position={[g.x, g.y, g.z]} rotation={[0, g.rotY, 0]}>
          {/* Twin steel legs planted safely outside asphalt edges */}
          {[-g.span * 0.5, g.span * 0.5].map((lx) => (
            <mesh key={lx} position={[lx, 4.1, 0]} castShadow>
              <cylinderGeometry args={[0.24, 0.28, 8.2, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.35} />
            </mesh>
          ))}
          {/* Overhead steel cross truss */}
          <mesh position={[0, 7.6, 0]} castShadow>
            <boxGeometry args={[g.span + 0.6, 0.45, 0.45]} />
            <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.35} />
          </mesh>
          {/* Green reflective signboard facing both directions */}
          <mesh position={[0, 7.45, 0.3]}>
            <boxGeometry args={[9.4, 2.5, 0.18]} />
            <meshStandardMaterial map={textures.signTextures[g.idx]} roughness={0.45} />
          </mesh>
          <mesh position={[0, 7.45, -0.3]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[9.2, 2.4]} />
            <meshStandardMaterial map={textures.signTextures[g.idx]} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* 2. Stylized Highway Toll Plaza Arch (Delhi -> Rajasthan/West Corridor) */}
      <group
        position={[TOLL_PLAZA_ARC.x, TOLL_PLAZA_ARC.y, TOLL_PLAZA_ARC.z]}
        rotation={[0, propsData.tollRotY, 0]}
      >
        {/* Side toll booth kiosks outside drivable lanes */}
        {[-8.4, 8.4].map((bx) => (
          <group key={bx} position={[bx, 0, 0]}>
            <mesh position={[0, 2.0, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.1, 4.0, 4.2]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
            </mesh>
            {/* Amber safety stripe */}
            <mesh position={[0, 1.0, 0]}>
              <boxGeometry args={[2.18, 0.48, 4.26]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.5} />
            </mesh>
            {/* Column up to canopy */}
            <mesh position={[0, 5.8, 0]} castShadow>
              <boxGeometry args={[0.9, 3.8, 1.6]} />
              <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.4} />
            </mesh>
          </group>
        ))}
        {/* High-clearance cantilevered Toll Canopy roof */}
        <mesh position={[0, 7.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[20.8, 1.5, 5.2]} />
          <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.42} />
        </mesh>
        {/* Toll banner fascia facing both approaches */}
        <mesh position={[0, 7.9, 2.66]}>
          <planeGeometry args={[18.8, 1.4]} />
          <meshStandardMaterial map={textures.tollTex} roughness={0.42} />
        </mesh>
        <mesh position={[0, 7.9, -2.66]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[18.8, 1.4]} />
          <meshStandardMaterial map={textures.tollTex} roughness={0.42} />
        </mesh>
        {/* Subtle overhead glowing lane lamps */}
        {[-3.2, 3.2].map((lx) => (
          <mesh key={lx} position={[lx, 7.05, 0]}>
            <boxGeometry args={[1.6, 0.14, 0.5]} />
            <meshBasicMaterial color="#fef3c7" />
          </mesh>
        ))}
      </group>

      {/* 3. Yellow-and-Black Indian Kilometer Stones (InstancedMesh) */}
      <instancedMesh
        ref={kmBaseRef}
        args={[undefined, undefined, propsData.kmStones.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.72, 0.72, 0.34]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.86} />
      </instancedMesh>
      <instancedMesh
        ref={kmCapRef}
        args={[undefined, undefined, propsData.kmStones.length]}
        castShadow
      >
        <boxGeometry args={[0.72, 0.38, 0.34]} />
        <meshStandardMaterial color="#facc15" roughness={0.78} />
      </instancedMesh>

      {/* 4. Roadside Chai Stalls / Dhaba Canopies */}
      {propsData.dhabas.map((d) => (
        <group key={d.idx} position={[d.x, d.y, d.z]} rotation={[0, d.rotY, 0]}>
          {/* Compact raised dirt/concrete pad */}
          <mesh position={[0, 0.14, 0]} receiveShadow>
            <boxGeometry args={[6.4, 0.36, 4.4]} />
            <meshStandardMaterial color="#9c8b78" roughness={0.95} />
          </mesh>
          {/* 4 slender awning poles */}
          {[
            [-2.7, -1.7],
            [2.7, -1.7],
            [-2.7, 1.7],
            [2.7, 1.7],
          ].map(([px, pz], i) => (
            <mesh key={i} position={[px, 1.7, pz]} castShadow>
              <cylinderGeometry args={[0.08, 0.09, 3.2, 6]} />
              <meshStandardMaterial color="#5c4033" roughness={0.92} />
            </mesh>
          ))}
          {/* Colorful sloped corrugated tarp awning */}
          <mesh position={[0, 3.3, 0]} rotation={[0.14, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[6.8, 0.18, 4.8]} />
            <meshStandardMaterial color={d.awning} roughness={0.72} />
          </mesh>
          {/* Rustic CHAI · DHABA painted fascia sign */}
          <mesh position={[0, 3.15, 2.38]}>
            <planeGeometry args={[3.6, 0.85]} />
            <meshStandardMaterial map={textures.dhabaTex} roughness={0.55} />
          </mesh>
          {/* Wooden counter table */}
          <mesh position={[0, 0.82, -0.6]} castShadow>
            <boxGeometry args={[3.8, 0.96, 1.1]} />
            <meshStandardMaterial color="#78350f" roughness={0.88} />
          </mesh>
          {/* Colorful plastic stools outside */}
          {[-1.5, 0, 1.5].map((sx, si) => (
            <mesh key={sx} position={[sx, 0.54, 1.1]} castShadow>
              <boxGeometry args={[0.48, 0.48, 0.48]} />
              <meshStandardMaterial color={si === 1 ? '#facc15' : '#ef4444'} roughness={0.6} />
            </mesh>
          ))}
          {/* Warm glowing string light bulbs under canopy at dusk/night */}
          {[-2.1, -0.7, 0.7, 2.1].map((bx) => (
            <mesh key={bx} position={[bx, 2.86, 1.65]}>
              <sphereGeometry args={[0.15, 6, 6]} />
              <meshBasicMaterial ref={bx === 0.7 ? dhabaBulbMatRef : undefined} color="#ffd97d" />
            </mesh>
          ))}
        </group>
      ))}

      {/* 5. Blinking Amber Cat's-Eye Road Reflectors (Himalayan curves, Marine Drive, Bridge) */}
      <instancedMesh
        ref={reflectorRef}
        args={[undefined, undefined, propsData.reflectors.length]}
      >
        <boxGeometry args={[0.26, 0.08, 0.26]} />
        <meshBasicMaterial ref={reflectorMatRef} color="#fbbf24" />
      </instancedMesh>
    </group>
  );
}
