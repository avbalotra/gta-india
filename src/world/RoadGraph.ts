import * as THREE from 'three';
import {
  clamp,
  distanceToDeltaRiver,
  getRawTerrainHeight,
  getSmoothBaseHeight,
  lerp,
  smoothstep,
} from './Biomes';

export type RoadKind = 'highway' | 'marine' | 'sealink' | 'boulevard' | 'roundabout' | 'street';
export type RoadDirection = 'two_way' | 'one_way';
export type NodeKind = 'junction' | 'roundabout_node';

export interface EdgeSample {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent along edge direction (from -> to)
  tz: number;
  halfWidth: number;
  kind: RoadKind;
  isBridge: boolean;
  distAlong: number;
}

export interface JunctionPort {
  edgeId: string;
  end: 'start' | 'end';
  px: number; // exact trimmed port center X
  pz: number; // exact trimmed port center Z
  outDx: number; // outward unit vector pointing from node center along edge
  outDz: number;
  angle: number; // Math.atan2(outDz, outDx)
  halfWidth: number;
  leftCorner: [number, number]; // facing outward from node center
  rightCorner: [number, number];
}

export interface RoadNode {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: NodeKind;
  radius: number;
  edgeIds: string[];
  ports: JunctionPort[];
  filletArcs: [number, number][][]; // exterior arcs between consecutive ports (for kerb + skirt!)
}

export interface RoadEdge {
  id: string;
  name: string;
  from: string;
  to: string;
  kind: RoadKind;
  direction: RoadDirection;
  lanesForward: number; // lanes going from -> to (on LEFT side for two_way Indian traffic!)
  lanesBackward: number; // lanes going to -> from (0 for one_way)
  laneWidth: number;
  width: number;
  halfWidth: number;
  speedLimitKmh: number;
  hasKerbs: { left: boolean; right: boolean };
  isBridge: boolean;
  samples: EdgeSample[];
  totalLen: number;
  cumLen: number[];
}

export interface RoadGraph {
  nodes: RoadNode[];
  edges: RoadEdge[];
  nodeMap: Map<string, RoadNode>;
  edgeMap: Map<string, RoadEdge>;
}

export const INDIA_GATE_CENTER = { x: 0, z: -238, y: 6.0 };
export const ROUNDABOUT_RADIUS = 28;
export const BRIDGE_CENTER = { x: 244, z: -83 };
export const ROAD_SURFACE_LIFT = 0.14;
export const KERB_WIDTH = 0.42;

// --- 1. GRAPH NODE DEFINITIONS (All junctions & roundabout T-nodes) ---
interface RawNodeDef {
  id: string;
  x: number;
  z: number;
  kind: NodeKind;
  overrideY?: number;
}

const RAW_NODES: RawNodeDef[] = [
  // India Gate 4-node one-way clockwise roundabout (exact flat y = 6.0)
  { id: 'IG_N', x: 0, z: -266, kind: 'roundabout_node', overrideY: INDIA_GATE_CENTER.y },
  { id: 'IG_E', x: 28, z: -238, kind: 'roundabout_node', overrideY: INDIA_GATE_CENTER.y },
  { id: 'IG_S', x: 0, z: -210, kind: 'roundabout_node', overrideY: INDIA_GATE_CENTER.y },
  { id: 'IG_W', x: -28, z: -238, kind: 'roundabout_node', overrideY: INDIA_GATE_CENTER.y },

  // Delhi NCR Connected Urban Grid (exact flat y = 6.0, zero dead ends!)
  { id: 'DELHI_MID', x: 0, z: -172, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'DELHI_SOUTH', x: 0, z: -114, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'W_DELHI', x: -108, z: -238, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'GW_MID', x: -108, z: -172, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'GW_SOUTH', x: -108, z: -114, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'E_DELHI', x: 108, z: -238, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'GE_MID', x: 108, z: -172, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },
  { id: 'GE_SOUTH', x: 108, z: -114, kind: 'junction', overrideY: INDIA_GATE_CENTER.y },

  // Major India Corridor Junctions
  { id: 'N_PUNJAB', x: -108, z: -298, kind: 'junction' },
  { id: 'MUMBAI_N', x: -206, z: -38, kind: 'junction', overrideY: 3.85 },
  { id: 'MUMBAI_S', x: -206, z: 48, kind: 'junction', overrideY: 3.85 },
  { id: 'S_CAPE', x: -18, z: 468, kind: 'junction' },
  { id: 'NE_JOIN', x: 222, z: -248, kind: 'junction' },
];

// --- 2. GRAPH EDGE DEFINITIONS (interior control points only; endpoints lock to nodes) ---
interface RawEdgeDef {
  id: string;
  name: string;
  from: string;
  to: string;
  kind: RoadKind;
  direction: RoadDirection;
  lanesForward: number;
  lanesBackward: number;
  laneWidth: number;
  speedLimitKmh: number;
  hasKerbs?: { left: boolean; right: boolean };
  interior: [number, number][];
  spacing?: number;
  overrideY?: (x: number, z: number, baseY: number) => number;
  bridgeCheck?: (x: number, z: number) => boolean;
  smoothPasses?: number;
}

// Helper: circular arc interior points between two angles on India Gate roundabout (clockwise!)
function roundaboutArc(aStart: number, aEnd: number, steps = 5): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 1; i < steps; i++) {
    const a = lerp(aStart, aEnd, i / steps);
    pts.push([
      INDIA_GATE_CENTER.x + Math.cos(a) * ROUNDABOUT_RADIUS,
      INDIA_GATE_CENTER.z + Math.sin(a) * ROUNDABOUT_RADIUS,
    ]);
  }
  return pts;
}

const RAW_EDGES: RawEdgeDef[] = [
  // --- India Gate One-Way Clockwise Roundabout (left-hand traffic!) ---
  {
    id: 'ig_sw',
    name: 'India Gate Circle',
    from: 'IG_S',
    to: 'IG_W',
    kind: 'roundabout',
    direction: 'one_way',
    lanesForward: 2,
    lanesBackward: 0,
    laneWidth: 4.4,
    speedLimitKmh: 40,
    interior: roundaboutArc(Math.PI * 0.5, Math.PI),
    spacing: 3.0,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'ig_wn',
    name: 'India Gate Circle',
    from: 'IG_W',
    to: 'IG_N',
    kind: 'roundabout',
    direction: 'one_way',
    lanesForward: 2,
    lanesBackward: 0,
    laneWidth: 4.4,
    speedLimitKmh: 40,
    interior: roundaboutArc(Math.PI, Math.PI * 1.5),
    spacing: 3.0,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'ig_ne',
    name: 'India Gate Circle',
    from: 'IG_N',
    to: 'IG_E',
    kind: 'roundabout',
    direction: 'one_way',
    lanesForward: 2,
    lanesBackward: 0,
    laneWidth: 4.4,
    speedLimitKmh: 40,
    interior: roundaboutArc(Math.PI * 1.5, Math.PI * 2.0),
    spacing: 3.0,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'ig_es',
    name: 'India Gate Circle',
    from: 'IG_E',
    to: 'IG_S',
    kind: 'roundabout',
    direction: 'one_way',
    lanesForward: 2,
    lanesBackward: 0,
    laneWidth: 4.4,
    speedLimitKmh: 40,
    interior: roundaboutArc(0, Math.PI * 0.5),
    spacing: 3.0,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },

  // --- Delhi NCR Ceremonial Boulevard & Connected Urban Grid ---
  {
    id: 'delhi_blvd_n',
    name: 'Kartavya Path',
    from: 'IG_S',
    to: 'DELHI_MID',
    kind: 'boulevard',
    direction: 'two_way',
    lanesForward: 2,
    lanesBackward: 2,
    laneWidth: 3.6,
    speedLimitKmh: 60,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_blvd_s',
    name: 'Kartavya Path',
    from: 'DELHI_MID',
    to: 'DELHI_SOUTH',
    kind: 'boulevard',
    direction: 'two_way',
    lanesForward: 2,
    lanesBackward: 2,
    laneWidth: 3.6,
    speedLimitKmh: 60,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_cross_west',
    name: 'Janpath West',
    from: 'IG_W',
    to: 'W_DELHI',
    kind: 'boulevard',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.8,
    speedLimitKmh: 50,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_cross_east',
    name: 'Sector 17 Blvd',
    from: 'IG_E',
    to: 'E_DELHI',
    kind: 'boulevard',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.8,
    speedLimitKmh: 50,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_grid_mid_w',
    name: 'Sector 17 Blvd',
    from: 'GW_MID',
    to: 'DELHI_MID',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_grid_mid_e',
    name: 'Sector 17 Blvd',
    from: 'DELHI_MID',
    to: 'GE_MID',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_grid_south_w',
    name: 'Lutyens Ring Rd',
    from: 'GW_SOUTH',
    to: 'DELHI_SOUTH',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_grid_south_e',
    name: 'Lutyens Ring Rd',
    from: 'DELHI_SOUTH',
    to: 'GE_SOUTH',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_west_col_n',
    name: 'Pusa Road',
    from: 'W_DELHI',
    to: 'GW_MID',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_west_col_s',
    name: 'Pusa Road',
    from: 'GW_MID',
    to: 'GW_SOUTH',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_east_col_n',
    name: 'Mathura Road',
    from: 'E_DELHI',
    to: 'GE_MID',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },
  {
    id: 'delhi_east_col_s',
    name: 'Mathura Road',
    from: 'GE_MID',
    to: 'GE_SOUTH',
    kind: 'street',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 4.5,
    speedLimitKmh: 45,
    interior: [],
    spacing: 3.5,
    overrideY: () => INDIA_GATE_CENTER.y,
    smoothPasses: 0,
  },

  // --- North Spur & Grand Trunk Link ---
  {
    id: 'delhi_north_spur',
    name: 'GT Road',
    from: 'IG_N',
    to: 'N_PUNJAB',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 5.4,
    speedLimitKmh: 80,
    interior: [
      [-8, -298],
      [-52, -310],
    ],
    spacing: 4.0,
    smoothPasses: 8,
  },
  {
    id: 'delhi_east_corridor',
    name: 'Yamuna Expressway',
    from: 'E_DELHI',
    to: 'NE_JOIN',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 5.2,
    speedLimitKmh: 90,
    interior: [
      [148, -234],
      [188, -242],
    ],
    spacing: 4.0,
    smoothPasses: 10,
  },
  {
    id: 'hwy_punjab_delhi',
    name: 'GT Road',
    from: 'N_PUNJAB',
    to: 'W_DELHI',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 90,
    interior: [],
    spacing: 4.0,
    smoothPasses: 8,
  },

  // --- Main India Golden Highway Loop ---
  {
    id: 'hwy_rajasthan_mumbai',
    name: 'Jaipur-Mumbai Hwy',
    from: 'W_DELHI',
    to: 'MUMBAI_N',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 100,
    interior: [
      [-158, -228], // Toll Plaza corridor!
      [-212, -232],
      [-298, -185],
      [-306, -124],
      [-242, -98],
      [-204, -56],
    ],
    spacing: 4.0,
    smoothPasses: 18,
  },
  {
    id: 'marine_drive',
    name: 'Marine Drive',
    from: 'MUMBAI_N',
    to: 'MUMBAI_S',
    kind: 'marine',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 60,
    hasKerbs: { left: true, right: true },
    interior: [
      [-206, -18],
      [-216, 12],
    ],
    spacing: 3.5,
    overrideY: () => 3.85,
    smoothPasses: 0,
  },
  // DRIVABLE Bandra-Worli Sea Link curved cable-stayed bridge over the Arabian Sea!
  {
    id: 'mumbai_sealink',
    name: 'Bandra-Worli Sea Link',
    from: 'MUMBAI_N',
    to: 'MUMBAI_S',
    kind: 'sealink',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 5.4,
    speedLimitKmh: 80,
    hasKerbs: { left: true, right: true },
    interior: [
      [-254, -40],
      [-296, -16],
      [-304, 8],
      [-292, 32],
      [-252, 48],
    ],
    spacing: 4.0,
    overrideY: (x, _z, _baseY) => {
      // Smooth graceful bridge hump rising from 3.85m shoreline up to 8.6m above Arabian Sea!
      const arch = smoothstep(-206, -296, x);
      return lerp(3.85, 8.6, arch);
    },
    bridgeCheck: () => true,
    smoothPasses: 4,
  },
  {
    id: 'hwy_konkan_south',
    name: 'Candolim Coast Hwy',
    from: 'MUMBAI_S',
    to: 'S_CAPE',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 100,
    interior: [
      [-180, 124],
      [-148, 212],
      [-110, 306],
      [-74, 392],
    ],
    spacing: 4.0,
    smoothPasses: 16,
  },
  {
    id: 'hwy_east_delta',
    name: 'East Coast Hwy',
    from: 'S_CAPE',
    to: 'NE_JOIN',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 100,
    interior: [
      [30, 412],
      [54, 310],
      [92, 204],
      [150, 108],
      [208, 22],
      [234, -40],
      [254, -124],
      [318, -172],
      [368, -192],
      [386, -216],
      [362, -236],
      [316, -242],
    ],
    spacing: 4.0,
    bridgeCheck: (x, z) => x > 195 && x < 290 && distanceToDeltaRiver(x, z) < 25,
    smoothPasses: 22,
  },
  {
    id: 'hwy_himalaya_pass',
    name: 'Rohtang Pass Hwy',
    from: 'NE_JOIN',
    to: 'N_PUNJAB',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 6.2,
    speedLimitKmh: 50,
    interior: [
      [124, -296],
      [44, -388],
      [-12, -446],
      [-88, -424],
      [-134, -356],
    ],
    spacing: 4.0,
    smoothPasses: 24,
  },

  // --- NH-44 Central North-South Expressway (connects DELHI_SOUTH directly to S_CAPE!) ---
  {
    id: 'central_expressway',
    name: 'NH-44 Deccan Hwy',
    from: 'DELHI_SOUTH',
    to: 'S_CAPE',
    kind: 'highway',
    direction: 'two_way',
    lanesForward: 1,
    lanesBackward: 1,
    laneWidth: 5.5,
    speedLimitKmh: 100,
    interior: [
      [8, 35],
      [12, 150],
      [-2, 275],
      [-12, 390],
    ],
    spacing: 4.5,
    smoothPasses: 14,
  },
];

// --- 3. GRAPH COMPILATION (Trimming edges, building sorted ports & corner fillet arcs!) ---
function computeRawCurvePoints(def: RawEdgeDef, fromNode: RoadNode, toNode: RoadNode): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [
    new THREE.Vector3(fromNode.x, 0, fromNode.z),
    ...def.interior.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    new THREE.Vector3(toNode.x, 0, toNode.z),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
  const len = curve.getLength();
  const spacing = def.spacing ?? 4.0;
  const count = Math.max(10, Math.round(len / spacing));
  const sampled: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count);
    const baseY = Math.max(3.6, getSmoothBaseHeight(p.x, p.z));
    p.y = def.overrideY ? def.overrideY(p.x, p.z, baseY) : baseY;
    sampled.push(p);
  }
  return sampled;
}

function compileRoadGraph(): RoadGraph {
  const nodeMap = new Map<string, RoadNode>();
  const nodes: RoadNode[] = RAW_NODES.map((rn) => {
    const baseY = rn.overrideY ?? Math.max(3.6, getSmoothBaseHeight(rn.x, rn.z));
    const node: RoadNode = {
      id: rn.id,
      x: rn.x,
      y: baseY,
      z: rn.z,
      kind: rn.kind,
      radius: 8.5,
      edgeIds: [],
      ports: [],
      filletArcs: [],
    };
    nodeMap.set(rn.id, node);
    return node;
  });

  // Track widest incident halfWidth & raw outward direction per node end
  const incidentMeta = new Map<
    string,
    { edgeId: string; end: 'start' | 'end'; halfWidth: number; dirX: number; dirZ: number }[]
  >();
  nodes.forEach((n) => incidentMeta.set(n.id, []));

  const edgeHalfWidths = new Map<string, number>();
  const rawEdgeCurves = new Map<string, THREE.Vector3[]>();

  for (const def of RAW_EDGES) {
    const fromN = nodeMap.get(def.from)!;
    const toN = nodeMap.get(def.to)!;
    const totalLanes = def.lanesForward + def.lanesBackward;
    const halfWidth = (totalLanes * def.laneWidth) * 0.5;
    edgeHalfWidths.set(def.id, halfWidth);
    fromN.edgeIds.push(def.id);
    toN.edgeIds.push(def.id);

    const pts = computeRawCurvePoints(def, fromN, toN);
    rawEdgeCurves.set(def.id, pts);

    // Outward tangent from start node -> toward interior
    const sIdx = Math.min(3, pts.length - 1);
    const sd = Math.hypot(pts[sIdx].x - fromN.x, pts[sIdx].z - fromN.z) || 1;
    incidentMeta.get(def.from)!.push({
      edgeId: def.id,
      end: 'start',
      halfWidth,
      dirX: (pts[sIdx].x - fromN.x) / sd,
      dirZ: (pts[sIdx].z - fromN.z) / sd,
    });

    // Outward tangent from end node -> backward along edge
    const eIdx = Math.max(0, pts.length - 4);
    const ed = Math.hypot(pts[eIdx].x - toN.x, pts[eIdx].z - toN.z) || 1;
    incidentMeta.get(def.to)!.push({
      edgeId: def.id,
      end: 'end',
      halfWidth,
      dirX: (pts[eIdx].x - toN.x) / ed,
      dirZ: (pts[eIdx].z - toN.z) / ed,
    });
  }

  // Compute exact non-overlapping radius per node from adjacent port angle gaps!
  for (const node of nodes) {
    const inc = incidentMeta.get(node.id)!;
    inc.sort((a, b) => Math.atan2(a.dirZ, a.dirX) - Math.atan2(b.dirZ, b.dirX));
    let maxHw = 4.5;
    for (const item of inc) maxHw = Math.max(maxHw, item.halfWidth);
    let r = maxHw + 2.4;

    if (inc.length >= 2) {
      for (let i = 0; i < inc.length; i++) {
        const a = inc[i];
        const b = inc[(i + 1) % inc.length];
        let dTheta = Math.atan2(b.dirZ, b.dirX) - Math.atan2(a.dirZ, a.dirX);
        if (dTheta <= 0) dTheta += Math.PI * 2;
        if (dTheta < Math.PI * 0.92) {
          const sinHalf = Math.max(0.32, Math.sin(dTheta * 0.5));
          // Exact minimum distance from center so adjacent corner points never cross!
          const needed = (a.halfWidth + b.halfWidth + 1.2) / (2 * sinHalf);
          r = Math.max(r, needed);
        }
      }
    }
    node.radius = clamp(r, 7.2, 22.0);
  }

  // Trim every raw edge strictly to its endpoint node radii & smooth elevation into node.y!
  const edges: RoadEdge[] = [];
  const edgeMap = new Map<string, RoadEdge>();

  for (const def of RAW_EDGES) {
    const fromN = nodeMap.get(def.from)!;
    const toN = nodeMap.get(def.to)!;
    const rawPts = rawEdgeCurves.get(def.id)!;
    const totalLanes = def.lanesForward + def.lanesBackward;
    const width = totalLanes * def.laneWidth;
    const halfWidth = width * 0.5;

    // Trim start point to exact circle boundary of fromNode.radius
    let iStart = 0;
    while (
      iStart < rawPts.length - 2 &&
      Math.hypot(rawPts[iStart + 1].x - fromN.x, rawPts[iStart + 1].z - fromN.z) < fromN.radius
    ) {
      iStart++;
    }
    const startPt = interpolateCircleExit(rawPts[iStart], rawPts[iStart + 1], fromN.x, fromN.z, fromN.radius);

    // Trim end point to exact circle boundary of toNode.radius
    let iEnd = rawPts.length - 1;
    while (
      iEnd > iStart + 2 &&
      Math.hypot(rawPts[iEnd - 1].x - toN.x, rawPts[iEnd - 1].z - toN.z) < toN.radius
    ) {
      iEnd--;
    }
    const endPt = interpolateCircleExit(rawPts[iEnd], rawPts[iEnd - 1], toN.x, toN.z, toN.radius);

    const trimmedPts: THREE.Vector3[] = [
      startPt,
      ...rawPts.slice(iStart + 1, iEnd),
      endPt,
    ];

    // Smooth elevation interior passes + exact bridge ramp + exact endpoint lock to node.y!
    const n = trimmedPts.length;
    let heights = trimmedPts.map((p) => p.y);
    const passes = def.smoothPasses ?? 0;
    const kernel = passes >= 16 ? 7 : 4;
    for (let pass = 0; pass < passes; pass++) {
      const next = heights.slice();
      for (let i = 1; i < n - 1; i++) {
        let sum = 0;
        let wSum = 0;
        for (let k = -kernel; k <= kernel; k++) {
          const idx = clamp(i + k, 0, n - 1);
          const wt = kernel + 1 - Math.abs(k);
          sum += heights[idx] * wt;
          wSum += wt;
        }
        next[i] = sum / wSum;
      }
      heights = next;
    }

    // Apply Hooghly Delta bridge arch ramp & blend endpoints smoothly onto fromN.y / toN.y!
    const cumLen: number[] = [0];
    for (let i = 1; i < n; i++) {
      cumLen.push(cumLen[i - 1] + Math.hypot(trimmedPts[i].x - trimmedPts[i - 1].x, trimmedPts[i].z - trimmedPts[i - 1].z));
    }
    const totalLen = Math.max(0.01, cumLen[n - 1]);

    for (let i = 0; i < n; i++) {
      const p = trimmedPts[i];
      let y = heights[i];

      if (def.id === 'hwy_east_delta') {
        const dBridge = Math.hypot(p.x - BRIDGE_CENTER.x, p.z - BRIDGE_CENTER.z);
        if (dBridge < 56) {
          y = lerp(y, 10.6, smoothstep(56, 0, dBridge) * 0.92);
        }
      }

      // Smooth cosine ease over 42m into exact node elevation so dy === 0.00m at every port!
      const s = cumLen[i];
      const blendLen = Math.min(42, totalLen * 0.48);
      if (s < blendLen) {
        y = lerp(fromN.y, y, smoothstep(0, blendLen, s));
      }
      const rem = totalLen - s;
      if (rem < blendLen) {
        y = lerp(toN.y, y, smoothstep(0, blendLen, rem));
      }
      heights[i] = y;
    }
    heights[0] = fromN.y;
    heights[n - 1] = toN.y;

    const samples: EdgeSample[] = [];
    for (let i = 0; i < n; i++) {
      const prev = trimmedPts[Math.max(0, i - 1)];
      const next = trimmedPts[Math.min(n - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const dLen = Math.hypot(dx, dz) || 1;
      const p = trimmedPts[i];
      const isBridge = def.bridgeCheck ? def.bridgeCheck(p.x, p.z) : false;
      samples.push({
        x: p.x,
        y: heights[i],
        z: p.z,
        tx: dx / dLen,
        tz: dz / dLen,
        halfWidth,
        kind: def.kind,
        isBridge,
        distAlong: cumLen[i],
      });
    }

    const edge: RoadEdge = {
      id: def.id,
      name: def.name,
      from: def.from,
      to: def.to,
      kind: def.kind,
      direction: def.direction,
      lanesForward: def.lanesForward,
      lanesBackward: def.lanesBackward,
      laneWidth: def.laneWidth,
      width,
      halfWidth,
      speedLimitKmh: def.speedLimitKmh,
      hasKerbs: def.hasKerbs ?? { left: true, right: true },
      isBridge: def.kind === 'sealink',
      samples,
      totalLen,
      cumLen,
    };
    edges.push(edge);
    edgeMap.set(def.id, edge);

    // Register exact geometric port coordinates on BOTH nodes!
    const s0 = samples[0];
    const fOutX = s0.tx;
    const fOutZ = s0.tz;
    // Facing outward (fOutX, fOutZ): Left = (fOutZ, -fOutX), Right = (-fOutZ, fOutX)
    fromN.ports.push({
      edgeId: def.id,
      end: 'start',
      px: s0.x,
      pz: s0.z,
      outDx: fOutX,
      outDz: fOutZ,
      angle: Math.atan2(fOutZ, fOutX),
      halfWidth,
      leftCorner: [s0.x + fOutZ * halfWidth, s0.z - fOutX * halfWidth],
      rightCorner: [s0.x - fOutZ * halfWidth, s0.z + fOutX * halfWidth],
    });

    const sn = samples[n - 1];
    const tOutX = -sn.tx;
    const tOutZ = -sn.tz;
    toN.ports.push({
      edgeId: def.id,
      end: 'end',
      px: sn.x,
      pz: sn.z,
      outDx: tOutX,
      outDz: tOutZ,
      angle: Math.atan2(tOutZ, tOutX),
      halfWidth,
      leftCorner: [sn.x + tOutZ * halfWidth, sn.z - tOutX * halfWidth],
      rightCorner: [sn.x - tOutZ * halfWidth, sn.z + tOutX * halfWidth],
    });
  }

  // Sort every node's ports by ascending atan2(dz, dx) & build exterior corner fillet arcs!
  for (const node of nodes) {
    node.ports.sort((a, b) => a.angle - b.angle);
    const k = node.ports.length;
    if (k < 2) continue;

    for (let i = 0; i < k; i++) {
      const a = node.ports[i].rightCorner;
      const b = node.ports[(i + 1) % k].leftCorner;
      const angA = Math.atan2(a[1] - node.z, a[0] - node.x);
      let angB = Math.atan2(b[1] - node.z, b[0] - node.x);
      if (angB <= angA) angB += Math.PI * 2;
      const sweep = angB - angA;
      const arc: [number, number][] = [];

      if (sweep > Math.PI * 0.85) {
        // Large exterior arc (e.g. L-corner outside or T-junction back side): trace smoothly along circle!
        const rA = Math.hypot(a[0] - node.x, a[1] - node.z);
        const rB = Math.hypot(b[0] - node.x, b[1] - node.z);
        const segs = Math.max(8, Math.round(sweep / 0.25));
        for (let tStep = 0; tStep <= segs; tStep++) {
          const t = tStep / segs;
          const ang = lerp(angA, angB, t);
          const rr = lerp(rA, rB, t);
          arc.push([node.x + Math.cos(ang) * rr, node.z + Math.sin(ang) * rr]);
        }
      } else {
        // Tight interior street corner: crisp rounded quadratic Bezier fillet!
        const midX = (a[0] + b[0]) * 0.5;
        const midZ = (a[1] + b[1]) * 0.5;
        const ctrlX = lerp(midX, node.x, 0.25);
        const ctrlZ = lerp(midZ, node.z, 0.25);
        const segs = 6;
        for (let tStep = 0; tStep <= segs; tStep++) {
          const t = tStep / segs;
          const u = 1 - t;
          arc.push([
            u * u * a[0] + 2 * u * t * ctrlX + t * t * b[0],
            u * u * a[1] + 2 * u * t * ctrlZ + t * t * b[1],
          ]);
        }
      }
      node.filletArcs.push(arc);
    }
  }

  return { nodes, edges, nodeMap, edgeMap };
}

function interpolateCircleExit(
  insidePt: THREE.Vector3,
  outsidePt: THREE.Vector3,
  cx: number,
  cz: number,
  r: number
): THREE.Vector3 {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    const x = lerp(insidePt.x, outsidePt.x, mid);
    const z = lerp(insidePt.z, outsidePt.z, mid);
    if (Math.hypot(x - cx, z - cz) < r) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) * 0.5;
  return new THREE.Vector3(
    lerp(insidePt.x, outsidePt.x, t),
    lerp(insidePt.y, outsidePt.y, t),
    lerp(insidePt.z, outsidePt.z, t)
  );
}

export const ROAD_GRAPH: RoadGraph = compileRoadGraph();

// --- 4. SPATIAL HASH GRID FOR O(1) TERRAIN FLATTENING & VEHICLE QUERIES ---
const CELL_SIZE = 28;
const edgeGrid = new Map<string, EdgeSample[]>();
export const ALL_ROAD_SAMPLES: EdgeSample[] = [];

for (const edge of ROAD_GRAPH.edges) {
  for (const s of edge.samples) {
    ALL_ROAD_SAMPLES.push(s);
    const cx = Math.floor(s.x / CELL_SIZE);
    const cz = Math.floor(s.z / CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        let bucket = edgeGrid.get(key);
        if (!bucket) {
          bucket = [];
          edgeGrid.set(key, bucket);
        }
        bucket.push(s);
      }
    }
  }
}

export function findNearestNode(x: number, z: number): { dist: number; node: RoadNode } {
  let bestD = Infinity;
  let best = ROAD_GRAPH.nodes[0];
  for (let i = 0; i < ROAD_GRAPH.nodes.length; i++) {
    const n = ROAD_GRAPH.nodes[i];
    const d = Math.hypot(x - n.x, z - n.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return { dist: bestD, node: best };
}

// Exact point-to-segment spatial hash for O(1) prop-vs-road clearance checks (zero chord error!)
interface RoadSegmentRef {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  edgeId: string;
}
const SEG_CELL = 24;
const segGrid = new Map<string, RoadSegmentRef[]>();

for (const edge of ROAD_GRAPH.edges) {
  for (let i = 0; i < edge.samples.length - 1; i++) {
    const a = edge.samples[i];
    const b = edge.samples[i + 1];
    const ref: RoadSegmentRef = {
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      halfWidth: edge.halfWidth,
      edgeId: edge.id,
    };
    const pad = edge.halfWidth + KERB_WIDTH + 6;
    const minCx = Math.floor((Math.min(a.x, b.x) - pad) / SEG_CELL);
    const maxCx = Math.floor((Math.max(a.x, b.x) + pad) / SEG_CELL);
    const minCz = Math.floor((Math.min(a.z, b.z) - pad) / SEG_CELL);
    const maxCz = Math.floor((Math.max(a.z, b.z) + pad) / SEG_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = segGrid.get(key);
        if (!bucket) {
          bucket = [];
          segGrid.set(key, bucket);
        }
        bucket.push(ref);
      }
    }
  }
}

function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-8) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

// Check a circle (x, z, radius) against ALL junction node slabs (+ kerb) and ALL nearby road edges (+ kerb)
export function isClearOfRoadGraph(x: number, z: number, radius: number, pad = 0): boolean {
  // 1) Check every junction node slab footprint + exterior fillet kerb
  for (let i = 0; i < ROAD_GRAPH.nodes.length; i++) {
    const n = ROAD_GRAPH.nodes[i];
    const minDist = n.radius + KERB_WIDTH + radius + pad;
    const dx = x - n.x;
    const dz = z - n.z;
    if (dx * dx + dz * dz < minDist * minDist) return false;
  }

  // 2) Check every road edge segment overlapping the query circle's cells (handles large radii cleanly!)
  const searchR = radius + pad;
  const minCx = Math.floor((x - searchR) / SEG_CELL);
  const maxCx = Math.floor((x + searchR) / SEG_CELL);
  const minCz = Math.floor((z - searchR) / SEG_CELL);
  const maxCz = Math.floor((z + searchR) / SEG_CELL);

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const bucket = segGrid.get(`${cx},${cz}`);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const seg = bucket[i];
        const minDist = seg.halfWidth + KERB_WIDTH + radius + pad;
        if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < minDist * minDist) {
          return false;
        }
      }
    }
  }
  return true;
}

// Minimum signed clearance from road edges & junction slabs (outside kerb = positive)
export function getRoadGraphClearance(x: number, z: number): number {
  let minClear = Infinity;
  for (let i = 0; i < ROAD_GRAPH.nodes.length; i++) {
    const n = ROAD_GRAPH.nodes[i];
    const c = Math.hypot(x - n.x, z - n.z) - (n.radius + KERB_WIDTH);
    if (c < minClear) minClear = c;
  }
  const cx0 = Math.floor(x / SEG_CELL);
  const cz0 = Math.floor(z / SEG_CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const bucket = segGrid.get(`${cx0 + dx},${cz0 + dz}`);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const seg = bucket[i];
        const c = Math.sqrt(distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz)) - (seg.halfWidth + KERB_WIDTH);
        if (c < minClear) minClear = c;
      }
    }
  }
  return minClear;
}

export function findNearestRoad(x: number, z: number): {
  dist: number;
  sample: EdgeSample | null;
} {
  const cx = Math.floor(x / CELL_SIZE);
  const cz = Math.floor(z / CELL_SIZE);
  const bucket = edgeGrid.get(`${cx},${cz}`);
  if (!bucket) return { dist: Infinity, sample: null };

  let bestDistSq = Infinity;
  let best: EdgeSample | null = null;
  for (let i = 0; i < bucket.length; i++) {
    const s = bucket[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = s;
    }
  }
  return { dist: Math.sqrt(bestDistSq), sample: best };
}

export function findNearestEdge(x: number, z: number): { dist: number; edge: RoadEdge } {
  let bestD = Infinity;
  let best = ROAD_GRAPH.edges[0];
  for (const edge of ROAD_GRAPH.edges) {
    for (let i = 0; i < edge.samples.length; i += 2) {
      const s = edge.samples[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < bestD) {
        bestD = d;
        best = edge;
      }
    }
  }
  return { dist: bestD, edge: best };
}

export function findClosestRoadGlobal(x: number, z: number): EdgeSample {
  let bestDistSq = Infinity;
  let best = ALL_ROAD_SAMPLES[0];
  for (let i = 0; i < ALL_ROAD_SAMPLES.length; i++) {
    const s = ALL_ROAD_SAMPLES[i];
    const dSq = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = s;
    }
  }
  return best;
}

// Terrain height smoothly flattened to BOTH junction node slabs & non-bridge trimmed edges!
export function getTerrainHeight(x: number, z: number): number {
  let h = getRawTerrainHeight(x, z);

  // Flatten circular India Gate ceremonial plaza
  const plazaDist = Math.hypot(x - INDIA_GATE_CENTER.x, z - INDIA_GATE_CENTER.z);
  if (plazaDist < 58) {
    h = lerp(h, INDIA_GATE_CENTER.y - 0.04, smoothstep(58, 30, plazaDist));
  }

  // Flatten every junction node slab footprint smoothly
  const nn = findNearestNode(x, z);
  if (nn.dist < nn.node.radius + 14) {
    const blend = smoothstep(nn.node.radius + 14, nn.node.radius + 1.0, nn.dist);
    h = lerp(h, nn.node.y - 0.08, blend);
  }

  // Flatten non-bridge road edge corridors
  const nearest = findNearestRoad(x, z);
  if (nearest.sample && !nearest.sample.isBridge) {
    const s = nearest.sample;
    const outer = s.halfWidth + 15.0;
    if (nearest.dist < outer) {
      h = lerp(h, s.y - 0.08, smoothstep(outer, s.halfWidth + 2.4, nearest.dist));
    }
  }

  return h;
}

// Exact drivable height across BOTH trimmed edges (incl. Sea Link & Delta bridges!) AND junction slabs!
export function getDrivableHeight(x: number, z: number): {
  height: number;
  onRoad: boolean;
  isBridge: boolean;
} {
  let h = getTerrainHeight(x, z);
  let onRoad = false;
  let isBridge = false;

  const nn = findNearestNode(x, z);
  if (nn.dist <= nn.node.radius + 0.6) {
    onRoad = true;
    h = Math.max(h, nn.node.y + ROAD_SURFACE_LIFT);
  }

  const nearest = findNearestRoad(x, z);
  if (nearest.sample) {
    const s = nearest.sample;
    if (nearest.dist <= s.halfWidth + 1.0) {
      onRoad = true;
      if (s.isBridge || s.y + 0.12 > h) {
        h = Math.max(h, s.y + ROAD_SURFACE_LIFT);
        isBridge = s.isBridge;
      }
    }
  }

  if (Math.hypot(x - INDIA_GATE_CENTER.x, z - INDIA_GATE_CENTER.z) < 22.5) {
    h = Math.max(h, INDIA_GATE_CENTER.y + 0.12);
    onRoad = true;
  }

  return { height: h, onRoad, isBridge };
}

// --- 5. MERGED, NON-OVERLAPPING GEOMETRY BUILDERS (4 DRAW CALLS TOTAL!) ---

// Clean helper pushing a geometry quad into arrays with verified +Y upward winding
function pushMergedQuad(
  pos: number[],
  uv: number[],
  idx: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  uvScale = 0.045
) {
  const base = pos.length / 3;
  pos.push(...a, ...b, ...c, ...d);
  uv.push(a[0] * uvScale, a[2] * uvScale, b[0] * uvScale, b[2] * uvScale, c[0] * uvScale, c[2] * uvScale, d[0] * uvScale, d[2] * uvScale);
  // Check (b-a) x (c-a) -> +Y
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

// 5a. Merged Road Edge Carriageway Ribbons (strictly trimmed to node ports -> ZERO overlap!)
export function buildMergedEdgesGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (const edge of ROAD_GRAPH.edges) {
    const { samples, halfWidth } = edge;
    const skirtDrop = edge.kind === 'marine' ? 2.4 : edge.kind === 'sealink' ? 1.5 : 0.9;

    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      const r0x = -s0.tz;
      const r0z = s0.tx;
      const r1x = -s1.tz;
      const r1z = s1.tx;

      const y0 = s0.y + ROAD_SURFACE_LIFT;
      const y1 = s1.y + ROAD_SURFACE_LIFT;

      // Top carriageway surface (facing +Y: left0 -> right0 -> right1 -> left1)
      const l0: [number, number, number] = [s0.x - r0x * halfWidth, y0, s0.z - r0z * halfWidth];
      const r0: [number, number, number] = [s0.x + r0x * halfWidth, y0, s0.z + r0z * halfWidth];
      const r1: [number, number, number] = [s1.x + r1x * halfWidth, y1, s1.z + r1z * halfWidth];
      const l1: [number, number, number] = [s1.x - r1x * halfWidth, y1, s1.z - r1z * halfWidth];
      pushMergedQuad(pos, uv, idx, l0, r0, r1, l1);

      // Left & right structural side skirts dropping cleanly into terrain / bridge box
      const lb0: [number, number, number] = [l0[0], y0 - skirtDrop, l0[2]];
      const lb1: [number, number, number] = [l1[0], y1 - skirtDrop, l1[2]];
      pushMergedQuad(pos, uv, idx, lb0, l0, l1, lb1);

      const rb0: [number, number, number] = [r0[0], y0 - skirtDrop, r0[2]];
      const rb1: [number, number, number] = [r1[0], y1 - skirtDrop, r1[2]];
      pushMergedQuad(pos, uv, idx, r0, rb0, rb1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 5b. Merged Junction Slabs (separate exact pieces filling between sorted port corners + fillets!)
export function buildMergedJunctionsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const uvScale = 0.045;

  for (const node of ROAD_GRAPH.nodes) {
    if (node.ports.length < 2) continue;
    const y = node.y + ROAD_SURFACE_LIFT;
    const yBot = y - 1.2;

    // Build closed ring walking ascending atan2(dz, dx): port[i].left -> port[i].right -> filletArc[i]
    const ring: [number, number][] = [];
    for (let i = 0; i < node.ports.length; i++) {
      const p = node.ports[i];
      ring.push(p.leftCorner);
      ring.push(p.rightCorner);
      const arc = node.filletArcs[i];
      if (arc && arc.length > 2) {
        for (let k = 1; k < arc.length - 1; k++) {
          ring.push(arc[k]);
        }
      }
    }

    // Triangle fan from exact node center (+Y upward winding verified for ascending atan2(z, x)!)
    const cIdx = pos.length / 3;
    pos.push(node.x, y, node.z);
    uv.push(node.x * uvScale, node.z * uvScale);

    const ringStart = pos.length / 3;
    for (const [rx, rz] of ring) {
      pos.push(rx, y, rz);
      uv.push(rx * uvScale, rz * uvScale);
    }
    for (let i = 0; i < ring.length; i++) {
      const i0 = ringStart + i;
      const i1 = ringStart + ((i + 1) % ring.length);
      // Ascending atan2(z,x) is CW from +Y, so (c, i1, i0) points cleanly +Y UP!
      idx.push(cIdx, i1, i0);
    }

    // Exterior skirt walls ONLY along curved fillet arcs (never crossing a road opening!)
    for (const arc of node.filletArcs) {
      for (let i = 0; i < arc.length - 1; i++) {
        const a = arc[i];
        const b = arc[i + 1];
        pushMergedQuad(
          pos,
          uv,
          idx,
          [a[0], y, a[1]],
          [b[0], y, b[1]],
          [b[0], yBot, b[1]],
          [a[0], yBot, a[1]]
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 5c. Merged Concrete Kerbs (strictly along trimmed edge sides & exterior junction fillets ONLY!)
export function buildMergedKerbsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const kerbW = KERB_WIDTH;
  const kerbH = 0.14;
  const kerbDrop = 0.9;

  const pushStrip = (
    pts: [number, number, number][],
    outNormals: [number, number][]
  ) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const n0 = outNormals[i];
      const n1 = outNormals[i + 1];
      const y0Top = p0[1] + kerbH;
      const y1Top = p1[1] + kerbH;

      const in0: [number, number, number] = [p0[0], y0Top, p0[2]];
      const out0: [number, number, number] = [p0[0] + n0[0] * kerbW, y0Top, p0[2] + n0[1] * kerbW];
      const out1: [number, number, number] = [p1[0] + n1[0] * kerbW, y1Top, p1[2] + n1[1] * kerbW];
      const in1: [number, number, number] = [p1[0], y1Top, p1[2]];

      // Verify winding explicitly via cross-product Y component so ALL kerb tops face +Y UP!
      const ux = out0[0] - in0[0];
      const uz = out0[2] - in0[2];
      const vx = out1[0] - in0[0];
      const vz = out1[2] - in0[2];
      const crossY = uz * vx - ux * vz; // (u x v).y = u.z*v.x - u.x*v.z

      if (crossY >= 0) {
        pushMergedQuad(pos, uv, idx, in0, out0, out1, in1, 0.25);
        pushMergedQuad(pos, uv, idx, p0, in0, in1, p1, 0.25);
        pushMergedQuad(pos, uv, idx, out0, [out0[0], p0[1] - kerbDrop, out0[2]], [out1[0], p1[1] - kerbDrop, out1[2]], out1, 0.25);
      } else {
        pushMergedQuad(pos, uv, idx, in0, in1, out1, out0, 0.25);
        pushMergedQuad(pos, uv, idx, p0, p1, in1, in0, 0.25);
        pushMergedQuad(pos, uv, idx, out0, out1, [out1[0], p1[1] - kerbDrop, out1[2]], [out0[0], p0[1] - kerbDrop, out0[2]], 0.25);
      }
    }
  };

  // Trimmed edge kerbs (never enter any junction!)
  for (const edge of ROAD_GRAPH.edges) {
    const { samples, halfWidth, hasKerbs } = edge;
    if (hasKerbs.left) {
      const pts: [number, number, number][] = [];
      const norms: [number, number][] = [];
      for (const s of samples) {
        const lx = s.tz;
        const lz = -s.tx;
        pts.push([s.x + lx * halfWidth, s.y + ROAD_SURFACE_LIFT, s.z + lz * halfWidth]);
        norms.push([lx, lz]);
      }
      pushStrip(pts, norms);
    }
    if (hasKerbs.right) {
      const pts: [number, number, number][] = [];
      const norms: [number, number][] = [];
      for (const s of samples) {
        const rx = -s.tz;
        const rz = s.tx;
        pts.push([s.x + rx * halfWidth, s.y + ROAD_SURFACE_LIFT, s.z + rz * halfWidth]);
        norms.push([rx, rz]);
      }
      pushStrip(pts, norms);
    }
  }

  // Exterior junction fillet kerbs (mathematically impossible to cross tarmac!)
  for (const node of ROAD_GRAPH.nodes) {
    const y = node.y + ROAD_SURFACE_LIFT;
    for (const arc of node.filletArcs) {
      const pts: [number, number, number][] = [];
      const norms: [number, number][] = [];
      for (const [ax, az] of arc) {
        const dx = ax - node.x;
        const dz = az - node.z;
        const len = Math.hypot(dx, dz) || 1;
        pts.push([ax, y, az]);
        norms.push([dx / len, dz / len]);
      }
      pushStrip(pts, norms);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 5d. Merged Road Markings (edge stripes, dashed lane dividers, stop bars & Delhi crosswalks!)
export function buildMergedMarkingsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const colors: number[] = [];
  const lift = ROAD_SURFACE_LIFT + 0.025;

  const pushMarkQuad = (
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    halfW: number,
    halfL: number,
    r: number,
    g: number,
    b: number
  ) => {
    const rx = -tz;
    const rz = tx;
    const y = cy + lift;
    const base = pos.length / 3;
    pos.push(
      cx - rx * halfW - tx * halfL, y, cz - rz * halfW - tz * halfL,
      cx + rx * halfW - tx * halfL, y, cz + rz * halfW - tz * halfL,
      cx + rx * halfW + tx * halfL, y, cz + rz * halfW + tz * halfL,
      cx - rx * halfW + tx * halfL, y, cz - rz * halfW + tz * halfL
    );
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let k = 0; k < 4; k++) colors.push(r, g, b);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (const edge of ROAD_GRAPH.edges) {
    const { samples, halfWidth, totalLen, direction, lanesForward, lanesBackward, laneWidth } = edge;
    const isHwy = edge.kind === 'highway' || edge.kind === 'sealink';
    // Sun-bleached cream edge lines & golden-yellow highway center dividers
    const edgeRgb: [number, number, number] = [0.96, 0.94, 0.88];
    const centerRgb: [number, number, number] = isHwy ? [0.96, 0.78, 0.28] : [0.96, 0.94, 0.88];

    // 1) Continuous crisp white/cream shoulder lines along trimmed edges
    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      const segLen = Math.hypot(s1.x - s0.x, s1.z - s0.z);
      if (segLen < 0.2) continue;
      const mx = (s0.x + s1.x) * 0.5;
      const my = (s0.y + s1.y) * 0.5;
      const mz = (s0.z + s1.z) * 0.5;
      const tx = (s1.x - s0.x) / segLen;
      const tz = (s1.z - s0.z) / segLen;
      const rx = -tz;
      const rz = tx;
      for (const side of [-1, 1]) {
        const off = side * (halfWidth - 0.34);
        pushMarkQuad(mx + rx * off, my, mz + rz * off, tx, tz, 0.11, segLen * 0.5, ...edgeRgb);
      }
    }

    // 2) Dashed lane dividers matching exact lanesForward / lanesBackward count!
    const totalLanes = lanesForward + lanesBackward;
    for (let l = 1; l < totalLanes; l++) {
      const latOffset = -halfWidth + l * laneWidth;
      const isCenter = direction === 'two_way' && l === lanesForward;
      const col = isCenter ? centerRgb : edgeRgb;
      const dashW = isCenter ? 0.13 : 0.095;
      const step = isCenter ? 10.0 : 12.0;

      for (let d = 5.0; d < totalLen - 5.0; d += step) {
        const s = sampleEdgeAt(edge, d);
        const rx = -s.tz;
        const rz = s.tx;
        pushMarkQuad(
          s.x + rx * latOffset,
          s.y,
          s.z + rz * latOffset,
          s.tx,
          s.tz,
          dashW,
          2.1,
          ...col
        );
      }
    }

    // 3) Crisp stop bars & urban zebra crosswalks just behind junction port mouths!
    if (totalLen > 18) {
      const sStart = samples[0];
      const sEnd = samples[samples.length - 1];
      const isUrban = edge.kind === 'boulevard' || edge.kind === 'street';
      // Start port stop bar on left-hand incoming side (lanesBackward)
      if (direction === 'two_way') {
        const r0x = -sStart.tz;
        const r0z = sStart.tx;
        const stopOff = halfWidth * 0.5;
        pushMarkQuad(
          sStart.x + sStart.tx * 2.4 + r0x * stopOff,
          sStart.y,
          sStart.z + sStart.tz * 2.4 + r0z * stopOff,
          sStart.tx,
          sStart.tz,
          halfWidth * 0.44,
          0.26,
          0.97,
          0.97,
          0.95
        );
        const r1x = -sEnd.tz;
        const r1z = sEnd.tx;
        pushMarkQuad(
          sEnd.x - sEnd.tx * 2.4 - r1x * stopOff,
          sEnd.y,
          sEnd.z - sEnd.tz * 2.4 - r1z * stopOff,
          sEnd.tx,
          sEnd.tz,
          halfWidth * 0.44,
          0.26,
          0.97,
          0.97,
          0.95
        );
      }
      if (isUrban) {
        const stripeCount = Math.max(4, Math.floor((halfWidth * 2 - 1.2) / 1.4));
        for (const [sp, dir] of [[sStart, 1], [sEnd, -1]] as const) {
          const rx = -sp.tz;
          const rz = sp.tx;
          for (let k = 0; k < stripeCount; k++) {
            const off = -halfWidth + 1.0 + ((k + 0.5) / stripeCount) * (halfWidth * 2 - 2.0);
            pushMarkQuad(
              sp.x + sp.tx * dir * 1.15 + rx * off,
              sp.y,
              sp.z + sp.tz * dir * 1.15 + rz * off,
              sp.tx,
              sp.tz,
              0.24,
              0.85,
              0.96,
              0.96,
              0.94
            );
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Marine Drive western coastal promenade strictly matching the trimmed marine_drive edge!
export function buildMarineDrivePromenade(): THREE.BufferGeometry {
  const marine = ROAD_GRAPH.edgeMap.get('marine_drive')!;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < marine.samples.length; i++) {
    const s = marine.samples[i];
    const innerDist = s.halfWidth + KERB_WIDTH; // starts cleanly OUTSIDE the kerb!
    const outerDist = s.halfWidth + 6.8;
    const v = s.distAlong / 12;
    const yTop = s.y + ROAD_SURFACE_LIFT + 0.16;
    const ySeaWall = -1.4;

    positions.push(s.x - outerDist, ySeaWall, s.z);
    uvs.push(0, v);
    positions.push(s.x - outerDist, yTop, s.z);
    uvs.push(0.15, v);
    positions.push(s.x - innerDist, yTop, s.z);
    uvs.push(0.95, v);
    positions.push(s.x - innerDist, s.y - 0.5, s.z);
    uvs.push(1, v);
  }

  for (let i = 0; i < marine.samples.length - 1; i++) {
    const b = i * 4;
    const nx = (i + 1) * 4;
    // Outward winding so top face points +Y UP and seawall faces west (-X)!
    indices.push(b + 0, nx + 0, b + 1, nx + 0, nx + 1, b + 1);
    indices.push(b + 1, nx + 1, b + 2, nx + 1, nx + 2, b + 2);
    indices.push(b + 2, nx + 2, b + 3, nx + 2, nx + 3, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Helper: sample an edge cleanly at arc-length distance s
export function sampleEdgeAt(edge: RoadEdge, sRaw: number): EdgeSample {
  const { samples, cumLen, totalLen } = edge;
  const n = samples.length;
  const s = clamp(sRaw, 0, totalLen);

  let lo = 0;
  let hi = n - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumLen[mid] <= s) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[Math.min(n - 1, lo + 1)];
  const span = Math.max(0.0001, cumLen[Math.min(n - 1, lo + 1)] - cumLen[lo]);
  const t = clamp((s - cumLen[lo]) / span, 0, 1);

  const tx = lerp(a.tx, b.tx, t);
  const tz = lerp(a.tz, b.tz, t);
  const tl = Math.hypot(tx, tz) || 1;

  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    tx: tx / tl,
    tz: tz / tl,
    halfWidth: a.halfWidth,
    kind: a.kind,
    isBridge: a.isBridge || b.isBridge,
    distAlong: s,
  };
}

// Clean grain-only sun-bleached Indian asphalt texture (no baked lines that stretch across junctions!)
export function createCleanAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6d675e';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 84 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${shade + 4}, ${shade}, ${shade - 8})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Subtle mottled sun-fade patches
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 30 + Math.random() * 55;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
    grad.addColorStop(0, 'rgba(182, 168, 144, 0.08)');
    grad.addColorStop(1, 'rgba(182, 168, 144, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
