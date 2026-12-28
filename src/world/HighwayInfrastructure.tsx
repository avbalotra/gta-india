import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createAsphaltPbrMaps, createWaterNormalMap } from './PbrTextures';
import { getTerrainHeight } from './RoadGraph';
import { skyState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

// Wide 6-lane divided Expressway + Elevated Concrete Flyover + Cable-Stayed River Bridge
// Positioned along x = -176 running South-to-North (z = 260 -> -390), clear of Gokhale Path & Gulmarg Pass!
export const EXPY_X = -176;
export const EXPY_HALF_W = 11.8; // 23.6m wide 6-lane divided highway!
export const EXPY_Z_START = 260;
export const EXPY_Z_END = -395;

// Elevated flyover profile:
// South ramp up:   z = 140 -> 30   (y rises smoothly 0.4 -> 8.6m)
// Flat high deck:  z = 30  -> -275 (passes high over cross streets & the wide flowing river at z = -205!)
// North ramp down: z = -275 -> -385 (y drops smoothly 8.6 -> 0.4m)
export const FLYOVER_DECK_Y = 8.6;
export const RIVER_Z = -205;
export const RIVER_HALF_W = 34;

export function getFlyoverDeckYAtZ(z: number): number | null {
  const groundBase = 0.56;
  if (z <= 140 && z >= 30) {
    const t = (140 - z) / (140 - 30);
    const s = t * t * (3 - 2 * t);
    return groundBase + (FLYOVER_DECK_Y - groundBase) * s;
  }
  if (z < 30 && z >= -275) return FLYOVER_DECK_Y;
  if (z < -275 && z >= -385) {
    const t = (-275 - z) / (-275 - -385);
    const s = t * t * (3 - 2 * t);
    return FLYOVER_DECK_Y + (groundBase - FLYOVER_DECK_Y) * s;
  }
  return null;
}

// Analytical surface height hook called by RoadGraph.getDrivableHeight(x, z, currentY)
// Lets players drive BOTH smoothly up/over the flyover & bridge deck AND freely underneath on ground roads!
export function getFlyoverSurfaceAt(
  x: number,
  z: number,
  currentY?: number
): { height: number; onRoad: boolean; isBridge: boolean } | null {
  if (Math.abs(x - EXPY_X) > EXPY_HALF_W + 0.5) return null;
  if (z > EXPY_Z_START || z < EXPY_Z_END) return null;

  const deckY = getFlyoverDeckYAtZ(z);
  const groundH = getTerrainHeight(x, z) + 0.14;

  // Check if player is on elevated ramp or bridge deck
  if (deckY !== null) {
    const nearRampToe = deckY - groundH < 2.25;
    const alreadyOnDeck = currentY !== undefined && currentY >= deckY - 3.6;
    if (nearRampToe || alreadyOnDeck) {
      return { height: deckY, onRoad: true, isBridge: deckY > groundH + 1.8 };
    }
  }
  // Otherwise drive cleanly along the wide ground-level 6-lane expressway underneath!
  return { height: Math.max(0.54, groundH), onRoad: true, isBridge: false };
}

// Green Indian Expressway overhead destination gantry canvas texture
function createGantrySignTexture(title: string, sub: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c5c39';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, 498, 114);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "Space Grotesk", sans-serif';
  ctx.fillText(title, 256, 46);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 21px "Space Grotesk", sans-serif';
  ctx.fillText(sub, 256, 90);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Reflective glass curtain wall texture for commercial IT high-rises
function createGlassTowerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#1f4e78');
  grad.addColorStop(0.5, '#2b6b99');
  grad.addColorStop(1, '#183754');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Crisp aluminum curtain-wall grid + warm sunlit interior window pops
  for (let y = 0; y < 512; y += 32) {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, y, 256, 4);
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x, y, 3, 32);
      if (((x * 7 + y * 13) % 11) > 7) {
        ctx.fillStyle = 'rgba(255, 224, 150, 0.25)';
        ctx.fillRect(x + 4, y + 6, 24, 22);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createHotelFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e7dfd0';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 16; y < 500; y += 44) {
    ctx.fillStyle = '#b9ab94';
    ctx.fillRect(0, y + 32, 256, 6);
    for (let x = 14; x < 240; x += 48) {
      ctx.fillStyle = '#1e3a4c';
      ctx.fillRect(x, y + 4, 34, 24);
      ctx.fillStyle = 'rgba(255, 212, 132, 0.28)';
      ctx.fillRect(x + 3, y + 6, 28, 12);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBillboardTexture(headline: string, sub: string, bg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 44px "Space Grotesk", sans-serif';
  ctx.fillText(headline, 256, 76);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 24px "Space Grotesk", sans-serif';
  ctx.fillText(sub, 256, 134);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const RIVER_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWp;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWp = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIVER_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D uNormalMap;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  varying vec2 vUv;
  varying vec3 vWp;

  void main() {
    vec2 uv1 = vWp.xz * 0.045 + vec2(uTime * 0.09, 0.0);
    vec2 uv2 = vWp.xz * 0.075 + vec2(uTime * 0.055, -uTime * 0.02);
    vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
    vec3 nrm = normalize(vec3((n1.x + n2.x) * 0.55, 1.0, (n1.y + n2.y) * 0.55));
    vec3 vd = normalize(cameraPosition - vWp);
    float fres = 0.06 + 0.94 * pow(1.0 - max(dot(nrm, vd), 0.0), 4.0);
    float shore = min(vUv.y, 1.0 - vUv.y);
    vec3 deep = vec3(0.08, 0.3, 0.42);
    vec3 shallow = vec3(0.18, 0.52, 0.56);
    vec3 col = mix(shallow, deep, smoothstep(0.0, 0.35, shore));
    vec3 refl = mix(uFogColor, vec3(0.28, 0.54, 0.8), 0.45);
    col = mix(col, refl, fres * 0.72);
    float spec = pow(max(dot(nrm, normalize(normalize(uSunDir) + vd)), 0.0), 120.0);
    col += vec3(1.0, 0.94, 0.82) * spec * 0.9;
    float foam = smoothstep(0.08, 0.0, shore) * 0.45;
    col = mix(col, vec3(0.92, 0.96, 0.98), foam);
    float d = length(cameraPosition - vWp);
    float fog = 1.0 - exp(-(d * 0.0018) * (d * 0.0018));
    gl_FragColor = vec4(mix(col, uFogColor, clamp(fog, 0.0, 1.0)), smoothstep(0.0, 0.025, shore));
  }
`;

interface HighwayInfrastructureProps {
  quality: GraphicsQuality;
  visible: boolean;
}

export function HighwayInfrastructure({ quality, visible }: HighwayInfrastructureProps) {
  const pillarRef = useRef<THREE.InstancedMesh>(null);
  const barrierRef = useRef<THREE.InstancedMesh>(null);
  const lampRef = useRef<THREE.InstancedMesh>(null);
  const lampBulbRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const asphaltPbr = createAsphaltPbrMaps();
    const waterNormal = createWaterNormalMap();
    const gantryA = createGantrySignTexture('MUMBAI EXPY  ↑  6 LANES', 'SHIVAJINAGAR · TECH HUB · FLYOVER');
    const gantryB = createGantrySignTexture('DECCAN RIVER BRIDGE', 'SPEED LIMIT 100 KM/H');
    const glassTex = createGlassTowerTexture();
    const hotelTex = createHotelFacadeTexture();
    const hotelSign = createBillboardTexture('GRAND DECCAN HOTEL', 'FIVE STAR · VALET · LOBBY [E]', '#1e293b');
    const ad1 = createBillboardTexture('APEX MOTORS INDIA', 'TEST DRIVE THAR & EV SUV', '#0c4a6e');
    const ad2 = createBillboardTexture('SAHYADRI COFFEE', 'FILTER ROAST · DECCAN', '#78350f');
    return { asphaltPbr, waterNormal, gantryA, gantryB, glassTex, hotelTex, hotelSign, ad1, ad2 };
  }, []);

  // Build smooth elevated concrete flyover deck + sweeping ramp geometry
  const flyoverGeo = useMemo(() => {
    const segs = 76;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const z0 = 140;
    const z1 = -385;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const z = z0 + (z1 - z0) * f;
      const y = getFlyoverDeckYAtZ(z) ?? 0.56;
      // Top asphalt deck
      pos.push(EXPY_X - EXPY_HALF_W, y, z, EXPY_X + EXPY_HALF_W, y, z);
      uv.push(0, f * 18, 1, f * 18);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // Solid underside concrete box-girder deck walls for believable flyover thickness
  const girderGeo = useMemo(() => {
    const segs = 76;
    const pos: number[] = [];
    const idx: number[] = [];
    const z0 = 140;
    const z1 = -385;
    const thick = 1.45;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const z = z0 + (z1 - z0) * f;
      const y = getFlyoverDeckYAtZ(z) ?? 0.56;
      pos.push(
        EXPY_X - EXPY_HALF_W, y, z,
        EXPY_X - EXPY_HALF_W, y - thick, z,
        EXPY_X + EXPY_HALF_W, y - thick, z,
        EXPY_X + EXPY_HALF_W, y, z
      );
      if (i < segs) {
        const b = i * 4;
        const n = b + 4;
        // Left side wall, underside soffit, right side wall
        idx.push(b, b + 1, n, n, b + 1, n + 1);
        idx.push(b + 1, b + 2, n + 1, n + 1, b + 2, n + 2);
        idx.push(b + 2, b + 3, n + 2, n + 2, b + 3, n + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // Cable-stayed bridge steel stay cables radiating cleanly from twin A-frame pylons
  const cableGeo = useMemo(() => {
    const verts: number[] = [];
    for (const pz of [-170, -240]) {
      const topY = FLYOVER_DECK_Y + 31;
      for (const side of [-EXPY_HALF_W + 0.5, EXPY_HALF_W - 0.5]) {
        for (const dz of [-42, -32, -22, -12, 12, 22, 32, 42]) {
          verts.push(EXPY_X + side, topY - Math.abs(dz) * 0.16, pz);
          verts.push(EXPY_X + side, FLYOVER_DECK_Y + 0.5, pz + dz);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    return g;
  }, []);

  const riverMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: RIVER_VERT,
        fragmentShader: RIVER_FRAG,
        transparent: true,
        depthWrite: true,
        uniforms: {
          uNormalMap: { value: assets.waterNormal },
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
          uFogColor: { value: new THREE.Color('#dce8f0') },
        },
      }),
    [assets.waterNormal]
  );

  // Precomputed instanced counts (concrete pillars, jersey barriers, highway streetlights)
  const instData = useMemo(() => {
    const pillars: { x: number; y: number; z: number; h: number }[] = [];
    for (let z = 60; z >= -310; z -= 34) {
      if (Math.abs(z - RIVER_Z) < 28) continue;
      const deckY = getFlyoverDeckYAtZ(z);
      if (!deckY || deckY < 2.2) continue;
      pillars.push({ x: EXPY_X - 6.4, y: deckY * 0.5 - 0.6, z, h: deckY });
      pillars.push({ x: EXPY_X + 6.4, y: deckY * 0.5 - 0.6, z, h: deckY });
    }
    const barriers: { x: number; y: number; z: number }[] = [];
    for (let z = 136; z >= -382; z -= 10) {
      const y = (getFlyoverDeckYAtZ(z) ?? 0.56) + 0.55;
      barriers.push({ x: EXPY_X, y, z });
      barriers.push({ x: EXPY_X - EXPY_HALF_W + 0.35, y, z });
      barriers.push({ x: EXPY_X + EXPY_HALF_W - 0.35, y, z });
    }
    const lamps: { x: number; y: number; z: number }[] = [];
    for (let z = 230; z >= -360; z -= 32) {
      const y = getFlyoverDeckYAtZ(z) ?? 0.56;
      lamps.push({ x: EXPY_X - EXPY_HALF_W - 0.35, y, z });
      lamps.push({ x: EXPY_X + EXPY_HALF_W + 0.35, y, z });
    }
    return { pillars, barriers, lamps };
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (pillarRef.current) {
      instData.pillars.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.75, p.h, 1.75);
        dummy.updateMatrix();
        pillarRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pillarRef.current.instanceMatrix.needsUpdate = true;
    }
    if (barrierRef.current) {
      instData.barriers.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.set(0.55, 1.05, 9.6);
        dummy.updateMatrix();
        barrierRef.current!.setMatrixAt(i, dummy.matrix);
      });
      barrierRef.current.instanceMatrix.needsUpdate = true;
    }
    if (lampRef.current && lampBulbRef.current) {
      instData.lamps.forEach((l, i) => {
        dummy.position.set(l.x, l.y + 4.4, l.z);
        dummy.scale.set(0.22, 8.8, 0.22);
        dummy.updateMatrix();
        lampRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(l.x + (l.x < EXPY_X ? 1.1 : -1.1), l.y + 8.75, l.z);
        dummy.scale.set(1.8, 0.2, 0.5);
        dummy.updateMatrix();
        lampBulbRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampRef.current.instanceMatrix.needsUpdate = true;
      lampBulbRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [instData]);

  useEffect(() => {
    return () => {
      flyoverGeo.dispose();
      girderGeo.dispose();
      cableGeo.dispose();
      riverMat.dispose();
      assets.asphaltPbr.dispose();
      assets.waterNormal.dispose();
      assets.gantryA.dispose();
      assets.gantryB.dispose();
      assets.glassTex.dispose();
      assets.hotelTex.dispose();
      assets.hotelSign.dispose();
      assets.ad1.dispose();
      assets.ad2.dispose();
    };
  }, [flyoverGeo, girderGeo, cableGeo, riverMat, assets]);

  useFrame(({ scene }, delta) => {
    if (!visible) return;
    riverMat.uniforms.uTime.value += Math.min(delta, 0.05);
    riverMat.uniforms.uSunDir.value.set(skyState.sunDirX, Math.max(0.08, skyState.sunDirY), skyState.sunDirZ);
    if (scene.fog instanceof THREE.FogExp2) {
      riverMat.uniforms.uFogColor.value.copy(scene.fog.color);
    }
  });

  if (!visible) return null;

  return (
    <group name="highway-infrastructure">
      {/* 1. Wide 6-lane ground-level Expressway underneath flyover */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[EXPY_X, 0.52, (EXPY_Z_START + EXPY_Z_END) * 0.5]} receiveShadow>
        <planeGeometry args={[EXPY_HALF_W * 2, EXPY_Z_START - EXPY_Z_END, 1, 1]} />
        <meshStandardMaterial
          color="#4c4a46"
          roughnessMap={quality !== 'low' ? assets.asphaltPbr.roughnessMap : undefined}
          bumpMap={quality !== 'low' ? assets.asphaltPbr.bumpMap : undefined}
          bumpScale={0.04}
          roughness={0.9}
        />
      </mesh>
      {/* Crisp white dashed lane markings down 6-lane ground highway */}
      {[-7.8, -3.9, 3.9, 7.8].map((lx) => (
        <mesh key={`ln-${lx}`} rotation={[-Math.PI / 2, 0, 0]} position={[EXPY_X + lx, 0.55, (EXPY_Z_START + EXPY_Z_END) * 0.5]}>
          <planeGeometry args={[0.18, EXPY_Z_START - EXPY_Z_END - 20]} />
          <meshBasicMaterial color="#e5e7eb" transparent opacity={0.62} />
        </mesh>
      ))}

      {/* 2. Elevated Concrete Flyover Deck + Solid Girder Underside */}
      <mesh geometry={flyoverGeo} receiveShadow castShadow>
        <meshStandardMaterial
          color="#52504c"
          roughnessMap={quality !== 'low' ? assets.asphaltPbr.roughnessMap : undefined}
          roughness={0.86}
        />
      </mesh>
      <mesh geometry={girderGeo} receiveShadow castShadow>
        <meshStandardMaterial color="#b4afa6" roughness={0.9} />
      </mesh>

      {/* 3. Instanced Pillars, Jersey Barriers & Overhead Streetlights */}
      <instancedMesh ref={pillarRef} args={[undefined, undefined, instData.pillars.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.72, 1, 10]} />
        <meshStandardMaterial color="#a8a29e" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={barrierRef} args={[undefined, undefined, instData.barriers.length]} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={lampRef} args={[undefined, undefined, instData.lamps.length]}>
        <cylinderGeometry args={[0.45, 0.65, 1, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={lampBulbRef} args={[undefined, undefined, instData.lamps.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#fef08a" toneMapped={false} />
      </instancedMesh>

      {/* 4. Cable-Stayed River Bridge Twin A-Frame Pylons & Steel Stay Cables */}
      {[-170, -240].map((pz) => (
        <group key={`pylon-${pz}`} position={[EXPY_X, 0, pz]}>
          <mesh position={[-EXPY_HALF_W + 0.5, (FLYOVER_DECK_Y + 31) * 0.5, 0]} castShadow>
            <boxGeometry args={[1.55, FLYOVER_DECK_Y + 31, 2.2]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.75} />
          </mesh>
          <mesh position={[EXPY_HALF_W - 0.5, (FLYOVER_DECK_Y + 31) * 0.5, 0]} castShadow>
            <boxGeometry args={[1.55, FLYOVER_DECK_Y + 31, 2.2]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.75} />
          </mesh>
          <mesh position={[0, FLYOVER_DECK_Y + 23, 0]}>
            <boxGeometry args={[EXPY_HALF_W * 2 - 0.5, 1.8, 1.8]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
          </mesh>
        </group>
      ))}
      <lineSegments geometry={cableGeo}>
        <lineBasicMaterial color="#e2e8f0" />
      </lineSegments>

      {/* 5. Overhead Green Destination Gantries */}
      {[
        { z: 168, y: 0.56, tex: assets.gantryA },
        { z: -130, y: FLYOVER_DECK_Y, tex: assets.gantryB },
      ].map((gt, i) => (
        <group key={`gt-${i}`} position={[EXPY_X, gt.y, gt.z]}>
          {[-EXPY_HALF_W - 0.5, EXPY_HALF_W + 0.5].map((px) => (
            <mesh key={px} position={[px, 4.2, 0]} castShadow>
              <cylinderGeometry args={[0.3, 0.36, 8.4, 8]} />
              <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0, 7.6, 0]}>
            <boxGeometry args={[EXPY_HALF_W * 2 + 1.4, 0.55, 0.55]} />
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.35} />
          </mesh>
          <mesh position={[0, 7.6, 0.36]}>
            <boxGeometry args={[14.5, 2.8, 0.14]} />
            <meshStandardMaterial map={gt.tex} roughness={0.42} />
          </mesh>
        </group>
      ))}

      {/* 6. Animated Flowing River Channel passing cleanly underneath the Cable-Stayed Bridge */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-176, 0.25, RIVER_Z]} material={riverMat} renderOrder={2}>
        <planeGeometry args={[520, RIVER_HALF_W * 2, 1, 1]} />
      </mesh>

      {/* 7. Full-Scale Multi-Story Indian Urban Skyline (zero demo boxes!) */}
      {/* Glass Commercial IT High-Rise #1 (with rooftop helipad + AC chillers!) */}
      <group position={[-132, 0.4, 148]}>
        <mesh position={[0, 21, 0]} castShadow receiveShadow>
          <boxGeometry args={[28, 42, 24]} />
          <meshPhysicalMaterial map={assets.glassTex} metalness={0.45} roughness={0.14} clearcoat={0.9} clearcoatRoughness={0.08} />
        </mesh>
        <mesh position={[0, 2.6, 12.6]}>
          <boxGeometry args={[16, 0.6, 4.2]} />
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 42.12, 0]}>
          <ringGeometry args={[5.5, 6.4, 24]} />
          <meshBasicMaterial color="#fde047" />
        </mesh>
        <mesh position={[-7, 43.2, -6]}>
          <boxGeometry args={[5, 2.4, 4]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.6} />
        </mesh>
      </group>

      {/* Glass Commercial IT High-Rise #2 */}
      <group position={[-130, 0.4, 198]}>
        <mesh position={[0, 17, 0]} castShadow receiveShadow>
          <boxGeometry args={[24, 34, 22]} />
          <meshPhysicalMaterial map={assets.glassTex} color="#dbeafe" metalness={0.48} roughness={0.14} clearcoat={0.9} />
        </mesh>
        <mesh position={[0, 35.2, 0]}>
          <boxGeometry args={[14, 2.4, 10]} />
          <meshStandardMaterial color="#64748b" roughness={0.65} />
        </mesh>
      </group>

      {/* GRAND DECCAN HOTEL TOWER (with covered drop-off portico & glowing signage!) */}
      <group position={[-124, 0.4, -24]}>
        <mesh position={[0, 16, 0]} castShadow receiveShadow>
          <boxGeometry args={[30, 32, 26]} />
          <meshStandardMaterial map={assets.hotelTex} roughness={0.78} />
        </mesh>
        {/* Covered Porte-cochère drop-off portico */}
        <mesh position={[-18.5, 4.2, 0]} castShadow>
          <boxGeometry args={[9, 0.65, 13]} />
          <meshStandardMaterial color="#d6cfc2" roughness={0.75} />
        </mesh>
        {[-22, -22].map((_, i) => (
          <mesh key={i} position={[-22, 2.1, i === 0 ? -5.2 : 5.2]} castShadow>
            <cylinderGeometry args={[0.42, 0.48, 4.2, 10]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.4} />
          </mesh>
        ))}
        {/* Glowing hotel crown sign */}
        <mesh position={[-15.2, 27.5, 0]} rotation={[0, -Math.PI * 0.5, 0]}>
          <planeGeometry args={[19, 4.8]} />
          <meshBasicMaterial map={assets.hotelSign} toneMapped={false} />
        </mesh>
      </group>

      {/* Auto Showroom Building near Expressway Tech Hub */}
      <group position={[-128, 0.4, 86]}>
        <mesh position={[0, 6.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[24, 12.4, 20]} />
          <meshStandardMaterial color="#1e293b" roughness={0.55} />
        </mesh>
        <mesh position={[-12.1, 3.4, 0]} rotation={[0, -Math.PI * 0.5, 0]}>
          <planeGeometry args={[16, 5.8]} />
          <meshPhysicalMaterial color="#1e3a5f" roughness={0.08} metalness={0.4} clearcoat={1.0} transparent opacity={0.62} />
        </mesh>
        <mesh position={[-12.2, 9.8, 0]} rotation={[0, -Math.PI * 0.5, 0]}>
          <planeGeometry args={[16, 3.8]} />
          <meshBasicMaterial map={assets.ad1} toneMapped={false} />
        </mesh>
      </group>

      {/* Roadside Overhead Hoardings / Billboards */}
      <group position={[-156, 0.4, 34]}>
        <mesh position={[0, 5.2, 0]}>
          <cylinderGeometry args={[0.35, 0.42, 10.4, 8]} />
          <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 10.6, 0.3]}>
          <boxGeometry args={[11, 4.1, 0.28]} />
          <meshStandardMaterial map={assets.ad2} roughness={0.48} />
        </mesh>
      </group>
    </group>
  );
}
