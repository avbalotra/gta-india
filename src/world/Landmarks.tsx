import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hash2 } from './Biomes';
import {
  BRIDGE_CENTER,
  INDIA_GATE_CENTER,
  ROAD_SEGMENTS,
  getTerrainHeight,
} from './RoadNetwork';
import { getWorldPropLayout } from './WorldPropLayout';
import { skyState } from '../state/worldState';

// Procedural window-lit facade texture for skyscrapers & city blocks
function createWindowTextures() {
  const colorCanvas = document.createElement('canvas');
  const emCanvas = document.createElement('canvas');
  colorCanvas.width = emCanvas.width = 256;
  colorCanvas.height = emCanvas.height = 512;

  const cCtx = colorCanvas.getContext('2d')!;
  const eCtx = emCanvas.getContext('2d')!;

  cCtx.fillStyle = '#dde3ea';
  cCtx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const padX = 6;
  const padY = 6;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = hash2(c * 13 + 7, r * 29 + 3);
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const w = cellW - padX * 2;
      const h = cellH - padY * 2;

      // Reflective tinted glass pane
      cCtx.fillStyle = seed > 0.5 ? '#26384d' : '#1f3042';
      cCtx.fillRect(x, y, w, h);

      // Lit warm apartments/offices at dusk/night
      if (seed > 0.36) {
        const warm = seed > 0.68 ? '#ffd38a' : seed > 0.5 ? '#ffefc2' : '#9bd8ff';
        eCtx.fillStyle = warm;
        eCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return { map, emissiveMap };
}

function createLightPoolTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 210, 128, 0.92)');
  grad.addColorStop(0.35, 'rgba(255, 178, 86, 0.45)');
  grad.addColorStop(1, 'rgba(255, 145, 50, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  rotZ?: number;
  color: string;
}

function usePopulateInstanced(
  ref: React.RefObject<THREE.InstancedMesh | null>,
  items: Placement[],
  useColors = true
) {
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, it.rotZ ?? 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (useColors) {
        color.set(it.color);
        mesh.setColorAt(i, color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [ref, items, useColors]);
}

// Monumental stylized India Gate (Delhi NCR) with authentic vaulted arch & evening uplighting
function IndiaGateMonument() {
  const flameRef = useRef<THREE.Mesh>(null);
  const uplightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const { x, y, z } = INDIA_GATE_CENTER;

  // Sculpted upper triumphal arch spandrel with clean semicircular vault cutout facing North-South
  const archGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-8.8, 0);
    shape.lineTo(-8.8, 17.8);
    shape.lineTo(8.8, 17.8);
    shape.lineTo(8.8, 0);
    shape.lineTo(3.45, 0);
    shape.lineTo(3.45, 10.6);
    shape.absarc(0, 10.6, 3.45, 0, Math.PI, false);
    shape.lineTo(-3.45, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 8.6,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.2,
      bevelSegments: 2,
      curveSegments: 24,
    });
    geo.translate(0, 0, -4.3);
    return geo;
  }, []);

  useEffect(() => () => archGeo.dispose(), [archGeo]);

  useFrame(({ clock }) => {
    if (flameRef.current) {
      const t = clock.elapsedTime;
      const pulse = 1 + Math.sin(t * 7.3) * 0.14 + Math.cos(t * 11.2) * 0.08;
      flameRef.current.scale.set(pulse, 1 + Math.sin(t * 9.5) * 0.22, pulse);
    }
    if (uplightMatRef.current) {
      const dusk = Math.max(0, Math.min(1, (0.20 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
      uplightMatRef.current.opacity = 0.03 + dusk * 0.22;
    }
  });

  const sandstone = '#cf8d5d';
  const warmStone = '#deb080';
  const darkStone = '#9c5f3b';

  return (
    <group position={[x, y + 0.32, z]}>
      {/* Stepped octagonal plinth */}
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <boxGeometry args={[20.5, 1.4, 11.5]} />
        <meshStandardMaterial color={darkStone} roughness={0.88} />
      </mesh>
      <mesh position={[0, 1.65, 0]} castShadow receiveShadow>
        <boxGeometry args={[18.8, 0.7, 10.2]} />
        <meshStandardMaterial color={warmStone} roughness={0.85} />
      </mesh>

      {/* Main Sculpted Sandstone Arch Body (authentic North-South vaulted opening!) */}
      <mesh geometry={archGeo} position={[0, 2.0, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={sandstone} roughness={0.82} />
      </mesh>

      {/* Decorative side niche insets on piers */}
      {[-6.15, 6.15].map((px) => (
        <group key={px} position={[px, 2.0, 0]}>
          <mesh position={[0, 6.2, 4.48]}>
            <boxGeometry args={[2.3, 7.6, 0.22]} />
            <meshStandardMaterial color={darkStone} roughness={0.9} />
          </mesh>
          <mesh position={[0, 6.2, -4.48]}>
            <boxGeometry args={[2.3, 7.6, 0.22]} />
            <meshStandardMaterial color={darkStone} roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Carved cornice ledge */}
      <mesh position={[0, 20.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[19.2, 1.0, 9.8]} />
        <meshStandardMaterial color={warmStone} roughness={0.78} />
      </mesh>
      {/* Stepped Attic Crown */}
      <mesh position={[0, 22.0, 0]} castShadow receiveShadow>
        <boxGeometry args={[16.2, 2.5, 7.8]} />
        <meshStandardMaterial color={sandstone} roughness={0.82} />
      </mesh>
      <mesh position={[0, 23.65, 0]} castShadow receiveShadow>
        <boxGeometry args={[17.0, 0.8, 8.4]} />
        <meshStandardMaterial color={warmStone} roughness={0.8} />
      </mesh>
      <mesh position={[0, 24.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.8, 1.15, 6.2]} />
        <meshStandardMaterial color={darkStone} roughness={0.86} />
      </mesh>
      {/* Stylized crowning dome/bowl */}
      <mesh position={[0, 25.45, 0]} castShadow>
        <cylinderGeometry args={[3.2, 4.0, 0.85, 20]} />
        <meshStandardMaterial color={warmStone} roughness={0.8} />
      </mesh>

      {/* Subtle inscribed header band facing south & north */}
      {[4.52, -4.52].map((fz) => (
        <mesh key={fz} position={[0, 18.4, fz]}>
          <boxGeometry args={[13.2, 1.2, 0.14]} />
          <meshStandardMaterial color="#8f5333" roughness={0.86} />
        </mesh>
      ))}

      {/* Amar Jawan Jyoti eternal flame memorial beneath the arch */}
      <group position={[0, 2.0, 0]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[2.3, 0.9, 2.3]} />
          <meshStandardMaterial color="#1f242c" roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh ref={flameRef} position={[0, 1.45, 0]}>
          <coneGeometry args={[0.38, 1.25, 8]} />
          <meshBasicMaterial color="#ffaa38" />
        </mesh>
      </group>

      {/* Subtle evening uplight beams illuminating India Gate's piers */}
      {[-6.1, 6.1].map((px) =>
        [-5.1, 5.1].map((pz) => (
          <mesh key={`up-${px}-${pz}`} position={[px, 8.2, pz]}>
            <coneGeometry args={[3.4, 15.6, 10, 1, true]} />
            <meshBasicMaterial
              ref={px < 0 && pz > 0 ? uplightMatRef : undefined}
              color="#ffd28a"
              transparent
              opacity={0.12}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))
      )}

      {/* Ceremonial reflecting pools flanking Kartavya Path south of India Gate */}
      {[-11.8, 11.8].map((px) => (
        <mesh key={`pool-${px}`} position={[px, -0.1, 88]} receiveShadow>
          <boxGeometry args={[4.2, 0.12, 92]} />
          <meshStandardMaterial
            color="#2b7e96"
            roughness={0.12}
            metalness={0.45}
          />
        </mesh>
      ))}
    </group>
  );
}

function DeltaBridge() {
  const bridgeGroup = useMemo(() => {
    const main = ROAD_SEGMENTS.find((r) => r.id === 'hwy_east_delta') ?? ROAD_SEGMENTS[0];
    // Find exact road sample closest to BRIDGE_CENTER
    let best = main.samples[0];
    let bestD = Infinity;
    for (const s of main.samples) {
      const d = Math.hypot(s.x - BRIDGE_CENTER.x, s.z - BRIDGE_CENTER.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    const angle = Math.atan2(best.tx, best.tz); // align local +Z along road tangent
    return { x: best.x, y: best.y, z: best.z, angle };
  }, []);

  const steelColor = '#5d6b7a';
  const trussLen = 68;
  const halfW = 7.4;

  return (
    <group position={[bridgeGroup.x, bridgeGroup.y, bridgeGroup.z]} rotation={[0, bridgeGroup.angle, 0]}>
      {/* Twin monumental steel pylons rising from concrete river piers */}
      {[-24, 24].map((pz) => (
        <group key={pz} position={[0, 0, pz]}>
          {/* Concrete pier submerged in delta water */}
          <mesh position={[0, -7.2, 0]} receiveShadow>
            <boxGeometry args={[18, 15, 4.8]} />
            <meshStandardMaterial color="#878d94" roughness={0.92} />
          </mesh>
          {/* Steel vertical tower legs */}
          {[-halfW, halfW].map((lx) => (
            <mesh key={lx} position={[lx, 12.5, 0]} castShadow>
              <boxGeometry args={[1.6, 26, 2.2]} />
              <meshStandardMaterial color={steelColor} metalness={0.68} roughness={0.38} />
            </mesh>
          ))}
          {/* Upper cross portals */}
          <mesh position={[0, 23.5, 0]} castShadow>
            <boxGeometry args={[halfW * 2 + 1.8, 2.0, 1.8]} />
            <meshStandardMaterial color={steelColor} metalness={0.68} roughness={0.38} />
          </mesh>
          <mesh position={[0, 16.5, 0]} castShadow>
            <boxGeometry args={[halfW * 2 + 1.2, 1.2, 1.4]} />
            <meshStandardMaterial color={steelColor} metalness={0.65} roughness={0.42} />
          </mesh>
        </group>
      ))}

      {/* Side truss girders & angled cantilever tension beams */}
      {[-halfW, halfW].map((lx) => (
        <group key={`side-${lx}`}>
          {/* Bottom deck side beam */}
          <mesh position={[lx, 0.2, 0]} castShadow>
            <boxGeometry args={[0.9, 1.2, trussLen]} />
            <meshStandardMaterial color={steelColor} metalness={0.65} roughness={0.4} />
          </mesh>
          {/* Central suspended top chord */}
          <mesh position={[lx, 12.5, 0]} castShadow>
            <boxGeometry args={[0.8, 0.85, 48]} />
            <meshStandardMaterial color={steelColor} metalness={0.65} roughness={0.4} />
          </mesh>
          {/* Diagonal stay struts sloping down from pylons */}
          {[-1, 1].map((s) => (
            <mesh
              key={s}
              position={[lx, 14.5, s * 29.5]}
              rotation={[s * 0.88, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.75, 0.75, 19]} />
              <meshStandardMaterial color={steelColor} metalness={0.68} roughness={0.38} />
            </mesh>
          ))}
          {/* Vertical hanger rods */}
          {[-16, -8, 0, 8, 16].map((hz) => (
            <mesh key={hz} position={[lx, 6.2, hz]}>
              <boxGeometry args={[0.38, 12.5, 0.38]} />
              <meshStandardMaterial color="#7b8794" metalness={0.6} roughness={0.45} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Twin sweeping parabolic steel-arch ribs spanning between pylons (Kolkata icon!) */}
      {[-halfW, halfW].map((lx) => (
        <group key={`arch-${lx}`}>
          {Array.from({ length: 12 }).map((_, i) => {
            const t0 = i / 12;
            const t1 = (i + 1) / 12;
            const tm = (t0 + t1) * 0.5;
            const z0 = -24 + t0 * 48;
            const z1 = -24 + t1 * 48;
            const y0 = 12.2 + Math.sin(t0 * Math.PI) * 14.5;
            const y1 = 12.2 + Math.sin(t1 * Math.PI) * 14.5;
            const segLen = Math.hypot(z1 - z0, y1 - y0);
            const pitch = Math.atan2(y1 - y0, z1 - z0);
            return (
              <mesh
                key={i}
                position={[lx, (y0 + y1) * 0.5, -24 + tm * 48]}
                rotation={[-pitch, 0, 0]}
                castShadow
              >
                <boxGeometry args={[0.92, 0.92, segLen + 0.3]} />
                <meshStandardMaterial color={steelColor} metalness={0.72} roughness={0.34} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
}

// Drivable Bandra-Worli Sea Link cable-stayed pylons & stay cables snapped directly to ROAD_GRAPH!
function MumbaiSeaLink() {
  const cableMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const seaLink = useMemo(() => {
    const edge = ROAD_SEGMENTS.find((s) => s.id === 'mumbai_sealink');
    if (!edge || edge.samples.length < 10) return null;
    const n = edge.samples.length;
    const pylonIndices = [Math.floor(n * 0.34), Math.floor(n * 0.66)];
    const pierIndices = [Math.floor(n * 0.16), Math.floor(n * 0.34), Math.floor(n * 0.5), Math.floor(n * 0.66), Math.floor(n * 0.84)];
    const hw = edge.halfWidth + 0.7;
    return {
      pylons: pylonIndices.map((idx) => ({ s: edge.samples[idx], idx })),
      piers: pierIndices.map((idx) => edge.samples[idx]),
      hw,
    };
  }, []);

  useFrame(() => {
    if (cableMatRef.current) {
      const dusk = Math.max(0, Math.min(1, (0.20 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
      const v = 0.7 + dusk * 0.3;
      cableMatRef.current.color.setRGB(1.0 * v, 0.96 * v, 0.86 * v);
    }
  });

  if (!seaLink) return null;

  return (
    <group name="mumbai-sealink-structure">
      {/* Concrete marine piers supporting the drivable Sea Link deck from seabed */}
      {seaLink.piers.map((s, i) => (
        <mesh
          key={`pier-${i}`}
          position={[s.x, (s.y - 12) * 0.5, s.z]}
          rotation={[0, Math.atan2(-s.tx, -s.tz), 0]}
        >
          <boxGeometry args={[seaLink.hw * 2.0, s.y + 12, 3.0]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
        </mesh>
      ))}

      {/* Twin iconic angled white A-frame cable-stayed pylons framing the roadway */}
      {seaLink.pylons.map(({ s }, pi) => {
        const angle = Math.atan2(-s.tx, -s.tz);
        const pylonH = 34;
        return (
          <group key={`pylon-${pi}`} position={[s.x, s.y + 0.14, s.z]} rotation={[0, angle, 0]}>
            {[-seaLink.hw, seaLink.hw].map((lx) => (
              <group key={`leg-${lx}`}>
                <mesh
                  position={[lx * 0.86, pylonH * 0.5, 0]}
                  rotation={[0, 0, lx < 0 ? -0.1 : 0.1]}
                  castShadow
                >
                  <boxGeometry args={[1.9, pylonH, 2.1]} />
                  <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
                </mesh>
                {/* Fanning glowing stay cables forward & back along the deck */}
                {[-1, 1].map((dir) =>
                  [7, 13, 19, 25].map((dist) => {
                    const topY = pylonH - 4 - (dist / 36) * 4;
                    const dz = dir * dist;
                    const len = Math.hypot(dz, topY);
                    const rotX = Math.atan2(dz, topY);
                    return (
                      <mesh
                        key={`c-${dir}-${dist}`}
                        position={[lx * 0.94, topY * 0.5 + 0.2, dz * 0.5]}
                        rotation={[rotX, 0, 0]}
                      >
                        <boxGeometry args={[0.14, len, 0.14]} />
                        <meshBasicMaterial ref={cableMatRef} color="#fff7e6" />
                      </mesh>
                    );
                  })
                )}
              </group>
            ))}
            {/* Overhead crown cross-tie */}
            <mesh position={[0, pylonH - 3.2, 0]} castShadow>
              <boxGeometry args={[seaLink.hw * 1.6, 2.0, 2.0]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.48} />
            </mesh>
            {/* Aviation red beacon */}
            <mesh position={[0, pylonH + 0.4, 0]}>
              <sphereGeometry args={[0.68, 8, 8]} />
              <meshBasicMaterial color="#ef4444" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// North / Punjab Golden-Roofed Temple & Heritage Pavilion Silhouette alongside Sarovar Pool
function GoldenTemplePavilion() {
  const pos = useMemo(() => {
    const x = -80;
    const z = -346;
    return { x, y: getTerrainHeight(x, z), z };
  }, []);

  const marble = '#f8fafc';
  const gold = '#f5b82e';

  return (
    <group position={[pos.x, pos.y - 0.3, pos.z]} rotation={[0, 0.25, 0]}>
      {/* Reflective sacred marble pool perimeter (Sarovar) */}
      <mesh position={[0, 0.2, 0]} receiveShadow>
        <boxGeometry args={[34, 0.5, 28]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.5, 0]} receiveShadow>
        <boxGeometry args={[28, 0.14, 22]} />
        <meshStandardMaterial color="#1f8aa6" roughness={0.1} metalness={0.48} />
      </mesh>

      {/* Marble causeway bridge leading from edge to central pavilion */}
      <mesh position={[0, 0.72, 7.6]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 0.45, 11.5]} />
        <meshStandardMaterial color={marble} roughness={0.55} />
      </mesh>

      {/* Central marble & gilded sanctum */}
      <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.4, 5.2, 12.4]} />
        <meshStandardMaterial color={marble} roughness={0.48} />
      </mesh>
      {/* Golden upper cladding cornice */}
      <mesh position={[0, 5.9, 0]} castShadow>
        <boxGeometry args={[13.2, 1.35, 13.2]} />
        <meshStandardMaterial color={gold} metalness={0.82} roughness={0.22} />
      </mesh>
      {/* Iconic central ribbed golden lotus dome */}
      <mesh position={[0, 7.6, 0]} castShadow>
        <sphereGeometry args={[3.9, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
        <meshStandardMaterial color={gold} metalness={0.88} roughness={0.18} />
      </mesh>
      <mesh position={[0, 11.2, 0]}>
        <coneGeometry args={[0.72, 2.8, 8]} />
        <meshStandardMaterial color="#fde047" metalness={0.9} roughness={0.16} />
      </mesh>
      {/* Four golden corner chhatri domelets */}
      {[
        [-4.8, -4.8],
        [4.8, -4.8],
        [-4.8, 4.8],
        [4.8, 4.8],
      ].map(([cx, cz], idx) => (
        <mesh key={idx} position={[cx, 7.05, cz]} castShadow>
          <sphereGeometry args={[1.45, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          <meshStandardMaterial color={gold} metalness={0.86} roughness={0.2} />
        </mesh>
      ))}
      {/* Entrance marble Darshani Deori gateway */}
      <mesh position={[0, 3.0, 13.8]} castShadow>
        <boxGeometry args={[7.4, 5.4, 2.6]} />
        <meshStandardMaterial color={marble} roughness={0.55} />
      </mesh>
      <mesh position={[0, 6.2, 13.8]} castShadow>
        <sphereGeometry args={[1.65, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
        <meshStandardMaterial color={gold} metalness={0.86} roughness={0.22} />
      </mesh>
    </group>
  );
}

// Rajasthan Hilltop Sandstone Fort overlooking the Thar dunes
function RajasthanFort() {
  const pos = useMemo(() => {
    const x = -256;
    const z = -202;
    return { x, y: getTerrainHeight(x, z), z };
  }, []);

  const goldSand = '#d69c5c';
  const darkSand = '#ad7240';

  return (
    <group position={[pos.x, pos.y - 1.2, pos.z]} rotation={[0, 0.45, 0]}>
      {/* Main fortress plinth */}
      <mesh position={[0, 4.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[28, 10, 20]} />
        <meshStandardMaterial color={goldSand} roughness={0.88} />
      </mesh>
      {/* Corner tapered bastion towers */}
      {[
        [-14, -10],
        [14, -10],
        [-14, 10],
        [14, 10],
      ].map(([bx, bz], i) => (
        <group key={i} position={[bx, 0, bz]}>
          <mesh position={[0, 6.5, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[3.4, 4.3, 13, 10]} />
            <meshStandardMaterial color={darkSand} roughness={0.86} />
          </mesh>
          {/* Sandstone domed chhatri turret */}
          <mesh position={[0, 14.2, 0]} castShadow>
            <sphereGeometry args={[2.5, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color="#e6ba83" roughness={0.8} />
          </mesh>
        </group>
      ))}
      {/* Central palace keep */}
      <mesh position={[0, 11.8, -1.5]} castShadow receiveShadow>
        <boxGeometry args={[14, 6.2, 10]} />
        <meshStandardMaterial color="#e3b178" roughness={0.84} />
      </mesh>
      <mesh position={[0, 15.8, -1.5]} castShadow>
        <sphereGeometry args={[3.4, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
        <meshStandardMaterial color="#f0ca96" roughness={0.78} />
      </mesh>
      <mesh position={[0, 19.6, -1.5]}>
        <coneGeometry args={[0.6, 2.2, 6]} />
        <meshStandardMaterial color="#f4c430" metalness={0.65} roughness={0.3} />
      </mesh>
    </group>
  );
}

function HimalayanPassArch() {
  const pass = useMemo(() => {
    const main = ROAD_SEGMENTS.find((r) => r.id === 'hwy_himalaya_pass') ?? ROAD_SEGMENTS[0];
    let best = main.samples[0];
    let bestZ = Infinity;
    for (const s of main.samples) {
      if (s.z < bestZ) {
        bestZ = s.z;
        best = s;
      }
    }
    return { x: best.x, y: best.y, z: best.z, angle: Math.atan2(best.tx, best.tz) };
  }, []);

  const flagColors = ['#3b82f6', '#f8fafc', '#ef4444', '#22c55e', '#facc15'];

  return (
    <group position={[pass.x, pass.y, pass.z]} rotation={[0, pass.angle, 0]}>
      {/* Twin rough-hewn stone pillars flanking the pass */}
      {[-8.2, 8.2].map((px) => (
        <group key={px} position={[px, 0, 0]}>
          <mesh position={[0, 5.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.3, 10.6, 2.3]} />
            <meshStandardMaterial color="#7d8491" roughness={0.92} />
          </mesh>
          <mesh position={[0, 10.8, 0]} castShadow>
            <coneGeometry args={[2.1, 2.2, 4]} />
            <meshStandardMaterial color="#eef2f6" roughness={0.85} />
          </mesh>
        </group>
      ))}
      {/* Overhead timber crossbeam */}
      <mesh position={[0, 9.6, 0]} castShadow>
        <boxGeometry args={[17.8, 0.85, 0.9]} />
        <meshStandardMaterial color="#7c4a2a" roughness={0.9} />
      </mesh>
      {/* Prayer flags strung cleanly across the pass */}
      {Array.from({ length: 10 }).map((_, i) => {
        const fx = -6.2 + i * 1.38;
        const dip = Math.sin((i / 9) * Math.PI) * 1.05;
        return (
          <mesh key={i} position={[fx, 8.75 - dip, 0]} rotation={[0, 0, 0.08]}>
            <boxGeometry args={[0.92, 0.85, 0.08]} />
            <meshStandardMaterial color={flagColors[i % flagColors.length]} roughness={0.8} />
          </mesh>
        );
      })}
    </group>
  );
}

function SouthernCapeLighthouse() {
  const beamRef = useRef<THREE.Group>(null);
  const pos = useMemo(() => {
    const x = -18;
    const z = 492;
    return { x, y: Math.max(2.2, getTerrainHeight(x, z)), z };
  }, []);

  useFrame(({ clock }) => {
    if (beamRef.current) {
      beamRef.current.rotation.y = clock.elapsedTime * 0.7;
    }
  });

  return (
    <group position={[pos.x, pos.y - 0.5, pos.z]}>
      {/* Rocky base terrace */}
      <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[6.8, 8.6, 3.2, 12]} />
        <meshStandardMaterial color="#6e655f" roughness={0.95} />
      </mesh>
      {/* Striped red & white coastal lighthouse tower */}
      <mesh position={[0, 6.2, 0]} castShadow>
        <cylinderGeometry args={[2.2, 3.1, 6.8, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.78} />
      </mesh>
      <mesh position={[0, 11.4, 0]} castShadow>
        <cylinderGeometry args={[1.8, 2.2, 4.0, 12]} />
        <meshStandardMaterial color="#dc2626" roughness={0.78} />
      </mesh>
      <mesh position={[0, 15.2, 0]} castShadow>
        <cylinderGeometry args={[1.5, 1.8, 3.8, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.78} />
      </mesh>
      {/* Beacon lantern room */}
      <mesh position={[0, 18.0, 0]}>
        <cylinderGeometry args={[1.45, 1.45, 1.9, 10]} />
        <meshBasicMaterial color="#fef08a" />
      </mesh>
      <mesh position={[0, 19.6, 0]} castShadow>
        <coneGeometry args={[1.9, 1.7, 10]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.7} />
      </mesh>
      {/* Rotating lighthouse beams */}
      <group ref={beamRef} position={[0, 18.0, 0]}>
        <mesh position={[0, 0, 18]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[4.2, 36, 10, 1, true]} />
          <meshBasicMaterial
            color="#fef3c7"
            transparent
            opacity={0.11}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}

export function Landmarks() {
  const windowTex = useMemo(() => createWindowTextures(), []);
  const lightPoolTex = useMemo(() => createLightPoolTexture(), []);
  const poolGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  const buildingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bulbMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const poolMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Refs for instanced meshes
  const buildingsRef = useRef<THREE.InstancedMesh>(null);
  const villaWallRef = useRef<THREE.InstancedMesh>(null);
  const villaRoofRef = useRef<THREE.InstancedMesh>(null);
  const villaFenceRef = useRef<THREE.InstancedMesh>(null);
  const bougainvilleaRef = useRef<THREE.InstancedMesh>(null);
  const parkedBodyRef = useRef<THREE.InstancedMesh>(null);
  const parkedCabinRef = useRef<THREE.InstancedMesh>(null);
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const broadleafRef = useRef<THREE.InstancedMesh>(null);
  const pineLowerRef = useRef<THREE.InstancedMesh>(null);
  const pineUpperRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmFrondRef = useRef<THREE.InstancedMesh>(null);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const bulbRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef<THREE.InstancedMesh>(null);

  // Load shared deterministic layout rejected against the road graph, junctions, buildings & props
  const worldProps = useMemo(() => getWorldPropLayout(), []);

  usePopulateInstanced(buildingsRef, worldProps.buildings);
  usePopulateInstanced(villaWallRef, worldProps.villaWalls);
  usePopulateInstanced(villaRoofRef, worldProps.villaRoofs);
  usePopulateInstanced(villaFenceRef, worldProps.villaFences);
  usePopulateInstanced(bougainvilleaRef, worldProps.bougainvillea);
  usePopulateInstanced(parkedBodyRef, worldProps.parkedBodies);
  usePopulateInstanced(parkedCabinRef, worldProps.parkedCabins);
  usePopulateInstanced(trunksRef, worldProps.trunks);
  usePopulateInstanced(broadleafRef, worldProps.broadleaf);
  usePopulateInstanced(pineLowerRef, worldProps.pineLower);
  usePopulateInstanced(pineUpperRef, worldProps.pineUpper);
  usePopulateInstanced(palmTrunkRef, worldProps.palmTrunks);
  usePopulateInstanced(palmFrondRef, worldProps.palmFronds);
  usePopulateInstanced(poleRef, worldProps.poles, false);
  usePopulateInstanced(bulbRef, worldProps.bulbs, false);
  usePopulateInstanced(poolRef, worldProps.pools, false);

  // Dynamically illuminate skyscraper windows, streetlights & golden light pools from dusk -> night!
  useFrame(() => {
    const n = skyState.nightFactor;
    const elev = skyState.sunElevation;
    const duskGlow = Math.max(0, Math.min(1, (0.22 - elev) / 0.28 + n * 0.4));

    if (buildingMatRef.current) {
      buildingMatRef.current.emissiveIntensity = duskGlow * 1.6;
    }
    if (bulbMatRef.current) {
      const brightness = 0.52 + duskGlow * 0.68;
      bulbMatRef.current.color.setRGB(1.0 * brightness, 0.82 * brightness, 0.44 * brightness);
    }
    if (poolMatRef.current) {
      poolMatRef.current.opacity = Math.max(0, duskGlow - 0.08) * 0.68;
    }
  });

  useEffect(() => {
    return () => {
      windowTex.map.dispose();
      windowTex.emissiveMap.dispose();
      lightPoolTex.dispose();
      poolGeo.dispose();
    };
  }, [windowTex, lightPoolTex, poolGeo]);

  return (
    <group name="india-landmarks">
      <IndiaGateMonument />
      <DeltaBridge />
      <MumbaiSeaLink />
      <GoldenTemplePavilion />
      <RajasthanFort />
      <HimalayanPassArch />
      <SouthernCapeLighthouse />

      {/* Instanced City Skyscrapers & Delhi Urban Grid */}
      <instancedMesh
        ref={buildingsRef}
        args={[undefined, undefined, worldProps.buildings.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          ref={buildingMatRef}
          map={windowTex.map}
          emissiveMap={windowTex.emissiveMap}
          emissive="#ffcf80"
          emissiveIntensity={0.45}
          roughness={0.58}
          metalness={0.18}
        />
      </instancedMesh>

      {/* Instanced Two-Story Pastel Indian Villas, Terracotta Roofs & Compound Walls */}
      <instancedMesh
        ref={villaWallRef}
        args={[undefined, undefined, worldProps.villaWalls.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.82} />
      </instancedMesh>
      <instancedMesh
        ref={villaRoofRef}
        args={[undefined, undefined, worldProps.villaRoofs.length]}
        castShadow
        receiveShadow
      >
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial roughness={0.78} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={villaFenceRef}
        args={[undefined, undefined, worldProps.villaFences.length]}
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>

      {/* Vibrant Red & Pink Bougainvillea Roadside Bushes */}
      <instancedMesh
        ref={bougainvilleaRef}
        args={[undefined, undefined, worldProps.bougainvillea.length]}
        castShadow
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.82} flatShading />
      </instancedMesh>

      {/* Parked Indian Hatchbacks & SUVs tucked along side lanes & driveways */}
      <instancedMesh
        ref={parkedBodyRef}
        args={[undefined, undefined, worldProps.parkedBodies.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.32} metalness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={parkedCabinRef}
        args={[undefined, undefined, worldProps.parkedCabins.length]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.14} metalness={0.85} />
      </instancedMesh>

      {/* Instanced Tree Trunks */}
      <instancedMesh
        ref={trunksRef}
        args={[undefined, undefined, worldProps.trunks.length]}
        castShadow
      >
        <cylinderGeometry args={[0.38, 0.58, 1, 6]} />
        <meshStandardMaterial color="#6b4f3a" roughness={0.95} />
      </instancedMesh>

      {/* Instanced Broadleaf / Neem / Acacia Canopies */}
      <instancedMesh
        ref={broadleafRef}
        args={[undefined, undefined, worldProps.broadleaf.length]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.88} flatShading />
      </instancedMesh>

      {/* Instanced Himalayan / Northeast Pine Conifers */}
      <instancedMesh
        ref={pineLowerRef}
        args={[undefined, undefined, worldProps.pineLower.length]}
        castShadow
      >
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={pineUpperRef}
        args={[undefined, undefined, worldProps.pineUpper.length]}
        castShadow
      >
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.88} flatShading />
      </instancedMesh>

      {/* Instanced Leaning Tropical Coconut Palms */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[undefined, undefined, worldProps.palmTrunks.length]}
        castShadow
      >
        <cylinderGeometry args={[0.28, 0.52, 1, 6]} />
        <meshStandardMaterial color="#7d6044" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={palmFrondRef}
        args={[undefined, undefined, worldProps.palmFronds.length]}
        castShadow
      >
        <coneGeometry args={[1.05, 1.0, 6]} />
        <meshStandardMaterial roughness={0.82} flatShading />
      </instancedMesh>

      {/* Instanced Streetlight Poles */}
      <instancedMesh ref={poleRef} args={[undefined, undefined, worldProps.poles.length]}>
        <cylinderGeometry args={[0.35, 0.55, 1, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
      </instancedMesh>
      {/* Glowing Amber Streetlight Globes */}
      <instancedMesh ref={bulbRef} args={[undefined, undefined, worldProps.bulbs.length]}>
        <sphereGeometry args={[0.5, 8, 8]} />
        <meshBasicMaterial ref={bulbMatRef} color="#ffd27d" />
      </instancedMesh>
      {/* Additive Warm Ground Light Pools (zero GPU point-light overhead!) */}
      <instancedMesh
        ref={poolRef}
        args={[poolGeo, undefined, worldProps.pools.length]}
      >
        <meshBasicMaterial
          ref={poolMatRef}
          map={lightPoolTex}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
}
