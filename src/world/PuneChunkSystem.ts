import { getActiveCity } from './ActiveCity';
import { hash2 } from './Biomes';
import {
  FOOTPATH_WIDTH,
  KERB_WIDTH,
  ROAD_GRAPH,
  SHOWCASE_EDGE,
  SHOWCASE_EDGE_ID,
  isClearOfRoadGraph,
} from './RoadGraph';

export const CHUNK_SIZE = 125; // 8 x 8 chunks covering ~1 km x 1 km Pune district
export const CHUNK_GRID_HALF = 4; // [-500, +500]
export const CHUNK_LOAD_RADIUS = 560;
export const LOD0_DISTANCE = 145; // Full street kit, signs, wires, tanks, AC units, scooters
export const LOD1_DISTANCE = 310; // Simplified building shells & canopies

export type LodLevel = 0 | 1 | 2;

export interface ChunkBlock {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  color: string;
  trimColor: string;
}

export interface ChunkStreetProp {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  rotZ?: number;
  color: string;
}

export interface DistrictChunk {
  id: string;
  gx: number;
  gz: number;
  centerX: number;
  centerZ: number;
  isShowcase: boolean;
  edgeIds: string[];
  placeholderBlocks: ChunkBlock[];
  compoundWalls: ChunkStreetProp[];
  streetLights: ChunkStreetProp[];
  parkedCars: ChunkStreetProp[];
  outerTrunks: ChunkStreetProp[];
  outerCanopies: ChunkStreetProp[];
  outerBushes: ChunkStreetProp[];
  outerSidewalks: ChunkStreetProp[];
  grassTufts: ChunkStreetProp[];
  guardrails: ChunkStreetProp[];
  palmTrunks: ChunkStreetProp[];
  palmCrowns: ChunkStreetProp[];
}

function isInsideWaterBody(x: number, z: number, pad: number): boolean {
  const sea = getActiveCity().terrain.sea;
  if (!sea) return false;
  const dx = x - sea.x;
  const dz = z - sea.z;
  const cs = Math.cos(-sea.rotationY);
  const sn = Math.sin(-sea.rotationY);
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  return Math.abs(lx) < sea.width * 0.5 + pad && Math.abs(lz) < sea.length * 0.5 + pad;
}

// Keep Gulmarg Snow Pass + Expressway/Flyover/Hotel/IT Towers + Flowing River clear of random placeholder blocks
function isInsideRallyCorridor(x: number, z: number, isCoastal: boolean, pad: number): boolean {
  if (isCoastal) return false;
  const inGulmarg = x >= -312 - pad && x <= -218 + pad && z >= -430 - pad && z <= 22 + pad;
  const inExpy = x >= -202 - pad && x <= -106 + pad && z >= -398 - pad && z <= 268 + pad;
  const inRiver = x >= -440 - pad && x <= 88 + pad && z >= -246 - pad && z <= -164 + pad;
  return inGulmarg || inExpy || inRiver;
}

function edgeIntersectsChunk(edgeId: string, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const edge = ROAD_GRAPH.edgeMap.get(edgeId);
  if (!edge) return false;
  for (let i = 0; i < edge.samples.length; i++) {
    const s = edge.samples[i];
    if (s.x >= minX && s.x <= maxX && s.z >= minZ && s.z <= maxZ) return true;
  }
  return false;
}

const OUTER_FOLIAGE_PALETTE = [
  '#26632e', // deep neem
  '#357a34', // mango green
  '#428238', // sunlit olive
  '#2d6d3b', // banyan shade
  '#d45424', // gulmohar flame accent
  '#dc6c2a', // warm autumn amber
];

const OUTER_BUSH_PALETTE = ['#2d7536', '#3d863f', '#c92a67', '#b82553', '#3b7335'];
const PARKED_CAR_COLORS = ['#e2e8f0', '#cbd5e1', '#d97706', '#0284c7', '#64748b', '#991b1b', '#f8fafc', '#0f766e'];

export function buildDistrictChunks(): DistrictChunk[] {
  const chunks: DistrictChunk[] = [];
  const city = getActiveCity();
  const palette = city.buildingKit.contextPalette;
  const trimPalette = city.buildingKit.trimPalette;
  const isCoastal = Boolean(city.terrain.sea && city.terrain.sea.width > 300);
  const gridHalf = Math.max(3, Math.ceil((city.terrain.districtSize * 0.5) / CHUNK_SIZE));
  const scMidX = SHOWCASE_EDGE.samples[Math.floor(SHOWCASE_EDGE.samples.length * 0.5)].x;
  const scMidZ = SHOWCASE_EDGE.samples[Math.floor(SHOWCASE_EDGE.samples.length * 0.5)].z;

  // Prepare chunk map first so we can distribute edge-aligned sidewalks, lamps & parked cars cleanly
  const chunkMap = new Map<string, DistrictChunk>();
  for (let gz = -gridHalf; gz < gridHalf; gz++) {
    for (let gx = -gridHalf; gx < gridHalf; gx++) {
      const minX = gx * CHUNK_SIZE;
      const maxX = minX + CHUNK_SIZE;
      const minZ = gz * CHUNK_SIZE;
      const maxZ = minZ + CHUNK_SIZE;
      const centerX = minX + CHUNK_SIZE * 0.5;
      const centerZ = minZ + CHUNK_SIZE * 0.5;

      const edgeIds: string[] = [];
      for (const edge of ROAD_GRAPH.edges) {
        if (edgeIntersectsChunk(edge.id, minX, maxX, minZ, maxZ)) {
          edgeIds.push(edge.id);
        }
      }
      const isShowcase = edgeIds.includes(SHOWCASE_EDGE_ID);

      const placeholderBlocks: ChunkBlock[] = [];
      const compoundWalls: ChunkStreetProp[] = [];
      const outerTrunks: ChunkStreetProp[] = [];
      const outerCanopies: ChunkStreetProp[] = [];
      const outerBushes: ChunkStreetProp[] = [];
      const grassTufts: ChunkStreetProp[] = [];
      const palmTrunks: ChunkStreetProp[] = [];
      const palmCrowns: ChunkStreetProp[] = [];

      // Denser outer-district Indian apartment massing (up to 22 candidates per 125m chunk)
      for (let i = 0; i < 22; i++) {
        const s1 = hash2(gx * 31 + i * 7.3, gz * 17 + i * 13.1);
        const s2 = hash2(gx * 19 + i * 11.7, gz * 43 + i * 5.9);
        const bx = minX + 12 + s1 * (CHUNK_SIZE - 24);
        const bz = minZ + 12 + s2 * (CHUNK_SIZE - 24);

        // Keep showcase corridor clear so detailed 200m street kit never clips
        if (Math.hypot(bx - scMidX, bz - scMidZ) < 62) continue;
        // Keep active city water basin & Gulmarg snow pass clear of buildings
        if (isInsideWaterBody(bx, bz, 16) || isInsideRallyCorridor(bx, bz, isCoastal, 12)) continue;

        const sx = 11 + hash2(i * 3, gx + gz) * 11;
        const sz = 10 + hash2(gz * 2, i + gx) * 11;
        const r = 0.5 * Math.hypot(sx, sz);
        if (!isClearOfRoadGraph(bx, bz, r + KERB_WIDTH + FOOTPATH_WIDTH * 0.9, 1.5)) continue;

        // Prevent sibling block overlap inside the same chunk
        let overlaps = false;
        for (let k = 0; k < placeholderBlocks.length; k++) {
          const ob = placeholderBlocks[k];
          const minDist = 0.5 * (Math.hypot(sx, sz) + Math.hypot(ob.sx, ob.sz)) * 0.78 + 2.5;
          if (Math.hypot(bx - ob.x, bz - ob.z) < minDist) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        const sy = 9 + hash2(i * 5, gx * 9 + gz) * 14;
        const rotY = (hash2(bx, bz) - 0.5) * 0.25;
        const color = palette[(Math.abs(gx * 3 + gz * 5) + i) % palette.length];
        const trimColor = trimPalette[(Math.abs(gx + gz * 3) + i) % trimPalette.length];
        placeholderBlocks.push({ x: bx, z: bz, sx, sy, sz, rotY, color, trimColor });

        // Low compound wall strip hugging outer apartment plinth front
        const frontOff = sz * 0.5 + 2.2;
        const wx = bx + Math.sin(rotY) * frontOff;
        const wz = bz + Math.cos(rotY) * frontOff;
        if (isClearOfRoadGraph(wx, wz, sx * 0.42 + 0.6, 0.5)) {
          compoundWalls.push({ x: wx, z: wz, sx: sx + 2.8, sy: 1.55, sz: 0.42, rotY, color: trimColor });
        }

        // Companion organic courtyard tree & bougainvillea bush softening block corner
        const tx = bx + Math.cos(rotY) * (sx * 0.5 + 3.2);
        const tz = bz - Math.sin(rotY) * (sx * 0.5 + 3.2);
        if (isClearOfRoadGraph(tx, tz, 1.4, 0.6)) {
          const sc = 0.85 + hash2(bx + 1.1, bz - 2.3) * 0.45;
          const isAccent = hash2(gx * 7 + i, gz * 13 - i) > 0.78;
          const leafCol = isAccent
            ? OUTER_FOLIAGE_PALETTE[4 + (i % 2)]
            : OUTER_FOLIAGE_PALETTE[i % 4];
          outerTrunks.push({ x: tx, z: tz, sx: 0.42 * sc, sy: 5.2 * sc, sz: 0.42 * sc, rotY: s1 * 6, rotZ: (s2 - 0.5) * 0.14, color: '#5c4534' });
          outerCanopies.push({ x: tx, z: tz, sx: 3.9 * sc, sy: 2.35 * sc, sz: 3.9 * sc, rotY: s1 * 6.28, color: leafCol });
          outerCanopies.push({ x: tx + (s1 - 0.5) * 2.2, z: tz + (s2 - 0.5) * 2.2, sx: 2.6 * sc, sy: 1.75 * sc, sz: 2.6 * sc, rotY: s2 * 6.28, color: OUTER_FOLIAGE_PALETTE[(i + 1) % 4] });
        }
        if (i % 2 === 0) {
          const bushX = bx - Math.cos(rotY) * (sx * 0.5 + 2.0);
          const bushZ = bz + Math.sin(rotY) * (sx * 0.5 + 2.0);
          if (isClearOfRoadGraph(bushX, bushZ, 1.1, 0.4)) {
            outerBushes.push({ x: bushX, z: bushZ, sx: 1.45, sy: 1.15, sz: 1.45, rotY: s2 * 6.28, color: OUTER_BUSH_PALETTE[i % OUTER_BUSH_PALETTE.length] });
          }
        }
      }

      // Scatter a few park/corner shade trees & shrubs on bare plots away from roads
      for (let t = 0; t < 10; t++) {
        const s1 = hash2(gx * 53 + t * 17, gz * 29 + t * 7);
        const s2 = hash2(gx * 37 + t * 11, gz * 61 + t * 19);
        const tx = minX + 10 + s1 * (CHUNK_SIZE - 20);
        const tz = minZ + 10 + s2 * (CHUNK_SIZE - 20);
        if (Math.hypot(tx - scMidX, tz - scMidZ) < 58) continue;
        if (isInsideWaterBody(tx, tz, 8) || isInsideRallyCorridor(tx, tz, isCoastal, 6)) continue;
        if (!isClearOfRoadGraph(tx, tz, 1.6 + KERB_WIDTH, 0.6)) continue;
        let insideBldg = false;
        for (const ob of placeholderBlocks) {
          if (Math.hypot(tx - ob.x, tz - ob.z) < 0.5 * Math.hypot(ob.sx, ob.sz) + 2.4) {
            insideBldg = true;
            break;
          }
        }
        if (insideBldg) continue;
        const sc = 0.8 + s1 * 0.5;
        const colIdx = hash2(tx, tz) > 0.82 ? 4 + (t % 2) : t % 4;
        outerTrunks.push({ x: tx, z: tz, sx: 0.4 * sc, sy: 4.8 * sc, sz: 0.4 * sc, rotY: s2 * 6, rotZ: (s1 - 0.5) * 0.16, color: '#5b4333' });
        outerCanopies.push({ x: tx, z: tz, sx: 3.6 * sc, sy: 2.2 * sc, sz: 3.6 * sc, rotY: s1 * 6.28, color: OUTER_FOLIAGE_PALETTE[colIdx] });
        if (t % 2 === 0) {
          outerBushes.push({ x: tx + 2.1, z: tz - 1.4, sx: 1.35, sy: 1.05, sz: 1.35, rotY: s1 * 5, color: OUTER_BUSH_PALETTE[t % OUTER_BUSH_PALETTE.length] });
        }
      }

      // Dense instanced coconut palms along coastal promontories & garden fringes
      const palmTarget = isCoastal ? 7 : 3;
      for (let p = 0; p < palmTarget; p++) {
        const s1 = hash2(gx * 71 + p * 23, gz * 41 + p * 11);
        const s2 = hash2(gx * 29 + p * 31, gz * 67 + p * 13);
        const px = minX + 10 + s1 * (CHUNK_SIZE - 20);
        const pz = minZ + 10 + s2 * (CHUNK_SIZE - 20);
        if (Math.hypot(px - scMidX, pz - scMidZ) < 42) continue;
        if (isInsideWaterBody(px, pz, 5) || isInsideRallyCorridor(px, pz, isCoastal, 6)) continue;
        if (!isClearOfRoadGraph(px, pz, 1.5 + KERB_WIDTH, 0.5)) continue;
        const sc = 0.88 + s1 * 0.48;
        palmTrunks.push({ x: px, z: pz, sx: 0.24 * sc, sy: 8.4 * sc, sz: 0.24 * sc, rotY: s2 * 6.28, rotZ: (s1 - 0.5) * 0.22, color: '#6b533e' });
        palmCrowns.push({ x: px + Math.sin((s1 - 0.5) * 0.22) * 3.8 * sc, z: pz, sx: 3.1 * sc, sy: 1.55 * sc, sz: 3.1 * sc, rotY: s1 * 6.28, color: p % 2 === 0 ? '#2f7a38' : '#3d8b41' });
      }

      // Instanced wild grass tufts along unpaved verges (strictly off tarmac!)
      for (let g = 0; g < 18; g++) {
        const s1 = hash2(gx * 97 + g * 19, gz * 59 + g * 29);
        const s2 = hash2(gx * 47 + g * 37, gz * 83 + g * 17);
        const tx = minX + 4 + s1 * (CHUNK_SIZE - 8);
        const tz = minZ + 4 + s2 * (CHUNK_SIZE - 8);
        if (isInsideWaterBody(tx, tz, 4) || isInsideRallyCorridor(tx, tz, isCoastal, 4)) continue;
        if (!isClearOfRoadGraph(tx, tz, 0.6 + KERB_WIDTH, 0.3)) continue;
        grassTufts.push({ x: tx, z: tz, sx: 0.72 + s1 * 0.55, sy: 0.55 + s2 * 0.45, sz: 0.72 + s1 * 0.55, rotY: s1 * 6.28, color: g % 3 === 0 ? '#556e35' : g % 3 === 1 ? '#446b31' : '#74753d' });
      }

      const chunk: DistrictChunk = {
        id: `c_${city.id}_${gx}_${gz}`,
        gx,
        gz,
        centerX,
        centerZ,
        isShowcase,
        edgeIds,
        placeholderBlocks,
        compoundWalls,
        streetLights: [],
        parkedCars: [],
        outerTrunks,
        outerCanopies,
        outerBushes,
        outerSidewalks: [],
        grassTufts,
        guardrails: [],
        palmTrunks,
        palmCrowns,
      };
      chunks.push(chunk);
      chunkMap.set(`${gx},${gz}`, chunk);
    }
  }

  // Place edge-aligned outer-district sidewalks, streetlights & parked cars strictly clear of junctions/tarmac!
  for (const edge of ROAD_GRAPH.edges) {
    if (edge.id === SHOWCASE_EDGE_ID || edge.samples.length < 2) continue;
    const stepLamp = 28;
    const stepWalk = 12;
    let nextLamp = 14;
    let nextWalk = 6;
    let nextCar = 20;
    let carIdx = 0;

    for (let i = 0; i < edge.samples.length - 1; i++) {
      const a = edge.samples[i];
      const b = edge.samples[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 0.05) continue;
      const d0 = a.distAlong;
      const d1 = b.distAlong;

      // Sidewalk paver aprons flanking outer arterial/collector/street edges
      while (nextWalk <= d1) {
        const t = Math.max(0, Math.min(1, (nextWalk - d0) / Math.max(0.001, d1 - d0)));
        const sx = a.x + (b.x - a.x) * t;
        const sz = a.z + (b.z - a.z) * t;
        const tx = a.tx + (b.tx - a.tx) * t;
        const tz = a.tz + (b.tz - a.tz) * t;
        const tl = Math.hypot(tx, tz) || 1;
        const utx = tx / tl, utz = tz / tl;
        const rx = -utz, rz = utx;
        const rotY = Math.atan2(-utx, -utz);
        const gx = Math.floor(sx / CHUNK_SIZE);
        const gz = Math.floor(sz / CHUNK_SIZE);
        const ch = chunkMap.get(`${gx},${gz}`);
        if (ch) {
          for (const side of [-1, 1] as const) {
            const off = edge.halfWidth + KERB_WIDTH + 1.35;
            const px = sx + rx * side * off;
            const pz = sz + rz * side * off;
            if (isInsideWaterBody(px, pz, 1)) continue;
            if (isClearOfRoadGraph(px, pz, 0.9, 0.1)) {
              ch.outerSidewalks.push({ x: px, z: pz, sx: 2.5, sy: 0.22, sz: 12.2, rotY, color: '#a8a298' });
            }
            // Instanced metallic guardrails along outer arterial road verges!
            if (edge.kind === 'arterial' && i % 2 === 0 && side === 1) {
              const gxPos = sx + rx * side * (edge.halfWidth + KERB_WIDTH + 0.25);
              const gzPos = sz + rz * side * (edge.halfWidth + KERB_WIDTH + 0.25);
              if (isClearOfRoadGraph(gxPos, gzPos, 0.2, 0.04)) {
                ch.guardrails.push({ x: gxPos, z: gzPos, sx: 0.16, sy: 0.72, sz: 6.4, rotY, color: '#94a3b8' });
              }
            }
          }
        }
        nextWalk += stepWalk;
      }

      // Kerb-offset streetlights along outer roads
      while (nextLamp <= d1 && nextLamp < edge.totalLen - 8) {
        const t = Math.max(0, Math.min(1, (nextLamp - d0) / Math.max(0.001, d1 - d0)));
        const sx = a.x + (b.x - a.x) * t;
        const sz = a.z + (b.z - a.z) * t;
        const rx = -a.tz, rz = a.tx;
        const side = Math.floor(nextLamp / stepLamp) % 2 === 0 ? 1 : -1;
        const off = edge.halfWidth + KERB_WIDTH + 0.42;
        const lx = sx + rx * side * off;
        const lz = sz + rz * side * off;
        const gx = Math.floor(lx / CHUNK_SIZE);
        const gz = Math.floor(lz / CHUNK_SIZE);
        const ch = chunkMap.get(`${gx},${gz}`);
        if (ch && !isInsideWaterBody(lx, lz, 2) && isClearOfRoadGraph(lx, lz, 0.28, 0.08)) {
          ch.streetLights.push({
            x: lx,
            z: lz,
            sx: 1,
            sy: 1,
            sz: 1,
            rotY: Math.atan2(-side * rx, -side * rz),
            color: '#4b5563',
          });
        }
        nextLamp += stepLamp;
      }

      // Parked hatchbacks/sedans tucked neatly parallel to side-street kerbs
      while (nextCar <= d1 && nextCar < edge.totalLen - 12) {
        const t = Math.max(0, Math.min(1, (nextCar - d0) / Math.max(0.001, d1 - d0)));
        const sx = a.x + (b.x - a.x) * t;
        const sz = a.z + (b.z - a.z) * t;
        const rx = -a.tz, rz = a.tx;
        const side = carIdx % 2 === 0 ? -1 : 1;
        const off = edge.halfWidth + KERB_WIDTH + 1.65;
        const cx = sx + rx * side * off;
        const cz = sz + rz * side * off;
        const gx = Math.floor(cx / CHUNK_SIZE);
        const gz = Math.floor(cz / CHUNK_SIZE);
        const ch = chunkMap.get(`${gx},${gz}`);
        const roll = hash2(cx * 0.7, cz * 0.9);
        if (ch && roll > 0.35 && !isInsideWaterBody(cx, cz, 2) && isClearOfRoadGraph(cx, cz, 1.05, 0.12)) {
          let blocked = false;
          for (let k = 0; k < ch.placeholderBlocks.length; k++) {
            const ob = ch.placeholderBlocks[k];
            if (Math.hypot(cx - ob.x, cz - ob.z) < 0.5 * Math.hypot(ob.sx, ob.sz) + 1.4) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            ch.parkedCars.push({
              x: cx,
              z: cz,
              sx: 1.72,
              sy: 1.32,
              sz: 3.8,
              rotY: Math.atan2(-a.tx, -a.tz),
              color: PARKED_CAR_COLORS[Math.floor(roll * PARKED_CAR_COLORS.length) % PARKED_CAR_COLORS.length],
            });
          }
        }
        carIdx++;
        nextCar += 34 + Math.floor(roll * 16);
      }
    }
  }

  return chunks;
}

export function computeChunkLod(dist: number): LodLevel {
  if (dist < LOD0_DISTANCE) return 0;
  if (dist < LOD1_DISTANCE) return 1;
  return 2;
}
