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

export interface DistrictChunk {
  id: string;
  gx: number;
  gz: number;
  centerX: number;
  centerZ: number;
  isShowcase: boolean;
  edgeIds: string[];
  // Coarse context massing only (real detailed blocks are deferred until user approves the 200 m showcase street!)
  placeholderBlocks: { x: number; z: number; sx: number; sy: number; sz: number; rotY: number; color: string }[];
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

export function buildDistrictChunks(): DistrictChunk[] {
  const chunks: DistrictChunk[] = [];
  const palette = getActiveCity().buildingKit.contextPalette;
  const gridHalf = Math.max(3, Math.ceil((getActiveCity().terrain.districtSize * 0.5) / CHUNK_SIZE));
  const scMidX = SHOWCASE_EDGE.samples[Math.floor(SHOWCASE_EDGE.samples.length * 0.5)].x;
  const scMidZ = SHOWCASE_EDGE.samples[Math.floor(SHOWCASE_EDGE.samples.length * 0.5)].z;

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

      const placeholderBlocks: DistrictChunk['placeholderBlocks'] = [];

      for (let i = 0; i < 6; i++) {
        const s1 = hash2(gx * 31 + i * 7, gz * 17 + i * 13);
        const s2 = hash2(gx * 19 + i * 11, gz * 43 + i * 5);
        const bx = minX + 16 + s1 * (CHUNK_SIZE - 32);
        const bz = minZ + 16 + s2 * (CHUNK_SIZE - 32);

        if (Math.hypot(bx - scMidX, bz - scMidZ) < 62) continue;
        // Keep coastal seafront strip clear when active city defines sea bounds
        if (getActiveCity().terrain.sea && bx < -230) continue;

        const sx = 12 + hash2(i, gx + gz) * 10;
        const sz = 11 + hash2(gz, i + gx) * 10;
        const r = 0.5 * Math.hypot(sx, sz);
        if (!isClearOfRoadGraph(bx, bz, r + KERB_WIDTH + FOOTPATH_WIDTH, 1.5)) continue;

        const sy = 8 + hash2(i * 5, gx * 9 + gz) * 14;
        placeholderBlocks.push({
          x: bx,
          z: bz,
          sx,
          sy,
          sz,
          rotY: (hash2(bx, bz) - 0.5) * 0.3,
          color: palette[(Math.abs(gx * 3 + gz * 5) + i) % palette.length],
        });
      }

      chunks.push({
        id: `c_${getActiveCity().id}_${gx}_${gz}`,
        gx,
        gz,
        centerX,
        centerZ,
        isShowcase,
        edgeIds,
        placeholderBlocks,
      });
    }
  }

  return chunks;
}

export function computeChunkLod(dist: number): LodLevel {
  if (dist < LOD0_DISTANCE) return 0;
  if (dist < LOD1_DISTANCE) return 1;
  return 2;
}
