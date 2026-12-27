import {
  distanceToDeltaRiver,
  getBiomeWeights,
  hash2,
  signedDistToIndia,
} from './Biomes';
import {
  BRIDGE_CENTER,
  INDIA_GATE_CENTER,
  KERB_WIDTH,
  ROAD_GRAPH,
  getTerrainHeight,
  isClearOfRoadGraph,
} from './RoadGraph';
import type { RoadEdge } from './RoadGraph';
import { TOLL_PLAZA_ARC } from './TrafficSystem';

export interface PropPlacement {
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

export interface GantryPlacement {
  idx: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  span: number;
  legLX: number;
  legLZ: number;
  legRX: number;
  legRZ: number;
}

export interface DhabaPlacement {
  idx: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  awning: string;
  jitter: number;
}

export interface SimplePlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface RegisteredCircle {
  x: number;
  z: number;
  r: number;
  tag: string;
}

// Single fixed distance from the OUTER edge of the road kerb to every streetlamp pole center!
export const LAMP_KERB_OFFSET = 0.38;
export const LAMP_RADIUS = 0.14;

export interface GantryDef {
  targetX: number;
  targetZ: number;
  lineTop: string;
  lineBot: string;
}

export const HIGHWAY_GANTRIES: GantryDef[] = [
  { targetX: -96, targetZ: -292, lineTop: '← DELHI 45 KM', lineBot: 'CHANDIGARH ↑  ·  NH-44' },
  { targetX: -206, targetZ: -64, lineTop: 'MUMBAI →', lineBot: 'MARINE DRIVE  ·  22 KM' },
  { targetX: -268, targetZ: -212, lineTop: 'JAIPUR · THAR →', lineBot: 'RAJASTHAN HIGHWAY' },
  { targetX: -148, targetZ: 210, lineTop: 'GOA · KOCHI ↓', lineBot: 'KANYAKUMARI  ·  NH-66' },
  { targetX: 222, targetZ: 6, lineTop: 'KOLKATA →', lineBot: 'HOWRAH DELTA BRIDGE' },
  { targetX: 62, targetZ: -380, lineTop: 'SHIMLA · LEH ↑', lineBot: 'HIMALAYAN PASS' },
  { targetX: -48, targetZ: 432, lineTop: 'KANYAKUMARI', lineBot: 'SOUTHERN CAPE  ·  NH-44' },
];

// Spatial hash registry ensuring zero prop-vs-prop, prop-vs-building, and building-vs-building overlap
class PlacementRegistry {
  private readonly cellSize = 16;
  private readonly grid = new Map<string, RegisteredCircle[]>();
  readonly items: RegisteredCircle[] = [];

  canPlace(x: number, z: number, r: number, pad = 0): boolean {
    const queryR = r + pad;
    const minCx = Math.floor((x - queryR) / this.cellSize);
    const maxCx = Math.floor((x + queryR) / this.cellSize);
    const minCz = Math.floor((z - queryR) / this.cellSize);
    const maxCz = Math.floor((z + queryR) / this.cellSize);
    const seen = new Set<RegisteredCircle>();

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.grid.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const other = bucket[i];
          if (seen.has(other)) continue;
          seen.add(other);
          const minDist = queryR + other.r;
          const dx = x - other.x;
          const dz = z - other.z;
          if (dx * dx + dz * dz < minDist * minDist) return false;
        }
      }
    }
    return true;
  }

  register(x: number, z: number, r: number, tag: string): RegisteredCircle {
    const entry: RegisteredCircle = { x, z, r, tag };
    this.items.push(entry);
    const minCx = Math.floor((x - r) / this.cellSize);
    const maxCx = Math.floor((x + r) / this.cellSize);
    const minCz = Math.floor((z - r) / this.cellSize);
    const maxCz = Math.floor((z + r) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push(entry);
      }
    }
    return entry;
  }

  tryPlace(x: number, z: number, r: number, tag: string, pad = 0): boolean {
    if (!this.canPlace(x, z, r, pad)) return false;
    this.register(x, z, r, tag);
    return true;
  }
}

// Keep Kartavya Path ceremonial reflecting pools clear (world x in ±[9.7, 13.9], z in [-196, -104])
function isClearOfReflectingPools(x: number, z: number, r: number): boolean {
  const ax = Math.abs(x);
  if (z + r < -196.5 || z - r > -103.5) return true;
  if (ax + r < 9.5 || ax - r > 14.1) return true;
  return false;
}

export interface WorldPropLayout {
  buildings: PropPlacement[];
  villaWalls: PropPlacement[];
  villaRoofs: PropPlacement[];
  villaFences: PropPlacement[];
  bougainvillea: PropPlacement[];
  parkedBodies: PropPlacement[];
  parkedCabins: PropPlacement[];
  trunks: PropPlacement[];
  broadleaf: PropPlacement[];
  pineLower: PropPlacement[];
  pineUpper: PropPlacement[];
  palmTrunks: PropPlacement[];
  palmFronds: PropPlacement[];
  poles: PropPlacement[];
  bulbs: PropPlacement[];
  pools: PropPlacement[];
  gantries: GantryPlacement[];
  kmStones: SimplePlacement[];
  dhabas: DhabaPlacement[];
  reflectors: SimplePlacement[];
  registered: RegisteredCircle[];
  lampOffsets: number[];
}

function getDeltaBridgeAnchor() {
  const edge = ROAD_GRAPH.edgeMap.get('hwy_east_delta') ?? ROAD_GRAPH.edges[0];
  let best = edge.samples[0];
  let bestD = Infinity;
  for (const s of edge.samples) {
    const d = Math.hypot(s.x - BRIDGE_CENTER.x, s.z - BRIDGE_CENTER.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

let cachedLayout: WorldPropLayout | null = null;

export function getWorldPropLayout(): WorldPropLayout {
  if (cachedLayout) return cachedLayout;

  const reg = new PlacementRegistry();

  const buildings: PropPlacement[] = [];
  const villaWalls: PropPlacement[] = [];
  const villaRoofs: PropPlacement[] = [];
  const villaFences: PropPlacement[] = [];
  const bougainvillea: PropPlacement[] = [];
  const parkedBodies: PropPlacement[] = [];
  const parkedCabins: PropPlacement[] = [];
  const trunks: PropPlacement[] = [];
  const broadleaf: PropPlacement[] = [];
  const pineLower: PropPlacement[] = [];
  const pineUpper: PropPlacement[] = [];
  const palmTrunks: PropPlacement[] = [];
  const palmFronds: PropPlacement[] = [];
  const poles: PropPlacement[] = [];
  const bulbs: PropPlacement[] = [];
  const pools: PropPlacement[] = [];
  const lampOffsets: number[] = [];

  const isFree = (x: number, z: number, r: number, roadPad = 0, propPad = 0) => {
    if (!isClearOfReflectingPools(x, z, r)) return false;
    if (!isClearOfRoadGraph(x, z, r, roadPad)) return false;
    return reg.canPlace(x, z, r, propPad);
  };

  const tryPlaceWorldProp = (
    x: number,
    z: number,
    r: number,
    tag: string,
    roadPad = 0,
    propPad = 0
  ): boolean => {
    if (!isFree(x, z, r, roadPad, propPad)) return false;
    reg.register(x, z, r, tag);
    return true;
  };

  // --- 0. RESERVE MAJOR LANDMARK FOOTPRINTS FIRST ---
  reg.register(INDIA_GATE_CENTER.x, INDIA_GATE_CENTER.z, 23.6, 'landmark:india_gate');
  reg.register(-80, -346, 23.2, 'landmark:golden_temple');
  reg.register(-256, -202, 22.0, 'landmark:rajasthan_fort');
  reg.register(-18, 492, 9.8, 'landmark:lighthouse');

  // Delta bridge steel tower leg bases
  const db = getDeltaBridgeAnchor();
  const dbRx = -db.tz;
  const dbRz = db.tx;
  for (const pz of [-24, 24]) {
    for (const lx of [-7.4, 7.4]) {
      reg.register(
        db.x + db.tx * pz + dbRx * lx,
        db.z + db.tz * pz + dbRz * lx,
        1.65,
        'landmark:delta_pylon'
      );
    }
  }

  // Bandra-Worli Sea Link A-frame pylon legs at deck elevation
  const seaLinkEdge = ROAD_GRAPH.edgeMap.get('mumbai_sealink');
  if (seaLinkEdge && seaLinkEdge.samples.length >= 10) {
    const n = seaLinkEdge.samples.length;
    const hw = seaLinkEdge.halfWidth + 0.7;
    const legOut = hw * 0.86 + 17 * Math.sin(0.1);
    for (const idx of [Math.floor(n * 0.34), Math.floor(n * 0.66)]) {
      const s = seaLinkEdge.samples[idx];
      const rx = -s.tz;
      const rz = s.tx;
      for (const side of [-1, 1]) {
        reg.register(
          s.x + rx * side * legOut,
          s.z + rz * side * legOut,
          1.45,
          'landmark:sealink_pylon'
        );
      }
    }
  }

  // Himalayan pass stone arch pillars
  const himEdge = ROAD_GRAPH.edgeMap.get('hwy_himalaya_pass');
  if (himEdge) {
    let best = himEdge.samples[0];
    for (const s of himEdge.samples) {
      if (s.z < best.z) best = s;
    }
    const rx = -best.tz;
    const rz = best.tx;
    for (const lx of [-8.2, 8.2]) {
      reg.register(best.x + rx * lx, best.z + rz * lx, 1.85, 'landmark:himalaya_arch');
    }
  }

  // Toll Plaza side booths
  const tollRx = -TOLL_PLAZA_ARC.tz;
  const tollRz = TOLL_PLAZA_ARC.tx;
  reg.register(TOLL_PLAZA_ARC.x - tollRx * 8.4, TOLL_PLAZA_ARC.z - tollRz * 8.4, 2.5, 'toll_booth');
  reg.register(TOLL_PLAZA_ARC.x + tollRx * 8.4, TOLL_PLAZA_ARC.z + tollRz * 8.4, 2.5, 'toll_booth');

  // --- 1. HIGHWAY GANTRIES (leg bases verified outside kerb, nodes, and props) ---
  const mainEdgeIds = new Set([
    'hwy_rajasthan_mumbai',
    'marine_drive',
    'hwy_konkan_south',
    'hwy_east_delta',
    'hwy_himalaya_pass',
    'hwy_punjab_delhi',
  ]);
  const mainEdges: RoadEdge[] = ROAD_GRAPH.edges.filter((e) => mainEdgeIds.has(e.id));
  const mainSamples = mainEdges.flatMap((e) => e.samples);

  const gantries: GantryPlacement[] = [];
  for (let idx = 0; idx < HIGHWAY_GANTRIES.length; idx++) {
    const g = HIGHWAY_GANTRIES[idx];
    const candidates = mainSamples
      .filter((s) => !s.isBridge)
      .map((s) => ({ s, d: Math.hypot(s.x - g.targetX, s.z - g.targetZ) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12);

    for (const { s } of candidates) {
      const span = s.halfWidth * 2 + KERB_WIDTH * 2 + 2.5;
      const legOff = span * 0.5;
      const rx = -s.tz;
      const rz = s.tx;
      const legLX = s.x - rx * legOff;
      const legLZ = s.z - rz * legOff;
      const legRX = s.x + rx * legOff;
      const legRZ = s.z + rz * legOff;
      const legR = 0.4;
      if (isFree(legLX, legLZ, legR, 0.25) && isFree(legRX, legRZ, legR, 0.25)) {
        reg.register(legLX, legLZ, legR, 'gantry_leg');
        reg.register(legRX, legRZ, legR, 'gantry_leg');
        gantries.push({
          idx,
          x: s.x,
          y: s.y,
          z: s.z,
          rotY: Math.atan2(-s.tx, -s.tz),
          span,
          legLX,
          legLZ,
          legRX,
          legRZ,
        });
        break;
      }
    }
  }

  // --- 2. ROADSIDE DHABAS (footprint radius = 4.3m, clear of road graph & landmarks) ---
  const dhabaTargets = [
    { x: -115, z: -292, side: 1, awning: '#0284c7' },
    { x: -135, z: -365, side: -1, awning: '#ea580c' },
    { x: -66, z: -222, side: 1, awning: '#dc2626' },
    { x: -245, z: -215, side: 1, awning: '#d97706' },
    { x: -282, z: -135, side: -1, awning: '#0f766e' },
    { x: -158, z: 192, side: 1, awning: '#2563eb' },
    { x: -86, z: 365, side: 1, awning: '#15803d' },
    { x: 185, z: 45, side: -1, awning: '#c026d3' },
    { x: 312, z: -168, side: 1, awning: '#ea580c' },
  ];
  const dhabas: DhabaPlacement[] = [];
  for (let idx = 0; idx < dhabaTargets.length; idx++) {
    const dt = dhabaTargets[idx];
    const candidates = mainSamples
      .filter((s) => !s.isBridge && s.kind !== 'marine' && s.kind !== 'sealink')
      .map((s) => ({ s, d: Math.hypot(s.x - dt.x, s.z - dt.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 14);
    const dhabaR = 4.3;
    for (const { s } of candidates) {
      const rx = -s.tz;
      const rz = s.tx;
      const px = s.x + rx * dt.side * (s.halfWidth + KERB_WIDTH + dhabaR + 1.4);
      const pz = s.z + rz * dt.side * (s.halfWidth + KERB_WIDTH + dhabaR + 1.4);
      if (signedDistToIndia(px, pz) < 6) continue;
      if (tryPlaceWorldProp(px, pz, dhabaR, 'dhaba', 0.4, 0.4)) {
        const y = getTerrainHeight(px, pz);
        dhabas.push({
          idx,
          x: px,
          y: Math.max(2.0, y),
          z: pz,
          rotY: Math.atan2(s.x - px, s.z - pz),
          awning: dt.awning,
          jitter: hash2(idx, 19),
        });
        break;
      }
    }
  }

  // --- 3. STREETLIGHTS AT FIXED OFFSET FROM OUTER KERB EDGE ---
  const addStreetLight = (
    lx: number,
    ly: number,
    lz: number,
    offsetFromKerb: number,
    poolScale = 8.5,
    skipLandCheck = false
  ): boolean => {
    if (!skipLandCheck && signedDistToIndia(lx, lz) < 1.5) return false;
    if (!tryPlaceWorldProp(lx, lz, LAMP_RADIUS, 'lamp', LAMP_KERB_OFFSET - LAMP_RADIUS - 0.02, 0.12)) return false;
    poles.push({ x: lx, y: ly + 3.4, z: lz, sx: 0.22, sy: 6.8, sz: 0.22, rotY: 0, color: '#334155' });
    bulbs.push({ x: lx, y: ly + 6.95, z: lz, sx: 0.62, sy: 0.62, sz: 0.62, rotY: 0, color: '#ffd27d' });
    pools.push({ x: lx, y: ly + 0.3, z: lz, sx: poolScale, sy: 1, sz: poolScale, rotY: 0, color: '#ffcb74' });
    lampOffsets.push(offsetFromKerb);
    return true;
  };

  for (const edge of ROAD_GRAPH.edges) {
    const distFromCenter = edge.halfWidth + KERB_WIDTH + LAMP_KERB_OFFSET;
    if (edge.id === 'marine_drive') {
      for (let i = 0; i < edge.samples.length; i += 2) {
        const s = edge.samples[i];
        const rx = -s.tz;
        const rz = s.tx;
        addStreetLight(s.x + rx * distFromCenter, s.y + 0.14, s.z + rz * distFromCenter, LAMP_KERB_OFFSET, 10.5, true);
        addStreetLight(s.x - rx * distFromCenter, s.y + 0.08, s.z - rz * distFromCenter, LAMP_KERB_OFFSET, 8.5, true);
      }
    } else if (edge.id === 'mumbai_sealink') {
      for (let i = 2; i < edge.samples.length - 2; i += 5) {
        const s = edge.samples[i];
        const rx = -s.tz;
        const rz = s.tx;
        addStreetLight(s.x - rx * distFromCenter, s.y + 0.16, s.z - rz * distFromCenter, LAMP_KERB_OFFSET, 9.5, true);
        addStreetLight(s.x + rx * distFromCenter, s.y + 0.16, s.z + rz * distFromCenter, LAMP_KERB_OFFSET, 9.5, true);
      }
    } else if (edge.id === 'delhi_blvd_n' || edge.id === 'delhi_blvd_s') {
      for (let i = 1; i < edge.samples.length - 1; i += 5) {
        const s = edge.samples[i];
        const rx = -s.tz;
        const rz = s.tx;
        addStreetLight(s.x - rx * distFromCenter, s.y, s.z - rz * distFromCenter, LAMP_KERB_OFFSET, 10.5);
        addStreetLight(s.x + rx * distFromCenter, s.y, s.z + rz * distFromCenter, LAMP_KERB_OFFSET, 10.5);
      }
    } else if (edge.kind === 'roundabout') {
      for (let i = 2; i < edge.samples.length - 2; i += 5) {
        const s = edge.samples[i];
        const rx = -s.tz;
        const rz = s.tx;
        const outDot = (s.x - INDIA_GATE_CENTER.x) * rx + (s.z - INDIA_GATE_CENTER.z) * rz;
        const side = outDot >= 0 ? 1 : -1;
        addStreetLight(
          s.x + rx * side * distFromCenter,
          s.y,
          s.z + rz * side * distFromCenter,
          LAMP_KERB_OFFSET,
          9.5
        );
      }
    } else if (edge.id === 'hwy_east_delta' || edge.id === 'hwy_konkan_south') {
      for (let i = 0; i < edge.samples.length; i++) {
        const s = edge.samples[i];
        const rx = -s.tz;
        const rz = s.tx;
        if (s.isBridge && i % 3 === 0) {
          addStreetLight(s.x - rx * distFromCenter, s.y + 0.16, s.z - rz * distFromCenter, LAMP_KERB_OFFSET, 9.0, true);
          addStreetLight(s.x + rx * distFromCenter, s.y + 0.16, s.z + rz * distFromCenter, LAMP_KERB_OFFSET, 9.0, true);
        } else if (!s.isBridge && i % 8 === 0 && s.z > 280) {
          addStreetLight(s.x + rx * distFromCenter, s.y, s.z + rz * distFromCenter, LAMP_KERB_OFFSET, 8.5);
        }
      }
    }
  }

  // --- 4. KILOMETER STONES (along main highway edges outside kerb, clear of junctions & props) ---
  const kmStones: SimplePlacement[] = [];
  for (const edge of mainEdges) {
    if (edge.id === 'marine_drive') continue;
    for (let i = 4; i < edge.samples.length - 4; i += 14) {
      const s = edge.samples[i];
      if (s.isBridge || s.kind === 'marine' || s.kind === 'sealink') continue;
      const rx = -s.tz;
      const rz = s.tx;
      const px = s.x - rx * (s.halfWidth + KERB_WIDTH + 1.1);
      const pz = s.z - rz * (s.halfWidth + KERB_WIDTH + 1.1);
      if (signedDistToIndia(px, pz) < 3) continue;
      if (tryPlaceWorldProp(px, pz, 0.55, 'km_stone', 0.1, 0.25)) {
        const y = getTerrainHeight(px, pz);
        kmStones.push({
          x: px,
          y: Math.max(s.y - 0.1, y),
          z: pz,
          rotY: Math.atan2(-s.tx, -s.tz),
        });
      }
    }
  }

  // --- 5. CAT'S-EYE ROAD REFLECTORS (intentional pavement surface studs) ---
  const reflectors: SimplePlacement[] = [];
  for (const edge of ROAD_GRAPH.edges) {
    if (
      edge.id !== 'hwy_himalaya_pass' &&
      edge.id !== 'marine_drive' &&
      edge.id !== 'mumbai_sealink' &&
      edge.id !== 'hwy_east_delta'
    ) {
      continue;
    }
    for (let i = 0; i < edge.samples.length; i += 2) {
      const s = edge.samples[i];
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

  // --- 6. CITY BUILDINGS (Delhi NCR, Mumbai Skyline, Towns, Tall White Towers) ---
  const delhiPalette = ['#d8b89a', '#e3cbb1', '#c78c68', '#cbd5e1', '#e8dfd1'];
  const delhiBlocks = [
    ...[-88, -60, -34, 34, 60, 88].flatMap((bx) =>
      [-202, -144, -92].map((bz) => ({ x: bx, z: bz }))
    ),
    ...[-106, -78, 78, 106].map((bx) => ({ x: bx, z: -268 })),
  ];
  for (let i = 0; i < delhiBlocks.length; i++) {
    const b = delhiBlocks[i];
    const seed = hash2(i * 17, i * 31);
    const sx = 12 + seed * 8;
    const sz = 11 + hash2(i * 5, i * 9) * 7;
    const sy = 9 + seed * 18;
    const r = 0.5 * Math.hypot(sx, sz);
    if (!tryPlaceWorldProp(b.x, b.z, r, 'building', 1.2, 1.0)) continue;
    const y = getTerrainHeight(b.x, b.z);
    buildings.push({
      x: b.x,
      y: y + sy * 0.5 - 0.8,
      z: b.z,
      sx,
      sy,
      sz,
      rotY: 0,
      color: delhiPalette[i % delhiPalette.length],
    });
  }

  // Tall white apartment towers in suburbs (placed before dense skyline filler)
  const towerCoords: [number, number, number][] = [
    [-118, -148, 34], [-132, -162, 42], [116, -152, 36], [128, -172, 46],
    [-146, -24, 52], [-152, 22, 48], [-142, 46, 38],
  ];
  for (const [tx, tz, th] of towerCoords) {
    if (signedDistToIndia(tx, tz) < 10) continue;
    const r = 0.5 * Math.hypot(10.5, 10.5);
    if (!tryPlaceWorldProp(tx, tz, r, 'tower', 1.5, 1.0)) continue;
    const ty = getTerrainHeight(tx, tz);
    buildings.push({ x: tx, y: ty + th * 0.5 - 1, z: tz, sx: 10.5, sy: th, sz: 10.5, rotY: 0, color: '#f8fafc' });
  }

  // Mumbai coastal skyline behind Marine Drive
  const mumbaiPalette = ['#cbd5e1', '#e2e8f0', '#94a3b8', '#e5ccb0', '#b8cbd9', '#d6c1b4'];
  let mCount = 0;
  for (let gz = -48; gz <= 64; gz += 14) {
    for (let gx = -194; gx <= -142; gx += 15) {
      const seed = hash2(gx + 500, gz + 500);
      const jx = gx + (seed - 0.5) * 4;
      const jz = gz + (hash2(gx + 99, gz + 77) - 0.5) * 4;
      if (signedDistToIndia(jx, jz) < 12) continue;
      const inlandFactor = Math.max(0.2, Math.min(1, (jx + 198) / 48));
      const sy = 16 + seed * 34 + inlandFactor * 16;
      const sx = 7.5 + seed * 4.5;
      const sz = 7.5 + hash2(gz, gx) * 4.5;
      const r = 0.5 * Math.hypot(sx, sz);
      if (!tryPlaceWorldProp(jx, jz, r, 'building', 1.2, 0.8)) continue;
      const y = getTerrainHeight(jx, jz);
      buildings.push({
        x: jx,
        y: y + sy * 0.5 - 1.2,
        z: jz,
        sx,
        sy,
        sz,
        rotY: (seed - 0.5) * 0.25,
        color: mumbaiPalette[mCount++ % mumbaiPalette.length],
      });
    }
  }

  // Kolkata / Chennai / Punjab town clusters
  const townClusters = [
    { cx: 205, cz: -52, count: 10, maxH: 18 },
    { cx: 48, cz: 278, count: 8, maxH: 16 },
    { cx: -110, cz: -268, count: 6, maxH: 11 },
  ];
  for (const tc of townClusters) {
    for (let i = 0; i < tc.count; i++) {
      const a = (i / tc.count) * Math.PI * 2 + hash2(tc.cx, i);
      const dist = 14 + hash2(i, tc.cz) * 24;
      const bx = tc.cx + Math.cos(a) * dist;
      const bz = tc.cz + Math.sin(a) * dist;
      if (signedDistToIndia(bx, bz) < 10 || distanceToDeltaRiver(bx, bz) < 26) continue;
      const sx = 6.5 + hash2(i, 3) * 4;
      const sz = 6.5 + hash2(i, 7) * 4;
      const sy = 6 + hash2(i * 11, tc.cx) * tc.maxH;
      const r = 0.5 * Math.hypot(sx, sz);
      if (!tryPlaceWorldProp(bx, bz, r, 'building', 1.2, 0.8)) continue;
      const y = getTerrainHeight(bx, bz);
      buildings.push({
        x: bx,
        y: y + sy * 0.5 - 0.6,
        z: bz,
        sx,
        sy,
        sz,
        rotY: a * 0.3,
        color: delhiPalette[(i + 2) % delhiPalette.length],
      });
    }
  }

  // --- 7. SUBURBAN INDIAN VILLAS & PARKED CARS ---
  const villaWallColors = ['#f0e2c8', '#e6a882', '#8cc0be', '#f7f4ec', '#e9c2b2', '#f3e5b8'];
  const villaRoofColors = ['#b85738', '#9e452a', '#c96d4a', '#a84f32'];
  const bougColors = ['#db2777', '#e11d48', '#ec4899', '#be185d', '#f43f5e'];
  const parkedColors = ['#f8fafc', '#cbd5e1', '#ef4444', '#2563eb', '#0d9488', '#f59e0b'];

  for (let i = 0; i < mainSamples.length; i += 6) {
    const s = mainSamples[i];
    if (s.z < -348 || s.isBridge || s.kind === 'marine' || s.kind === 'sealink') continue;
    if (s.x < -245 && s.z < -110 && s.z > -250) continue;

    const rx = -s.tz;
    const rz = s.tx;
    const roadAngle = Math.atan2(-s.tx, -s.tz);

    for (const side of [-1, 1]) {
      const seed = hash2(i * 13 + side * 7, 101);
      const isSuburbZone =
        (s.z > 80 && s.z < 425 && s.x < -40) ||
        (s.z > -325 && s.z < -250) ||
        (s.x > 165 && s.z > -40 && s.z < 120);
      if (isSuburbZone && seed > 0.42 && villaWalls.length < 150) {
        const w = 7.2 + seed * 2.8;
        const d = 6.2 + hash2(i, 41) * 2.4;
        const h = 4.6 + (seed > 0.72 ? 2.4 : 0);
        const fenceW = w + 3.4;
        const fenceD = d + 3.2;
        const villaR = 0.5 * Math.hypot(fenceW, fenceD);
        const vx = s.x + rx * side * (s.halfWidth + KERB_WIDTH + villaR + 3.0 + seed * 2.0);
        const vz = s.z + rz * side * (s.halfWidth + KERB_WIDTH + villaR + 3.0 + seed * 2.0);
        if (signedDistToIndia(vx, vz) > 10 && tryPlaceWorldProp(vx, vz, villaR, 'villa', 1.2, 0.8)) {
          const vy = getTerrainHeight(vx, vz);
          villaWalls.push({
            x: vx,
            y: vy + h * 0.5 - 0.5,
            z: vz,
            sx: w,
            sy: h,
            sz: d,
            rotY: roadAngle,
            color: villaWallColors[(i + (side > 0 ? 1 : 0)) % villaWallColors.length],
          });
          villaRoofs.push({
            x: vx,
            y: vy + h + 0.7,
            z: vz,
            sx: w * 0.78,
            sy: 2.2,
            sz: d * 0.78,
            rotY: roadAngle + Math.PI / 4,
            color: villaRoofColors[i % villaRoofColors.length],
          });
          villaFences.push({
            x: vx,
            y: vy + 0.65,
            z: vz,
            sx: fenceW,
            sy: 1.5,
            sz: fenceD,
            rotY: roadAngle,
            color: '#e6ded0',
          });

          // Parked hatchback/SUV tucked safely beside the villa compound driveway along the road apron!
          if (seed > 0.72 && parkedBodies.length < 30) {
            const carR = 0.5 * Math.hypot(1.8, 3.9);
            const driveOff = villaR + carR + 1.2;
            const cx = vx + s.tx * driveOff;
            const cz = vz + s.tz * driveOff;
            if (signedDistToIndia(cx, cz) > 6 && tryPlaceWorldProp(cx, cz, carR, 'parked_car', 0.4, 0.4)) {
              const cy = getTerrainHeight(cx, cz);
              parkedBodies.push({ x: cx, y: cy + 0.6, z: cz, sx: 1.8, sy: 0.7, sz: 3.9, rotY: roadAngle, color: parkedColors[(i + 2) % parkedColors.length] });
              parkedCabins.push({ x: cx, y: cy + 1.16, z: cz, sx: 1.52, sy: 0.55, sz: 2.1, rotY: roadAngle, color: '#1e293b' });
            }
          }
        }
      }
    }
  }

  // --- 8. DELHI KARTAVYA PATH BOULEVARD TREES & PALMS (outside road, pool & cross-streets!) ---
  for (let bz = -202; bz <= -76; bz += 14) {
    for (const side of [-1, 1]) {
      const y = INDIA_GATE_CENTER.y;
      const sc = 1.05 + hash2(side + 40, bz) * 0.25;
      const tx = side * 17.6;
      const treeR = 2.4 * sc;
      if (tryPlaceWorldProp(tx, bz, treeR, 'tree', 0.4, 0.2)) {
        trunks.push({ x: tx, y: y + 2.0 * sc, z: bz, sx: 0.45 * sc, sy: 4.0 * sc, sz: 0.45 * sc, rotY: 0, color: '#6b4f3a' });
        broadleaf.push({ x: tx, y: y + 5.1 * sc, z: bz, sx: 3.3 * sc, sy: 2.9 * sc, sz: 3.3 * sc, rotY: bz, color: bz % 28 === 0 ? '#2f6e34' : '#3d823b' });
      }
      const psc = 1.05 + hash2(bz + side * 10, 88) * 0.25;
      const px = side * 15.8;
      const pz = bz - 6;
      const palmR = 1.2 * psc;
      if (tryPlaceWorldProp(px, pz, palmR, 'palm', 0.4, 0.3)) {
        const lean = side * 0.14;
        palmTrunks.push({ x: px, y: y + 4.8 * psc, z: pz, sx: 0.28 * psc, sy: 9.8 * psc, sz: 0.28 * psc, rotY: 0, rotZ: lean, color: '#86664c' });
        palmFronds.push({
          x: px - Math.sin(lean) * 4.5 * psc,
          y: y + 9.4 * psc,
          z: pz,
          sx: 3.4 * psc,
          sy: 1.5 * psc,
          sz: 3.4 * psc,
          rotY: bz * 0.5,
          color: '#2e8b44',
        });
      }
    }
  }

  // --- 9. ROADSIDE COCONUT PALMS & BOUGAINVILLEA (checked against road graph, lamps, dhabas & villas!) ---
  for (let i = 0; i < mainSamples.length; i += 6) {
    const s = mainSamples[i];
    if (s.z < -348 || s.isBridge || s.kind === 'sealink') continue;
    if (s.x < -245 && s.z < -110 && s.z > -250) continue;

    const rx = -s.tz;
    const rz = s.tx;
    const roadAngle = Math.atan2(-s.tx, -s.tz);

    for (const side of [-1, 1]) {
      const seed = hash2(i * 13 + side * 7, 101);
      if (s.kind === 'marine' && side < 0) continue;

      if (seed > 0.25) {
        const psc = 0.92 + seed * 0.42;
        const palmR = 1.2 * psc;
        const px = s.x + rx * side * (s.halfWidth + KERB_WIDTH + palmR + 1.15);
        const pz = s.z + rz * side * (s.halfWidth + KERB_WIDTH + palmR + 1.15);
        if (signedDistToIndia(px, pz) > 5 && tryPlaceWorldProp(px, pz, palmR, 'palm', 0.3, 0.35)) {
          const py = getTerrainHeight(px, pz);
          const lean = side * (0.08 + hash2(i, side + 5) * 0.1);
          palmTrunks.push({ x: px, y: py + 4.5 * psc, z: pz, sx: 0.28 * psc, sy: 9.2 * psc, sz: 0.28 * psc, rotY: roadAngle, rotZ: lean, color: '#846449' });
          palmFronds.push({
            x: px - Math.sin(lean) * 4.3 * psc,
            y: py + 8.9 * psc,
            z: pz,
            sx: 3.35 * psc,
            sy: 1.48 * psc,
            sz: 3.35 * psc,
            rotY: seed * Math.PI * 2,
            color: seed > 0.6 ? '#2e8b44' : '#3ea152',
          });
        }
      }

      if (seed > 0.18 && bougainvillea.length < 320) {
        const bsc = 0.85 + hash2(i * 3, side + 9) * 0.75;
        const bushR = 1.45 * bsc;
        // Stagger along the road shoulder halfway between palm stations so hedges frame roads cleanly!
        const alongOff = 4.6;
        const bx = s.x + s.tx * alongOff + rx * side * (s.halfWidth + KERB_WIDTH + bushR + 0.95 + seed * 0.8);
        const bz = s.z + s.tz * alongOff + rz * side * (s.halfWidth + KERB_WIDTH + bushR + 0.95 + seed * 0.8);
        if (signedDistToIndia(bx, bz) > 5 && tryPlaceWorldProp(bx, bz, bushR, 'bougainvillea', 0.25, 0.15)) {
          const by = getTerrainHeight(bx, bz);
          bougainvillea.push({
            x: bx,
            y: by + 0.75 * bsc,
            z: bz,
            sx: 1.45 * bsc,
            sy: 1.15 * bsc,
            sz: 1.35 * bsc,
            rotY: seed * 6,
            color: bougColors[Math.floor(seed * 20) % bougColors.length],
          });
        }
      }
    }
  }

  // --- 10. BIOME VEGETATION SCATTER across the entire India island ---
  const broadColors = ['#2e6f31', '#3b7d37', '#4e8a38', '#255c2e', '#5d8a35'];
  const pineColors = ['#1f4b37', '#265941', '#1a3f30', '#31614b'];
  const palmColors = ['#277c3e', '#329147', '#1f6e36', '#469c46'];
  const acaciaColors = ['#6b7d3a', '#7e8640', '#5b6f34'];

  for (let i = 0; i < 4200; i++) {
    const s1 = hash2(i * 19 + 3, i * 43 + 7);
    const s2 = hash2(i * 61 + 11, i * 13 + 5);
    const x = -430 + s1 * 890;
    const z = -530 + s2 * 1110;
    const dist = signedDistToIndia(x, z);
    if (dist < 4.5) continue;
    if (distanceToDeltaRiver(x, z) < 23 && x > 120) continue;
    if (x > -196 && x < -140 && z > -50 && z < 66) continue;
    if (Math.abs(x) < 102 && z > -278 && z < -82) continue;

    const y = getTerrainHeight(x, z);
    if (y < 1.4 || y > 36) continue;

    const w = getBiomeWeights(x, z);
    const sc = 0.8 + hash2(i, 99) * 0.72;
    const rotY = hash2(i, 123) * Math.PI * 2;

    if ((w.south > 0.35 && (dist < 62 || hash2(i, 7) > 0.55)) || (w.mumbai > 0.45 && dist < 30)) {
      const r = 1.3 * sc;
      if (!tryPlaceWorldProp(x, z, r, 'palm', 0.4, 0.2)) continue;
      const lean = (hash2(i, 17) - 0.5) * 0.28;
      palmTrunks.push({ x, y: y + 4.3 * sc, z, sx: 0.32 * sc, sy: 8.8 * sc, sz: 0.32 * sc, rotY, rotZ: lean, color: '#7a5c43' });
      palmFronds.push({
        x: x - Math.sin(lean) * 4.2 * sc,
        y: y + 8.3 * sc,
        z,
        sx: 3.1 * sc,
        sy: 1.55 * sc,
        sz: 3.1 * sc,
        rotY,
        color: palmColors[i % palmColors.length],
      });
    } else if (w.himalayas > 0.2 || w.northeast > 0.35) {
      if (pineLower.length > 720) continue;
      const r = 2.0 * sc;
      if (!tryPlaceWorldProp(x, z, r, 'pine', 0.4, 0.15)) continue;
      trunks.push({ x, y: y + 1.5 * sc, z, sx: 0.38 * sc, sy: 3.2 * sc, sz: 0.38 * sc, rotY, color: '#5c4033' });
      pineLower.push({ x, y: y + 4.1 * sc, z, sx: 2.35 * sc, sy: 4.8 * sc, sz: 2.35 * sc, rotY, color: pineColors[i % pineColors.length] });
      pineUpper.push({ x, y: y + 6.9 * sc, z, sx: 1.65 * sc, sy: 4.0 * sc, sz: 1.65 * sc, rotY, color: y > 22 ? '#cad9e4' : pineColors[(i + 1) % pineColors.length] });
    } else if (w.rajasthan > 0.4) {
      if (hash2(i, 53) > 0.26) continue;
      const r = 2.2 * sc;
      if (!tryPlaceWorldProp(x, z, r, 'acacia', 0.4, 0.2)) continue;
      trunks.push({ x, y: y + 1.4 * sc, z, sx: 0.32 * sc, sy: 2.9 * sc, sz: 0.32 * sc, rotY, color: '#6b4f3a' });
      broadleaf.push({ x, y: y + 3.2 * sc, z, sx: 2.6 * sc, sy: 1.05 * sc, sz: 2.6 * sc, rotY, color: acaciaColors[i % acaciaColors.length] });
    } else {
      if (broadleaf.length > 900) continue;
      if (w.punjab > 0.4 && hash2(i, 29) > 0.32) continue;
      const r = 2.4 * sc;
      if (!tryPlaceWorldProp(x, z, r, 'tree', 0.4, 0.2)) continue;
      trunks.push({ x, y: y + 1.8 * sc, z, sx: 0.42 * sc, sy: 3.6 * sc, sz: 0.42 * sc, rotY, color: '#6b4f3a' });
      broadleaf.push({ x, y: y + 4.6 * sc, z, sx: 2.85 * sc, sy: 2.55 * sc, sz: 2.85 * sc, rotY, color: broadColors[i % broadColors.length] });
    }
  }

  cachedLayout = {
    buildings,
    villaWalls,
    villaRoofs,
    villaFences,
    bougainvillea,
    parkedBodies,
    parkedCabins,
    trunks,
    broadleaf,
    pineLower,
    pineUpper,
    palmTrunks,
    palmFronds,
    poles,
    bulbs,
    pools,
    gantries,
    kmStones,
    dhabas,
    reflectors,
    registered: reg.items,
    lampOffsets,
  };
  return cachedLayout;
}
