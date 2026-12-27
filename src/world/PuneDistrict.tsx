import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveCity } from './ActiveCity';
import {
  CHUNK_LOAD_RADIUS,
  buildDistrictChunks,
  computeChunkLod,
} from './PuneChunkSystem';
import type { DistrictChunk, LodLevel } from './PuneChunkSystem';
import { getShowcaseStreetLayout } from './PuneShowcaseLayout';
import type { InstancedBox } from './PuneShowcaseLayout';
import {
  createAwningStripeTexture,
  createBusStopBoardTexture,
  createChaiSignTexture,
  createShopSignTexture,
  createShutterTexture,
  createSocietyPlateTexture,
  createSpeedBreakerSignTexture,
  createSpeedBreakerStripeTexture,
  createStreetNameSignTexture,
  createWeatheredPlasterTexture,
} from './PuneSignTextures';
import { SPEED_BREAKERS, getTerrainHeight } from './RoadGraph';
import { perfState, skyState, vehicleState } from '../state/worldState';

function usePopulateInstanced(
  ref: React.RefObject<THREE.InstancedMesh | null>,
  items: InstancedBox[],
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
      dummy.rotation.set(it.rotX ?? 0, it.rotY, it.rotZ ?? 0);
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

// Reusable Speed Breaker Hump mesh (rounded diagonal yellow-and-black stripes spanning carriageway)
function SpeedBreakers({ stripeTex }: { stripeTex: THREE.CanvasTexture }) {
  const humpGeo = useMemo(() => {
    // Smooth cosine bump profile geometry (unit width 1, height 1, length 2)
    const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI);
    geo.rotateZ(Math.PI / 2);
    geo.rotateX(-Math.PI / 2);
    geo.scale(1, 1, 1);
    return geo;
  }, []);

  useEffect(() => () => humpGeo.dispose(), [humpGeo]);

  return (
    <group name="pune-speed-breakers">
      {SPEED_BREAKERS.map((sb) => (
        <mesh
          key={sb.id}
          geometry={humpGeo}
          position={[sb.x, sb.y + 0.01, sb.z]}
          rotation={[0, Math.atan2(-sb.tx, -sb.tz), 0]}
          scale={[sb.halfWidth * 2, sb.height, sb.halfLen]}
          receiveShadow
        >
          <meshStandardMaterial map={stripeTex} roughness={0.78} metalness={0.04} />
        </mesh>
      ))}
    </group>
  );
}

// Chunk-loaded coarse context silhouettes across the rest of the 1 km² district (until full buildout)
function DistantContextChunk({ chunk, lod }: { chunk: DistrictChunk; lod: LodLevel }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo<InstancedBox[]>(
    () =>
      chunk.placeholderBlocks.map((b) => {
        const y = getTerrainHeight(b.x, b.z);
        return {
          x: b.x,
          y: y + b.sy * 0.5 - 0.3,
          z: b.z,
          sx: b.sx,
          sy: b.sy,
          sz: b.sz,
          rotY: b.rotY,
          color: b.color,
        };
      }),
    [chunk.placeholderBlocks]
  );

  usePopulateInstanced(ref, items);

  if (items.length === 0) return null;

  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, items.length]}
      castShadow={lod < 2}
      receiveShadow={lod < 2}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.9} metalness={0.02} />
    </instancedMesh>
  );
}

export function PuneDistrict() {
  const city = getActiveCity();
  const chunks = useMemo(() => buildDistrictChunks(), [city.id]);
  const layout = useMemo(() => getShowcaseStreetLayout(), [city.id]);

  // Track active chunk visibility & LOD level (throttled ~5 Hz so zero React per-frame overhead)
  const [chunkLods, setChunkLods] = useState<Record<string, LodLevel>>(() => {
    const init: Record<string, LodLevel> = {};
    for (const c of chunks) {
      const d = Math.hypot(c.centerX - vehicleState.x, c.centerZ - vehicleState.z);
      if (d < CHUNK_LOAD_RADIUS) init[c.id] = computeChunkLod(d);
    }
    return init;
  });
  const timerRef = useRef(0);

  // Compute showcase street closest LOD across the chunks containing osm_143
  const showcaseLod: LodLevel = useMemo(() => {
    let best: LodLevel = 2;
    for (const c of chunks) {
      if (c.isShowcase && chunkLods[c.id] !== undefined) {
        best = Math.min(best, chunkLods[c.id]) as LodLevel;
      }
    }
    return best;
  }, [chunks, chunkLods]);

  useFrame((_, delta) => {
    timerRef.current += delta;
    if (timerRef.current < 0.2) return;
    timerRef.current = 0;

    let l0 = 0, l1 = 0, l2 = 0, loaded = 0;
    const next: Record<string, LodLevel> = {};
    let changed = false;

    for (const c of chunks) {
      const d = Math.hypot(c.centerX - vehicleState.x, c.centerZ - vehicleState.z);
      if (d <= CHUNK_LOAD_RADIUS) {
        const lod = computeChunkLod(d);
        next[c.id] = lod;
        loaded++;
        if (lod === 0) l0++;
        else if (lod === 1) l1++;
        else l2++;
        if (chunkLods[c.id] !== lod) changed = true;
      } else if (chunkLods[c.id] !== undefined) {
        changed = true;
      }
    }
    perfState.chunksLoaded = loaded;
    perfState.lod0 = l0;
    perfState.lod1 = l1;
    perfState.lod2 = l2;
    if (changed) setChunkLods(next);
  });

  // Procedural original textures keyed to the active CityPack (no real brands!) + guaranteed dispose
  const textures = useMemo(() => {
    const shopSigns = city.buildingKit.shops.map((s) => createShopSignTexture(s));
    const awnings = city.buildingKit.shops.map((s) => createAwningStripeTexture(s.awningA, s.awningB));
    const societyPlates = city.buildingKit.societies.map((s) => createSocietyPlateTexture(s.mr, s.en));
    const chaiSigns = layout.chaiStalls.map((c) => createChaiSignTexture(c.titleMr, c.titleEn));
    const busBoards = layout.busStops.map((bs) => createBusStopBoardTexture(bs.headerLocal, bs.routeEn, bs.roofColor));
    const streetSign = createStreetNameSignTexture(city.roads.streetSignLocal, city.roads.streetSignEn);
    const sbSign = createSpeedBreakerSignTexture();
    const sbStripe = createSpeedBreakerStripeTexture();
    const shutter = createShutterTexture();
    const plaster = createWeatheredPlasterTexture();
    return { shopSigns, awnings, societyPlates, chaiSigns, busBoards, streetSign, sbSign, sbStripe, shutter, plaster };
  }, [city.id, layout.chaiStalls, layout.busStops]);

  // Merged sagging catenary wire geometry (1 single draw call for all street overhead wires!)
  const wireGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(layout.wireSegments, 3));
    return geo;
  }, [layout.wireSegments]);

  // Instanced mesh refs for the reusable Pune kit
  const acRef = useRef<THREE.InstancedMesh>(null);
  const tankRef = useRef<THREE.InstancedMesh>(null);
  const chajjaRef = useRef<THREE.InstancedMesh>(null);
  const windowRef = useRef<THREE.InstancedMesh>(null);
  const balconyRef = useRef<THREE.InstancedMesh>(null);
  const solarRef = useRef<THREE.InstancedMesh>(null);
  const stoolRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const scooterRef = useRef<THREE.InstancedMesh>(null);
  const scooterSeatRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const bougRef = useRef<THREE.InstancedMesh>(null);
  const potRef = useRef<THREE.InstancedMesh>(null);
  const chaiBulbMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const shopInteriorMatRef = useRef<THREE.MeshBasicMaterial>(null);

  usePopulateInstanced(acRef, layout.acUnits, false);
  usePopulateInstanced(tankRef, layout.waterTanks, false);
  usePopulateInstanced(chajjaRef, layout.chajjas);
  usePopulateInstanced(windowRef, layout.windows, false);
  usePopulateInstanced(balconyRef, layout.balconyRails, false);
  usePopulateInstanced(solarRef, layout.solarPanels, false);
  usePopulateInstanced(stoolRef, layout.stools);
  usePopulateInstanced(bollardRef, layout.bollards, false);
  usePopulateInstanced(scooterRef, layout.scooters);
  usePopulateInstanced(scooterSeatRef, layout.scooterSeats, false);
  usePopulateInstanced(trunkRef, layout.treeTrunks, false);
  usePopulateInstanced(canopyRef, layout.treeCanopies);
  usePopulateInstanced(bougRef, layout.bougainvillea);
  usePopulateInstanced(potRef, layout.flowerPots, false);

  // Subtle dusk/night warm glow for chai stall string bulbs & open shop interiors
  useFrame(() => {
    const dusk = Math.max(0, Math.min(1, (0.24 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
    if (chaiBulbMatRef.current) {
      const b = 0.58 + dusk * 0.42;
      chaiBulbMatRef.current.color.setRGB(1.0 * b, 0.85 * b, 0.45 * b);
    }
    if (shopInteriorMatRef.current) {
      const g = 0.14 + dusk * 0.72;
      shopInteriorMatRef.current.color.setRGB(g * 1.0, g * 0.84, g * 0.55);
    }
  });

  useEffect(() => {
    return () => {
      wireGeo.dispose();
      textures.shopSigns.forEach((t) => t.dispose());
      textures.awnings.forEach((t) => t.dispose());
      textures.societyPlates.forEach((t) => t.dispose());
      textures.chaiSigns.forEach((t) => t.dispose());
      textures.busBoards.forEach((t) => t.dispose());
      textures.streetSign.dispose();
      textures.sbSign.dispose();
      textures.sbStripe.dispose();
      textures.shutter.dispose();
      textures.plaster.dispose();
    };
  }, [wireGeo, textures]);

  return (
    <group name="pune-district">
      {/* --- 1. CHUNK-LOADED DISTANT CONTEXT SILHOUETTES (rest of 1 km² district) --- */}
      {chunks.map((c) => {
        const lod = chunkLods[c.id];
        if (lod === undefined) return null;
        return <DistantContextChunk key={c.id} chunk={c} lod={lod} />;
      })}

      {/* --- 2. DENSE 200 m SHOWCASE STREET (Gopal Krushna Gokhale Path · osm_143) --- */}
      <group name="pune-showcase-street">
        {/* Apartments over Ground-Floor Shops (always render massing; drop fine kit at LOD1/2!) */}
        {layout.buildings.map((b) => (
          <group key={b.id} position={[b.x, b.y, b.z]} rotation={[0, b.rotY, 0]}>
            {/* Main plastered apartment shell */}
            <mesh position={[0, b.height * 0.5, 0]} castShadow={showcaseLod < 2} receiveShadow>
              <boxGeometry args={[b.width, b.height, b.depth]} />
              <meshStandardMaterial
                color={b.wallColor}
                map={showcaseLod === 0 ? textures.plaster : undefined}
                roughness={0.88}
              />
            </mesh>
            {/* Rooftop parapet band */}
            <mesh position={[0, b.height + 0.45, 0]} castShadow={showcaseLod === 0}>
              <boxGeometry args={[b.width + 0.25, 0.9, b.depth + 0.25]} />
              <meshStandardMaterial color={b.trimColor} roughness={0.88} />
            </mesh>
            {/* Stair-tower bulkhead OR stepped Art Deco crown depending on CityPack roofStyle */}
            {showcaseLod <= 1 && city.buildingKit.roofStyle === 'stepped_deco' ? (
              <group position={[0, b.height, b.depth * 0.14]}>
                <mesh position={[0, 1.0, 0]} castShadow>
                  <boxGeometry args={[b.width * 0.62, 1.4, b.depth * 0.52]} />
                  <meshStandardMaterial color={b.trimColor} roughness={0.82} />
                </mesh>
                <mesh position={[0, 2.0, 0]} castShadow>
                  <boxGeometry args={[b.width * 0.34, 0.9, b.depth * 0.34]} />
                  <meshStandardMaterial color={b.wallColor} roughness={0.85} />
                </mesh>
              </group>
            ) : showcaseLod <= 1 ? (
              <mesh position={[0, b.height + 1.65, -b.depth * 0.16]} castShadow>
                <boxGeometry args={[Math.min(4.2, b.width * 0.34), 2.5, 3.6]} />
                <meshStandardMaterial color={b.wallColor} roughness={0.9} />
              </mesh>
            ) : null}

            {/* Ground-floor commercial shopfront band (LOD0/1 awning & sign, full shutter/interior at LOD0) */}
            {showcaseLod <= 1 && (
              <>
                {/* Striped projecting shop awning */}
                <mesh
                  position={[0, 3.25, b.depth * 0.5 + 0.9]}
                  rotation={[0.28, 0, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[b.width - 0.3, 0.12, 1.95]} />
                  <meshStandardMaterial map={textures.awnings[b.shopIdx]} roughness={0.78} />
                </mesh>
                {/* Original bilingual Marathi + English shop signboard */}
                <mesh position={[0, 3.92, b.depth * 0.5 + 0.22]}>
                  <boxGeometry args={[Math.min(b.width - 0.5, 7.6), 1.45, 0.16]} />
                  <meshStandardMaterial map={textures.shopSigns[b.shopIdx]} roughness={0.48} />
                </mesh>
              </>
            )}

            {showcaseLod === 0 && (
              <>
                {/* Concrete shop plinth step */}
                <mesh position={[0, 0.16, b.depth * 0.5 + 0.45]} receiveShadow>
                  <boxGeometry args={[b.width - 0.4, 0.32, 0.9]} />
                  <meshStandardMaterial color="#a8a29e" roughness={0.92} />
                </mesh>
                {/* Recessed warm shop interior bay */}
                <mesh position={[0, 1.6, b.depth * 0.5 + 0.04]}>
                  <planeGeometry args={[b.width - 1.4, 2.85]} />
                  <meshBasicMaterial ref={shopInteriorMatRef} color="#423321" />
                </mesh>
                {/* Rolling steel shutter (varies closed / half-down / open) */}
                {b.shutterOpen < 0.85 && (
                  <mesh position={[0, 3.05 - (1 - b.shutterOpen) * 1.4, b.depth * 0.5 + 0.09]}>
                    <boxGeometry args={[b.width - 1.35, (1 - b.shutterOpen) * 2.8 + 0.25, 0.06]} />
                    <meshStandardMaterial map={textures.shutter} roughness={0.55} metalness={0.52} />
                  </mesh>
                )}
              </>
            )}
          </group>
        ))}

        {/* Residential Society Compound Walls, Gates, Nameplates & Recessed Towers */}
        {layout.compounds.map((cp) => (
          <group key={cp.id} position={[cp.x, cp.y, cp.z]} rotation={[0, cp.rotY, 0]}>
            {/* Recessed 4-story society apartment building */}
            <mesh position={[0, cp.towerHeight * 0.5, -cp.depth * 0.58]} castShadow={showcaseLod < 2} receiveShadow>
              <boxGeometry args={[cp.width - 2.4, cp.towerHeight, 10.5]} />
              <meshStandardMaterial color={cp.towerColor} map={showcaseLod === 0 ? textures.plaster : undefined} roughness={0.86} />
            </mesh>
            {/* Left & Right plastered compound wall segments flanking open entrance gate */}
            {[-1, 1].map((s) => (
              <group key={s} position={[s * (cp.width * 0.28 + 1.1), 0, 0]}>
                <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
                  <boxGeometry args={[cp.width * 0.34, 1.8, 0.44]} />
                  <meshStandardMaterial color={cp.wallColor} roughness={0.9} />
                </mesh>
                <mesh position={[0, 1.86, 0]}>
                  <boxGeometry args={[cp.width * 0.34 + 0.16, 0.14, 0.58]} />
                  <meshStandardMaterial color="#8c8379" roughness={0.88} />
                </mesh>
                {/* Metal iron grille railing top */}
                {showcaseLod === 0 && (
                  <mesh position={[0, 2.28, 0]}>
                    <boxGeometry args={[cp.width * 0.32, 0.68, 0.08]} />
                    <meshStandardMaterial color="#1f2937" metalness={0.65} roughness={0.45} />
                  </mesh>
                )}
              </group>
            ))}
            {/* Concrete Gate Piers */}
            {[-2.5, 2.5].map((gx) => (
              <mesh key={gx} position={[gx, 1.35, 0]} castShadow>
                <boxGeometry args={[0.72, 2.7, 0.72]} />
                <meshStandardMaterial color="#d6cfc2" roughness={0.86} />
              </mesh>
            ))}
            {/* Bilingual society nameplate mounted on pier */}
            {showcaseLod <= 1 && (
              <mesh position={[cp.width * 0.22, 1.35, 0.26]}>
                <planeGeometry args={[2.8, 0.72]} />
                <meshStandardMaterial map={textures.societyPlates[cp.societyIdx]} roughness={0.5} />
              </mesh>
            )}
          </group>
        ))}

        {/* Chai Stalls / Tapri Kattas */}
        {showcaseLod <= 1 &&
          layout.chaiStalls.map((cs, i) => (
            <group key={cs.id} position={[cs.x, cs.y, cs.z]} rotation={[0, cs.rotY, 0]}>
              <mesh position={[0, 0.1, 0]} receiveShadow>
                <boxGeometry args={[4.4, 0.2, 2.8]} />
                <meshStandardMaterial color="#8b7d6b" roughness={0.95} />
              </mesh>
              {[[-1.95, -1.15], [1.95, -1.15], [-1.95, 1.15], [1.95, 1.15]].map(([px, pz], idx) => (
                <mesh key={idx} position={[px, 1.45, pz]} castShadow>
                  <cylinderGeometry args={[0.055, 0.065, 2.9, 6]} />
                  <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.4} />
                </mesh>
              ))}
              <mesh position={[0, 2.92, 0.1]} rotation={[0.16, 0, 0]} castShadow>
                <boxGeometry args={[4.8, 0.12, 3.25]} />
                <meshStandardMaterial color={cs.awningColor} roughness={0.72} />
              </mesh>
              <mesh position={[0, 2.66, 1.56]}>
                <boxGeometry args={[3.4, 0.96, 0.12]} />
                <meshStandardMaterial map={textures.chaiSigns[i]} roughness={0.5} />
              </mesh>
              {/* Counter table + silver kettle */}
              <mesh position={[0, 0.62, -0.3]} castShadow>
                <boxGeometry args={[2.8, 0.96, 0.85]} />
                <meshStandardMaterial color="#78350f" roughness={0.85} />
              </mesh>
              {showcaseLod === 0 && (
                <>
                  <mesh position={[-0.6, 1.24, -0.3]}>
                    <cylinderGeometry args={[0.18, 0.22, 0.34, 8]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
                  </mesh>
                  {[-1.4, -0.45, 0.45, 1.4].map((bx) => (
                    <mesh key={bx} position={[bx, 2.48, 1.05]}>
                      <sphereGeometry args={[0.09, 6, 6]} />
                      <meshBasicMaterial ref={bx === 0.45 ? chaiBulbMatRef : undefined} color="#ffd97d" />
                    </mesh>
                  ))}
                </>
              )}
            </group>
          ))}

        {/* Municipal Bus Stop Shelters */}
        {showcaseLod <= 1 &&
          layout.busStops.map((bs, bsi) => (
            <group key={bs.id} position={[bs.x, bs.y, bs.z]} rotation={[0, bs.rotY, 0]}>
              <mesh position={[0, 0.08, 0]} receiveShadow>
                <boxGeometry args={[5.4, 0.16, 2.2]} />
                <meshStandardMaterial color="#78716c" roughness={0.92} />
              </mesh>
              {[-2.35, 2.35].map((px) => (
                <mesh key={px} position={[px, 1.42, -0.82]} castShadow>
                  <boxGeometry args={[0.16, 2.8, 0.16]} />
                  <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.4} />
                </mesh>
              ))}
              {/* Rear glass/metal wind screen */}
              <mesh position={[0, 1.45, -0.84]}>
                <boxGeometry args={[4.6, 2.1, 0.08]} />
                <meshStandardMaterial color="#38bdf8" roughness={0.25} metalness={0.2} transparent opacity={0.48} />
              </mesh>
              {/* Cantilevered municipal shelter roof tinted from CityPack */}
              <mesh position={[0, 2.86, 0.05]} rotation={[0.08, 0, 0]} castShadow>
                <boxGeometry args={[5.8, 0.16, 2.45]} />
                <meshStandardMaterial color={bs.roofColor} roughness={0.48} metalness={0.25} />
              </mesh>
              {/* Route signboard */}
              <mesh position={[0, 3.32, 0.85]}>
                <boxGeometry args={[4.2, 0.92, 0.14]} />
                <meshStandardMaterial map={textures.busBoards[bsi]} roughness={0.45} />
              </mesh>
              {/* Concrete waiting bench */}
              <mesh position={[0, 0.56, -0.25]} castShadow>
                <boxGeometry args={[3.4, 0.14, 0.58]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
              </mesh>
              {[-1.3, 1.3].map((bx) => (
                <mesh key={bx} position={[bx, 0.28, -0.25]}>
                  <boxGeometry args={[0.24, 0.44, 0.5]} />
                  <meshStandardMaterial color="#64748b" roughness={0.85} />
                </mesh>
              ))}
            </group>
          ))}

        {/* Utility Electric Poles & Transformers + Sagging Overhead Catenary Wires */}
        {showcaseLod === 0 && (
          <>
            {layout.poles.map((pl) => (
              <group key={pl.id} position={[pl.x, pl.y, pl.z]} rotation={[0, pl.rotY, 0]}>
                <mesh position={[0, 3.8, 0]} castShadow>
                  <cylinderGeometry args={[0.1, 0.14, 7.6, 7]} />
                  <meshStandardMaterial color="#737373" roughness={0.88} />
                </mesh>
                <mesh position={[0, 7.35, 0]}>
                  <boxGeometry args={[1.45, 0.1, 0.1]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.45} />
                </mesh>
                {[-0.6, 0, 0.6].map((ix) => (
                  <mesh key={ix} position={[ix, 7.46, 0]}>
                    <cylinderGeometry args={[0.055, 0.06, 0.16, 6]} />
                    <meshStandardMaterial color="#e5e7eb" roughness={0.35} />
                  </mesh>
                ))}
                {pl.hasTransformer && (
                  <mesh position={[0.25, 4.4, 0.28]} castShadow>
                    <boxGeometry args={[0.92, 1.15, 0.72]} />
                    <meshStandardMaterial color="#4b5563" metalness={0.5} roughness={0.55} />
                  </mesh>
                )}
              </group>
            ))}
            {city.props.hasOverheadWires && (
              <lineSegments geometry={wireGeo}>
                <lineBasicMaterial color="#18181b" />
              </lineSegments>
            )}
          </>
        )}

        {/* Street Name Signboards & Speed Breaker Warning Signs */}
        {showcaseLod <= 1 && (
          <>
            {layout.streetSigns.map((ss, idx) => (
              <group key={`sn-${idx}`} position={[ss.x, ss.y, ss.z]} rotation={[0, ss.rotY, 0]}>
                <mesh position={[0, 1.8, 0]} castShadow>
                  <cylinderGeometry args={[0.055, 0.065, 3.6, 6]} />
                  <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.4} />
                </mesh>
                <mesh position={[0, 3.25, 0.08]}>
                  <boxGeometry args={[2.9, 0.76, 0.08]} />
                  <meshStandardMaterial map={textures.streetSign} roughness={0.48} />
                </mesh>
              </group>
            ))}
            {layout.sbSigns.map((sb, idx) => (
              <group key={`sbs-${idx}`} position={[sb.x, sb.y, sb.z]} rotation={[0, sb.rotY, 0]}>
                <mesh position={[0, 1.25, 0]}>
                  <cylinderGeometry args={[0.04, 0.045, 2.5, 6]} />
                  <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.45} />
                </mesh>
                <mesh position={[0, 2.38, 0.04]}>
                  <boxGeometry args={[0.72, 0.72, 0.06]} />
                  <meshStandardMaterial map={textures.sbSign} roughness={0.45} />
                </mesh>
              </group>
            ))}
          </>
        )}

        {/* Speed Breaker Humps */}
        <SpeedBreakers stripeTex={textures.sbStripe} />

        {/* --- 3. INSTANCED REUSABLE STREET KIT SUB-ELEMENTS --- */}
        <instancedMesh ref={trunkRef} args={[undefined, undefined, layout.treeTrunks.length]} castShadow={showcaseLod < 2}>
          <cylinderGeometry args={[0.38, 0.56, 1, 6]} />
          <meshStandardMaterial color="#5b4333" roughness={0.95} />
        </instancedMesh>
        <instancedMesh ref={canopyRef} args={[undefined, undefined, layout.treeCanopies.length]} castShadow={showcaseLod < 2} receiveShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial roughness={0.86} flatShading />
        </instancedMesh>
        <instancedMesh ref={bougRef} args={[undefined, undefined, layout.bougainvillea.length]} castShadow={showcaseLod === 0}>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial roughness={0.84} flatShading />
        </instancedMesh>

        {/* Fine architectural & street details visible at LOD0 */}
        <group visible={showcaseLod === 0}>
          <instancedMesh ref={windowRef} args={[undefined, undefined, layout.windows.length]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#1f3142" roughness={0.22} metalness={0.78} />
          </instancedMesh>
          <instancedMesh ref={chajjaRef} args={[undefined, undefined, layout.chajjas.length]} castShadow>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.86} />
          </instancedMesh>
          <instancedMesh ref={balconyRef} args={[undefined, undefined, layout.balconyRails.length]} castShadow>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.45} />
          </instancedMesh>
          <instancedMesh ref={acRef} args={[undefined, undefined, layout.acUnits.length]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.62} />
          </instancedMesh>
          <instancedMesh ref={tankRef} args={[undefined, undefined, layout.waterTanks.length]} castShadow>
            <cylinderGeometry args={[1, 1, 1, 10]} />
            <meshStandardMaterial color="#181b20" roughness={0.55} />
          </instancedMesh>
          <instancedMesh ref={solarRef} args={[undefined, undefined, layout.solarPanels.length]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.25} metalness={0.65} />
          </instancedMesh>
          <instancedMesh ref={stoolRef} args={[undefined, undefined, layout.stools.length]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.55} />
          </instancedMesh>
          <instancedMesh ref={bollardRef} args={[undefined, undefined, layout.bollards.length]}>
            <cylinderGeometry args={[1, 1, 1, 8]} />
            <meshStandardMaterial color="#facc15" roughness={0.55} />
          </instancedMesh>
          <instancedMesh ref={scooterRef} args={[undefined, undefined, layout.scooters.length]} castShadow>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.35} metalness={0.4} />
          </instancedMesh>
          <instancedMesh ref={scooterSeatRef} args={[undefined, undefined, layout.scooterSeats.length]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#111827" roughness={0.85} />
          </instancedMesh>
          <instancedMesh ref={potRef} args={[undefined, undefined, layout.flowerPots.length]}>
            <cylinderGeometry args={[0.9, 0.65, 1, 7]} />
            <meshStandardMaterial color="#c25934" roughness={0.88} />
          </instancedMesh>
        </group>
      </group>
    </group>
  );
}
