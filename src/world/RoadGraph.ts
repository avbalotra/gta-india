import * as THREE from 'three';
import type { CityPack, RawOsmDataset } from '../cities/CityPack';
import { getActiveCity } from './ActiveCity';
import { clamp, getSmoothBaseHeight, lerp, smoothstep } from './Biomes';

export type RoadKind = 'arterial' | 'collector' | 'street';
export type RoadDirection = 'two_way' | 'one_way';
export type NodeKind = 'junction';

export interface EdgeSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  halfWidth: number;
  kind: RoadKind;
  isBridge: boolean;
  distAlong: number;
}

export interface JunctionPort {
  edgeId: string;
  end: 'start' | 'end';
  px: number;
  pz: number;
  outDx: number;
  outDz: number;
  angle: number;
  halfWidth: number;
  leftCorner: [number, number];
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
  filletArcs: [number, number][][];
}

export interface RoadEdge {
  id: string;
  osmWayId: number;
  name: string;
  from: string;
  to: string;
  kind: RoadKind;
  direction: RoadDirection;
  lanesForward: number;
  lanesBackward: number;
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

export interface SpeedBreakerDef {
  id: string;
  u: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  halfWidth: number;
  halfLen: number;
  height: number;
}

interface RoadSegmentRef {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  edgeId: string;
}

// Live ES module bindings rebuilt cleanly whenever the active CityPack swaps
export let OSM_ATTRIBUTION = getActiveCity().attribution;
export let ROAD_SURFACE_LIFT = getActiveCity().roads.surfaceLift;
export let KERB_WIDTH = getActiveCity().roads.kerbWidth;
export let FOOTPATH_WIDTH = getActiveCity().roads.footpathWidth;
export let SHOWCASE_EDGE_ID = getActiveCity().roads.showcaseEdgeId;
export let ROAD_GRAPH: RoadGraph = { nodes: [], edges: [], nodeMap: new Map(), edgeMap: new Map() };
export let SHOWCASE_EDGE: RoadEdge;
export let SHOWCASE_LENGTH = 0;
export let SPEED_BREAKERS: SpeedBreakerDef[] = [];
export let ALL_ROAD_SAMPLES: EdgeSample[] = [];

const CELL_SIZE = 28;
const SEG_CELL = 24;
let edgeGrid = new Map<string, EdgeSample[]>();
let segGrid = new Map<string, RoadSegmentRef[]>();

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

function buildPolylineSamples(pts: [number, number][], spacing: number): THREE.Vector3[] {
  const vecs = pts.map(([x, z]) => new THREE.Vector3(x, getSmoothBaseHeight(x, z), z));
  if (vecs.length === 2) {
    const len = Math.hypot(vecs[1].x - vecs[0].x, vecs[1].z - vecs[0].z);
    const count = Math.max(4, Math.round(len / spacing));
    const out: THREE.Vector3[] = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = lerp(vecs[0].x, vecs[1].x, t);
      const z = lerp(vecs[0].z, vecs[1].z, t);
      out.push(new THREE.Vector3(x, getSmoothBaseHeight(x, z), z));
    }
    return out;
  }
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
  const len = curve.getLength();
  const count = Math.max(6, Math.round(len / spacing));
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count);
    p.y = getSmoothBaseHeight(p.x, p.z);
    out.push(p);
  }
  return out;
}

function compileDataset(dataset: RawOsmDataset, showcaseId: string): RoadGraph {
  const nodeMap = new Map<string, RoadNode>();
  const nodes: RoadNode[] = dataset.nodes.map((rn) => {
    const node: RoadNode = {
      id: rn.id,
      x: rn.x,
      y: getSmoothBaseHeight(rn.x, rn.z),
      z: rn.z,
      kind: rn.kind,
      radius: 5.5,
      edgeIds: [],
      ports: [],
      filletArcs: [],
    };
    nodeMap.set(rn.id, node);
    return node;
  });

  const incidentMeta = new Map<
    string,
    { edgeId: string; end: 'start' | 'end'; halfWidth: number; dirX: number; dirZ: number }[]
  >();
  nodes.forEach((n) => incidentMeta.set(n.id, []));

  const rawEdgeCurves = new Map<string, THREE.Vector3[]>();
  const rawEdgeLens = new Map<string, number>();

  for (const def of dataset.edges) {
    const fromN = nodeMap.get(def.from)!;
    const toN = nodeMap.get(def.to)!;
    const totalLanes = def.lanesForward + def.lanesBackward;
    const halfWidth = totalLanes * def.laneWidth * 0.5;
    fromN.edgeIds.push(def.id);
    toN.edgeIds.push(def.id);

    const pts = buildPolylineSamples(def.points, def.id === showcaseId ? 3.5 : 5.0);
    rawEdgeCurves.set(def.id, pts);
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    rawEdgeLens.set(def.id, len);

    const sIdx = Math.min(2, pts.length - 1);
    const sd = Math.hypot(pts[sIdx].x - fromN.x, pts[sIdx].z - fromN.z) || 1;
    incidentMeta.get(def.from)!.push({
      edgeId: def.id,
      end: 'start',
      halfWidth,
      dirX: (pts[sIdx].x - fromN.x) / sd,
      dirZ: (pts[sIdx].z - fromN.z) / sd,
    });

    const eIdx = Math.max(0, pts.length - 3);
    const ed = Math.hypot(pts[eIdx].x - toN.x, pts[eIdx].z - toN.z) || 1;
    incidentMeta.get(def.to)!.push({
      edgeId: def.id,
      end: 'end',
      halfWidth,
      dirX: (pts[eIdx].x - toN.x) / ed,
      dirZ: (pts[eIdx].z - toN.z) / ed,
    });
  }

  for (const node of nodes) {
    const inc = incidentMeta.get(node.id)!;
    inc.sort((a, b) => Math.atan2(a.dirZ, a.dirX) - Math.atan2(b.dirZ, b.dirX));
    let maxHw = 2.8;
    for (const item of inc) maxHw = Math.max(maxHw, item.halfWidth);
    let r = maxHw + 1.6;

    if (inc.length >= 2) {
      for (let i = 0; i < inc.length; i++) {
        const a = inc[i];
        const b = inc[(i + 1) % inc.length];
        let dTheta = Math.atan2(b.dirZ, b.dirX) - Math.atan2(a.dirZ, a.dirX);
        if (dTheta <= 0) dTheta += Math.PI * 2;
        if (dTheta < Math.PI * 0.9 && dTheta > 0.35) {
          const sinHalf = Math.max(0.35, Math.sin(dTheta * 0.5));
          const needed = (a.halfWidth + b.halfWidth + 0.6) / (2 * sinHalf);
          r = Math.max(r, needed);
        }
      }
    }

    let cap = 15.0;
    for (const item of inc) {
      const eLen = rawEdgeLens.get(item.edgeId) ?? 40;
      cap = Math.min(cap, eLen * 0.4);
    }
    node.radius = clamp(r, 3.2, Math.max(3.2, cap));
  }

  const edges: RoadEdge[] = [];
  const edgeMap = new Map<string, RoadEdge>();

  for (const def of dataset.edges) {
    const fromN = nodeMap.get(def.from)!;
    const toN = nodeMap.get(def.to)!;
    const rawPts = rawEdgeCurves.get(def.id)!;
    const totalLanes = def.lanesForward + def.lanesBackward;
    const width = totalLanes * def.laneWidth;
    const halfWidth = width * 0.5;
    const rawLen = rawEdgeLens.get(def.id) ?? 20;

    const rStart = Math.min(fromN.radius, rawLen * 0.38);
    const rEnd = Math.min(toN.radius, rawLen * 0.38);

    let iStart = 0;
    while (
      iStart < rawPts.length - 2 &&
      Math.hypot(rawPts[iStart + 1].x - fromN.x, rawPts[iStart + 1].z - fromN.z) < rStart
    ) {
      iStart++;
    }
    const startPt = interpolateCircleExit(rawPts[iStart], rawPts[iStart + 1], fromN.x, fromN.z, rStart);

    let iEnd = rawPts.length - 1;
    while (
      iEnd > iStart + 1 &&
      Math.hypot(rawPts[iEnd - 1].x - toN.x, rawPts[iEnd - 1].z - toN.z) < rEnd
    ) {
      iEnd--;
    }
    const endPt = interpolateCircleExit(rawPts[iEnd], rawPts[iEnd - 1], toN.x, toN.z, rEnd);

    const trimmedPts: THREE.Vector3[] = [startPt, ...rawPts.slice(iStart + 1, iEnd), endPt];
    while (
      trimmedPts.length > 2 &&
      Math.hypot(trimmedPts[trimmedPts.length - 1].x - trimmedPts[trimmedPts.length - 2].x, trimmedPts[trimmedPts.length - 1].z - trimmedPts[trimmedPts.length - 2].z) < 1.0
    ) {
      trimmedPts.splice(trimmedPts.length - 2, 1);
    }
    while (
      trimmedPts.length > 2 &&
      Math.hypot(trimmedPts[1].x - trimmedPts[0].x, trimmedPts[1].z - trimmedPts[0].z) < 1.0
    ) {
      trimmedPts.splice(1, 1);
    }

    const n = trimmedPts.length;
    const cumLen: number[] = [0];
    for (let i = 1; i < n; i++) {
      cumLen.push(
        cumLen[i - 1] + Math.hypot(trimmedPts[i].x - trimmedPts[i - 1].x, trimmedPts[i].z - trimmedPts[i - 1].z)
      );
    }
    const totalLen = Math.max(0.01, cumLen[n - 1]);

    const samples: EdgeSample[] = [];
    for (let i = 0; i < n; i++) {
      const prev = trimmedPts[Math.max(0, i - 1)];
      const next = trimmedPts[Math.min(n - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const dLen = Math.hypot(dx, dz) || 1;
      const p = trimmedPts[i];
      const s = cumLen[i];
      const blendLen = Math.min(20, totalLen * 0.45);
      let y = p.y;
      if (s < blendLen) y = lerp(fromN.y, y, smoothstep(0, blendLen, s));
      if (totalLen - s < blendLen) y = lerp(toN.y, y, smoothstep(0, blendLen, totalLen - s));
      if (i === 0) y = fromN.y;
      if (i === n - 1) y = toN.y;

      samples.push({ x: p.x, y, z: p.z, tx: dx / dLen, tz: dz / dLen, halfWidth, kind: def.kind, isBridge: false, distAlong: s });
    }

    const edge: RoadEdge = {
      id: def.id,
      osmWayId: def.osmWayId,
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
      hasKerbs: { left: true, right: true },
      isBridge: false,
      samples,
      totalLen,
      cumLen,
    };
    edges.push(edge);
    edgeMap.set(def.id, edge);

    const s0 = samples[0];
    fromN.ports.push({
      edgeId: def.id,
      end: 'start',
      px: s0.x,
      pz: s0.z,
      outDx: s0.tx,
      outDz: s0.tz,
      angle: Math.atan2(s0.tz, s0.tx),
      halfWidth,
      leftCorner: [s0.x + s0.tz * halfWidth, s0.z - s0.tx * halfWidth],
      rightCorner: [s0.x - s0.tz * halfWidth, s0.z + s0.tx * halfWidth],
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
        const rA = Math.hypot(a[0] - node.x, a[1] - node.z);
        const rB = Math.hypot(b[0] - node.x, b[1] - node.z);
        const segs = Math.max(6, Math.round(sweep / 0.28));
        for (let tStep = 0; tStep <= segs; tStep++) {
          const t = tStep / segs;
          const ang = lerp(angA, angB, t);
          const rr = lerp(rA, rB, t);
          arc.push([node.x + Math.cos(ang) * rr, node.z + Math.sin(ang) * rr]);
        }
      } else {
        const midX = (a[0] + b[0]) * 0.5;
        const midZ = (a[1] + b[1]) * 0.5;
        const ctrlX = lerp(midX, node.x, 0.22);
        const ctrlZ = lerp(midZ, node.z, 0.22);
        for (let tStep = 0; tStep <= 5; tStep++) {
          const t = tStep / 5;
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
    isBridge: false,
    distAlong: s,
  };
}

export function rebuildRoadGraphForCity(pack: CityPack) {
  OSM_ATTRIBUTION = pack.attribution;
  ROAD_SURFACE_LIFT = pack.roads.surfaceLift;
  KERB_WIDTH = pack.roads.kerbWidth;
  FOOTPATH_WIDTH = pack.roads.footpathWidth;
  SHOWCASE_EDGE_ID = pack.roads.showcaseEdgeId;

  ROAD_GRAPH = compileDataset(pack.roads.graphData, pack.roads.showcaseEdgeId);
  SHOWCASE_EDGE = ROAD_GRAPH.edgeMap.get(SHOWCASE_EDGE_ID) ?? ROAD_GRAPH.edges[0];
  SHOWCASE_LENGTH = SHOWCASE_EDGE.totalLen;

  SPEED_BREAKERS = pack.roads.speedBreakerUs
    .filter((u) => u < SHOWCASE_LENGTH - 12)
    .map((u, idx) => {
      const s = sampleEdgeAt(SHOWCASE_EDGE, u);
      return {
        id: `sb_${idx}`,
        u,
        x: s.x,
        y: s.y + ROAD_SURFACE_LIFT,
        z: s.z,
        tx: s.tx,
        tz: s.tz,
        halfWidth: s.halfWidth - 0.08,
        halfLen: 1.25,
        height: 0.14,
      };
    });

  // Rebuild O(1) spatial hash grids
  ALL_ROAD_SAMPLES = [];
  edgeGrid = new Map();
  segGrid = new Map();

  for (const edge of ROAD_GRAPH.edges) {
    for (const s of edge.samples) {
      ALL_ROAD_SAMPLES.push(s);
      const cx = Math.floor(s.x / CELL_SIZE);
      const cz = Math.floor(s.z / CELL_SIZE);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = `${cx + dx},${cz + dz}`;
          let bucket = edgeGrid.get(key);
          if (!bucket) { bucket = []; edgeGrid.set(key, bucket); }
          bucket.push(s);
        }
      }
    }
    for (let i = 0; i < edge.samples.length - 1; i++) {
      const a = edge.samples[i];
      const b = edge.samples[i + 1];
      const ref: RoadSegmentRef = { ax: a.x, az: a.z, bx: b.x, bz: b.z, halfWidth: edge.halfWidth, edgeId: edge.id };
      const pad = edge.halfWidth + KERB_WIDTH + 6;
      const minCx = Math.floor((Math.min(a.x, b.x) - pad) / SEG_CELL);
      const maxCx = Math.floor((Math.max(a.x, b.x) + pad) / SEG_CELL);
      const minCz = Math.floor((Math.min(a.z, b.z) - pad) / SEG_CELL);
      const maxCz = Math.floor((Math.max(a.z, b.z) + pad) / SEG_CELL);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = `${cx},${cz}`;
          let bucket = segGrid.get(key);
          if (!bucket) { bucket = []; segGrid.set(key, bucket); }
          bucket.push(ref);
        }
      }
    }
  }
}

// Compile active city synchronously on module import (and rebuild whenever traveling!)
rebuildRoadGraphForCity(getActiveCity());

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

export function findNearestNode(x: number, z: number): { dist: number; node: RoadNode } {
  let bestD = Infinity;
  let best = ROAD_GRAPH.nodes[0];
  for (let i = 0; i < ROAD_GRAPH.nodes.length; i++) {
    const n = ROAD_GRAPH.nodes[i];
    const d = Math.hypot(x - n.x, z - n.z);
    if (d < bestD) { bestD = d; best = n; }
  }
  return { dist: bestD, node: best };
}

export function findNearestRoad(x: number, z: number): { dist: number; sample: EdgeSample | null } {
  const cx = Math.floor(x / CELL_SIZE);
  const cz = Math.floor(z / CELL_SIZE);
  const bucket = edgeGrid.get(`${cx},${cz}`);
  if (!bucket) return { dist: Infinity, sample: null };
  let bestDistSq = Infinity;
  let best: EdgeSample | null = null;
  for (let i = 0; i < bucket.length; i++) {
    const s = bucket[i];
    const dSq = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
    if (dSq < bestDistSq) { bestDistSq = dSq; best = s; }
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
      if (d < bestD) { bestD = d; best = edge; }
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
    if (dSq < bestDistSq) { bestDistSq = dSq; best = s; }
  }
  return best;
}

export function isClearOfRoadGraph(x: number, z: number, radius: number, pad = 0): boolean {
  for (let i = 0; i < ROAD_GRAPH.nodes.length; i++) {
    const n = ROAD_GRAPH.nodes[i];
    const minDist = n.radius + KERB_WIDTH + radius + pad;
    const dx = x - n.x;
    const dz = z - n.z;
    if (dx * dx + dz * dz < minDist * minDist) return false;
  }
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
        if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < minDist * minDist) return false;
      }
    }
  }
  return true;
}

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

export function getTerrainHeight(x: number, z: number): number {
  let h = getSmoothBaseHeight(x, z);
  const nn = findNearestNode(x, z);
  if (nn.dist < nn.node.radius + 10) {
    h = lerp(h, nn.node.y - 0.05, smoothstep(nn.node.radius + 10, nn.node.radius + 0.5, nn.dist));
  }
  const nearest = findNearestRoad(x, z);
  if (nearest.sample) {
    const s = nearest.sample;
    const outer = s.halfWidth + 9.0;
    if (nearest.dist < outer) {
      h = lerp(h, s.y - 0.05, smoothstep(outer, s.halfWidth + 1.5, nearest.dist));
    }
  }
  return h;
}

import { getFlyoverSurfaceAt } from './HighwayInfrastructure';

export function getDrivableHeight(x: number, z: number, currentY?: number): { height: number; onRoad: boolean; isBridge: boolean } {
  // Check elevated 6-lane flyover / cable-stayed river bridge deck first (lets player drive both OVER & UNDER!)
  const fly = getFlyoverSurfaceAt(x, z, currentY);
  if (fly) {
    return fly;
  }
  let h = getTerrainHeight(x, z);
  let onRoad = false;
  const nn = findNearestNode(x, z);
  if (nn.dist <= nn.node.radius + 0.4) {
    onRoad = true;
    h = Math.max(h, nn.node.y + ROAD_SURFACE_LIFT);
  }
  const nearest = findNearestRoad(x, z);
  if (nearest.sample && nearest.dist <= nearest.sample.halfWidth + 0.65) {
    onRoad = true;
    h = Math.max(h, nearest.sample.y + ROAD_SURFACE_LIFT);
  }
  if (onRoad) {
    for (let i = 0; i < SPEED_BREAKERS.length; i++) {
      const sb = SPEED_BREAKERS[i];
      const dx = x - sb.x;
      const dz = z - sb.z;
      const along = dx * sb.tx + dz * sb.tz;
      if (Math.abs(along) < sb.halfLen) {
        const lat = Math.abs(-dx * sb.tz + dz * sb.tx);
        if (lat < sb.halfWidth + 0.25) {
          const profile = Math.cos((along / sb.halfLen) * Math.PI * 0.5);
          h += profile * profile * sb.height;
        }
      }
    }
  }
  return { height: h, onRoad, isBridge: false };
}

function pushMergedQuad(
  pos: number[], uv: number[], idx: number[],
  a: [number, number, number], b: [number, number, number],
  c: [number, number, number], d: [number, number, number],
  uvScale = 0.055
) {
  const base = pos.length / 3;
  pos.push(...a, ...b, ...c, ...d);
  uv.push(a[0] * uvScale, a[2] * uvScale, b[0] * uvScale, b[2] * uvScale, c[0] * uvScale, c[2] * uvScale, d[0] * uvScale, d[2] * uvScale);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export function buildMergedEdgesGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const edge of ROAD_GRAPH.edges) {
    const { samples, halfWidth } = edge;
    const skirtDrop = 0.6;
    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      const r0x = -s0.tz, r0z = s0.tx;
      const r1x = -s1.tz, r1z = s1.tx;
      const y0 = s0.y + ROAD_SURFACE_LIFT;
      const y1 = s1.y + ROAD_SURFACE_LIFT;
      const l0: [number, number, number] = [s0.x - r0x * halfWidth, y0, s0.z - r0z * halfWidth];
      const r0: [number, number, number] = [s0.x + r0x * halfWidth, y0, s0.z + r0z * halfWidth];
      const r1: [number, number, number] = [s1.x + r1x * halfWidth, y1, s1.z + r1z * halfWidth];
      const l1: [number, number, number] = [s1.x - r1x * halfWidth, y1, s1.z - r1z * halfWidth];
      const ux = r0[0] - l0[0], uz = r0[2] - l0[2], vx = r1[0] - l0[0], vz = r1[2] - l0[2];
      if (uz * vx - ux * vz >= 0) pushMergedQuad(pos, uv, idx, l0, r0, r1, l1);
      else pushMergedQuad(pos, uv, idx, l0, l1, r1, r0);
      pushMergedQuad(pos, uv, idx, [l0[0], y0 - skirtDrop, l0[2]], l0, l1, [l1[0], y1 - skirtDrop, l1[2]]);
      pushMergedQuad(pos, uv, idx, r0, [r0[0], y0 - skirtDrop, r0[2]], [r1[0], y1 - skirtDrop, r1[2]], r1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildMergedJunctionsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const uvScale = 0.055;
  for (const node of ROAD_GRAPH.nodes) {
    if (node.ports.length < 2) continue;
    const y = node.y + ROAD_SURFACE_LIFT;
    const yBot = y - 0.8;
    const ring: [number, number][] = [];
    for (let i = 0; i < node.ports.length; i++) {
      const p = node.ports[i];
      ring.push(p.leftCorner, p.rightCorner);
      const arc = node.filletArcs[i];
      if (arc && arc.length > 2) for (let k = 1; k < arc.length - 1; k++) ring.push(arc[k]);
    }
    const cIdx = pos.length / 3;
    pos.push(node.x, y, node.z);
    uv.push(node.x * uvScale, node.z * uvScale);
    const ringStart = pos.length / 3;
    for (const [rx, rz] of ring) { pos.push(rx, y, rz); uv.push(rx * uvScale, rz * uvScale); }
    for (let i = 0; i < ring.length; i++) idx.push(cIdx, ringStart + ((i + 1) % ring.length), ringStart + i);
    for (const arc of node.filletArcs) {
      for (let i = 0; i < arc.length - 1; i++) {
        const a = arc[i], b = arc[i + 1];
        pushMergedQuad(pos, uv, idx, [a[0], y, a[1]], [b[0], y, b[1]], [b[0], yBot, b[1]], [a[0], yBot, a[1]]);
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

export function buildMergedKerbsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const colors: number[] = [];
  const idx: number[] = [];
  const kerbW = KERB_WIDTH;
  const kerbH = 0.16;
  const kerbDrop = 0.6;
  const useYellowBlack = getActiveCity().roads.showcaseYellowBlackKerb;

  const pushColoredQuad = (
    a: [number, number, number], b: [number, number, number],
    c: [number, number, number], d: [number, number, number],
    rgb: [number, number, number]
  ) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let k = 0; k < 4; k++) colors.push(rgb[0], rgb[1], rgb[2]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const pushStrip = (pts: [number, number, number][], outNormals: [number, number][], yb: boolean) => {
    let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      dist += Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      const stripe = Math.floor(dist / 2.6) % 2 === 0;
      const rgb: [number, number, number] = yb
        ? stripe ? [0.95, 0.78, 0.12] : [0.14, 0.14, 0.16]
        : stripe ? [0.84, 0.81, 0.74] : [0.22, 0.22, 0.24];
      const n0 = outNormals[i], n1 = outNormals[i + 1];
      const y0Top = p0[1] + kerbH, y1Top = p1[1] + kerbH;
      const in0: [number, number, number] = [p0[0], y0Top, p0[2]];
      const out0: [number, number, number] = [p0[0] + n0[0] * kerbW, y0Top, p0[2] + n0[1] * kerbW];
      const out1: [number, number, number] = [p1[0] + n1[0] * kerbW, y1Top, p1[2] + n1[1] * kerbW];
      const in1: [number, number, number] = [p1[0], y1Top, p1[2]];
      const ux = out0[0] - in0[0], uz = out0[2] - in0[2], vx = out1[0] - in0[0], vz = out1[2] - in0[2];
      if (uz * vx - ux * vz >= 0) {
        pushColoredQuad(in0, out0, out1, in1, rgb);
        pushColoredQuad(p0, in0, in1, p1, rgb);
        pushColoredQuad(out0, [out0[0], p0[1] - kerbDrop, out0[2]], [out1[0], p1[1] - kerbDrop, out1[2]], out1, rgb);
      } else {
        pushColoredQuad(in0, in1, out1, out0, rgb);
        pushColoredQuad(p0, p1, in1, in0, rgb);
        pushColoredQuad(out0, out1, [out1[0], p1[1] - kerbDrop, out1[2]], [out0[0], p0[1] - kerbDrop, out0[2]], rgb);
      }
    }
  };

  for (const edge of ROAD_GRAPH.edges) {
    const isSc = edge.id === SHOWCASE_EDGE_ID && useYellowBlack;
    const leftPts: [number, number, number][] = [];
    const leftNorms: [number, number][] = [];
    const rightPts: [number, number, number][] = [];
    const rightNorms: [number, number][] = [];
    for (const s of edge.samples) {
      const lx = s.tz, lz = -s.tx, rx = -s.tz, rz = s.tx;
      leftPts.push([s.x + lx * edge.halfWidth, s.y + ROAD_SURFACE_LIFT, s.z + lz * edge.halfWidth]);
      leftNorms.push([lx, lz]);
      rightPts.push([s.x + rx * edge.halfWidth, s.y + ROAD_SURFACE_LIFT, s.z + rz * edge.halfWidth]);
      rightNorms.push([rx, rz]);
    }
    pushStrip(leftPts, leftNorms, isSc);
    pushStrip(rightPts, rightNorms, isSc);
  }
  for (const node of ROAD_GRAPH.nodes) {
    const y = node.y + ROAD_SURFACE_LIFT;
    const isSc = node.edgeIds.includes(SHOWCASE_EDGE_ID) && useYellowBlack;
    for (const arc of node.filletArcs) {
      const pts: [number, number, number][] = [];
      const norms: [number, number][] = [];
      for (const [ax, az] of arc) {
        const dx = ax - node.x, dz = az - node.z, len = Math.hypot(dx, dz) || 1;
        pts.push([ax, y, az]);
        norms.push([dx / len, dz / len]);
      }
      pushStrip(pts, norms, isSc);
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

export function buildMergedMarkingsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const colors: number[] = [];
  const lift = ROAD_SURFACE_LIFT + 0.022;
  const pushMarkQuad = (
    cx: number, cy: number, cz: number, tx: number, tz: number,
    halfW: number, halfL: number, r: number, g: number, b: number
  ) => {
    const rx = -tz, rz = tx, y = cy + lift, base = pos.length / 3;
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
    const { samples, halfWidth, totalLen, direction, lanesForward, lanesBackward, laneWidth, kind } = edge;
    const edgeRgb: [number, number, number] = [0.95, 0.93, 0.87];
    const centerRgb: [number, number, number] = kind === 'arterial' ? [0.96, 0.78, 0.24] : edgeRgb;
    if (kind !== 'street') {
      for (let i = 0; i < samples.length - 1; i++) {
        const s0 = samples[i], s1 = samples[i + 1];
        const segLen = Math.hypot(s1.x - s0.x, s1.z - s0.z);
        if (segLen < 0.2) continue;
        const tx = (s1.x - s0.x) / segLen, tz = (s1.z - s0.z) / segLen, rx = -tz, rz = tx;
        const mx = (s0.x + s1.x) * 0.5, my = (s0.y + s1.y) * 0.5, mz = (s0.z + s1.z) * 0.5;
        for (const side of [-1, 1]) {
          const off = side * (halfWidth - 0.28);
          pushMarkQuad(mx + rx * off, my, mz + rz * off, tx, tz, 0.09, segLen * 0.5, ...edgeRgb);
        }
      }
    }
    const totalLanes = lanesForward + lanesBackward;
    for (let l = 1; l < totalLanes; l++) {
      const latOffset = -halfWidth + l * laneWidth;
      const isCenter = direction === 'two_way' && l === lanesForward;
      const col = isCenter ? centerRgb : edgeRgb;
      for (let d = 5.0; d < totalLen - 5.0; d += 8.5) {
        const s = sampleEdgeAt(edge, d);
        pushMarkQuad(s.x - s.tz * latOffset, s.y, s.z + s.tx * latOffset, s.tx, s.tz, 0.1, 1.85, ...col);
      }
    }
    if ((edge.id === SHOWCASE_EDGE_ID || kind === 'arterial') && totalLen > 20) {
      const stripeCount = Math.max(5, Math.floor((halfWidth * 2 - 1.0) / 1.15));
      for (const [sp, dir] of [[samples[0], 1], [samples[samples.length - 1], -1]] as const) {
        for (let k = 0; k < stripeCount; k++) {
          const off = -halfWidth + 0.8 + ((k + 0.5) / stripeCount) * (halfWidth * 2 - 1.6);
          pushMarkQuad(sp.x + sp.tx * dir * 1.45 - sp.tz * off, sp.y, sp.z + sp.tz * dir * 1.45 + sp.tx * off, sp.tx, sp.tz, 0.26, 1.15, 0.94, 0.93, 0.89);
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

export function buildShowcaseFootpathsGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const { samples, halfWidth } = SHOWCASE_EDGE;
  const inner = halfWidth + KERB_WIDTH;
  const outer = inner + FOOTPATH_WIDTH;
  const lift = ROAD_SURFACE_LIFT + 0.15;
  const drop = 0.5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i], s1 = samples[i + 1];
      const r0x = -s0.tz * side, r0z = s0.tx * side, r1x = -s1.tz * side, r1z = s1.tx * side;
      const y0 = s0.y + lift, y1 = s1.y + lift;
      const a: [number, number, number] = [s0.x + r0x * inner, y0, s0.z + r0z * inner];
      const b: [number, number, number] = [s0.x + r0x * outer, y0, s0.z + r0z * outer];
      const c: [number, number, number] = [s1.x + r1x * outer, y1, s1.z + r1z * outer];
      const d: [number, number, number] = [s1.x + r1x * inner, y1, s1.z + r1z * inner];
      const base = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      const u0 = s0.distAlong * 0.4, u1 = s1.distAlong * 0.4;
      uv.push(0, u0, FOOTPATH_WIDTH * 0.4, u0, FOOTPATH_WIDTH * 0.4, u1, 0, u1);
      if (side > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      const ob = pos.length / 3;
      pos.push(b[0], y0, b[2], b[0], y0 - drop, b[2], c[0], y1 - drop, c[2], c[0], y1, c[2]);
      uv.push(0, u0, 0.2, u0, 0.2, u1, 0, u1);
      if (side > 0) idx.push(ob, ob + 1, ob + 2, ob, ob + 2, ob + 3);
      else idx.push(ob, ob + 2, ob + 1, ob, ob + 3, ob + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function createCleanAsphaltTexture(baseHex = getActiveCity().roads.asphaltBaseColor): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const shade = 74 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${shade + 4}, ${shade + 1}, ${shade - 4}, 0.5)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createPaverTexture(
  baseHex = getActiveCity().roads.paverBaseColor,
  accentHex = getActiveCity().roads.paverAccentColor
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b837b';
  ctx.fillRect(0, 0, 256, 256);
  const cols = 8, rows = 12, cw = 256 / cols, ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = (r + c) % 3 === 0 ? accentHex : baseHex;
      ctx.fillRect(c * cw + off + 1.5, r * ch + 1.5, cw - 3, ch - 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
