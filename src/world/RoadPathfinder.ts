import { getActiveCity } from './ActiveCity';
import { ROAD_GRAPH, findNearestEdge, findNearestNode, sampleEdgeAt } from './RoadGraph';
import type { RoadEdge, RoadNode } from './RoadGraph';
import { buildDistrictChunks } from './PuneChunkSystem';
import { getShowcaseStreetLayout } from './PuneShowcaseLayout';

export interface RoadPathResult {
  points: [number, number][]; // world XZ polyline along real road edges & nodes
  nodeIds: string[];
  edgeIds: string[];
  totalDist: number;
  reachable: boolean;
}

export interface Occluder2D {
  x: number;
  z: number;
  hx: number;
  hz: number;
  cos: number; // Math.cos(rotY)
  sin: number; // Math.sin(rotY)
  r: number; // bounding circle radius for fast reject
}

// Fast Dijkstra shortest path on ROAD_GRAPH between any two world coordinates.
// Tries respecting one-way streets first when `respectOneWay` is true, falling back
// to undirected graph connectivity only if no legal one-way route exists.
function runDijkstra(startNode: RoadNode, goalNode: RoadNode, respectOneWay: boolean): RoadPathResult {
  if (startNode.id === goalNode.id) {
    return {
      points: [[startNode.x, startNode.z]],
      nodeIds: [startNode.id],
      edgeIds: [],
      totalDist: 0,
      reachable: true,
    };
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; edge: RoadEdge; dir: 1 | -1 }>();
  const visited = new Set<string>();
  const open: { id: string; d: number }[] = [{ id: startNode.id, d: 0 }];
  dist.set(startNode.id, 0);

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].d < open[bestIdx].d) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    if (cur.id === goalNode.id) break;

    const node = ROAD_GRAPH.nodeMap.get(cur.id);
    if (!node) continue;

    for (let i = 0; i < node.edgeIds.length; i++) {
      const edge = ROAD_GRAPH.edgeMap.get(node.edgeIds[i]);
      if (!edge) continue;
      let nextId: string | null = null;
      let dir: 1 | -1 = 1;
      if (edge.from === node.id) {
        nextId = edge.to;
        dir = 1;
      } else if (edge.to === node.id) {
        if (respectOneWay && edge.direction === 'one_way') continue;
        nextId = edge.from;
        dir = -1;
      }
      if (!nextId || visited.has(nextId)) continue;

      const nd = cur.d + edge.totalLen;
      if (nd < (dist.get(nextId) ?? Infinity)) {
        dist.set(nextId, nd);
        prev.set(nextId, { nodeId: cur.id, edge, dir });
        open.push({ id: nextId, d: nd });
      }
    }
  }

  if (!dist.has(goalNode.id)) {
    return { points: [], nodeIds: [], edgeIds: [], totalDist: Infinity, reachable: false };
  }

  const nodeIds: string[] = [];
  const edgeChain: { edge: RoadEdge; dir: 1 | -1 }[] = [];
  let curId = goalNode.id;
  while (curId !== startNode.id) {
    nodeIds.push(curId);
    const step = prev.get(curId)!;
    edgeChain.push({ edge: step.edge, dir: step.dir });
    curId = step.nodeId;
  }
  nodeIds.push(startNode.id);
  nodeIds.reverse();
  edgeChain.reverse();

  const points: [number, number][] = [];
  const edgeIds: string[] = [];
  for (const { edge, dir } of edgeChain) {
    edgeIds.push(edge.id);
    const stepCount = Math.max(2, Math.round(edge.totalLen / 10));
    for (let k = 0; k <= stepCount; k++) {
      const t = k / stepCount;
      const s = dir === 1 ? t * edge.totalLen : (1 - t) * edge.totalLen;
      const sp = sampleEdgeAt(edge, s);
      if (
        points.length === 0 ||
        Math.hypot(sp.x - points[points.length - 1][0], sp.z - points[points.length - 1][1]) > 2.5
      ) {
        points.push([sp.x, sp.z]);
      }
    }
  }

  return {
    points,
    nodeIds,
    edgeIds,
    totalDist: dist.get(goalNode.id) ?? 0,
    reachable: true,
  };
}

function nearestGraphNodeForPos(x: number, z: number): RoadNode {
  const ne = findNearestEdge(x, z);
  if (ne.dist < 22) {
    const fn = ROAD_GRAPH.nodeMap.get(ne.edge.from)!;
    const tn = ROAD_GRAPH.nodeMap.get(ne.edge.to)!;
    return Math.hypot(x - fn.x, z - fn.z) <= Math.hypot(x - tn.x, z - tn.z) ? fn : tn;
  }
  return findNearestNode(x, z).node;
}

export function findRoadPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  respectOneWay = true
): RoadPathResult {
  const sNode = nearestGraphNodeForPos(startX, startZ);
  const gNode = nearestGraphNodeForPos(goalX, goalZ);

  let result = runDijkstra(sNode, gNode, respectOneWay);
  if (!result.reachable && respectOneWay) {
    result = runDijkstra(sNode, gNode, false);
  }
  if (!result.reachable) {
    return {
      points: [[startX, startZ], [goalX, goalZ]],
      nodeIds: [sNode.id, gNode.id],
      edgeIds: [],
      totalDist: Math.hypot(goalX - startX, goalZ - startZ),
      reachable: false,
    };
  }
  const fullPoints: [number, number][] = [[startX, startZ], ...result.points, [goalX, goalZ]];
  return {
    ...result,
    points: fullPoints,
    totalDist: result.totalDist + Math.hypot(sNode.x - startX, sNode.z - startZ) + Math.hypot(goalX - gNode.x, goalZ - gNode.z),
  };
}

// --- 2D Line-of-Sight Occlusion against Pune buildings, compound towers & context blocks ---
const occluderCache = new Map<string, Occluder2D[]>();

export function getDistrictOccluders(): Occluder2D[] {
  const cityId = getActiveCity().id;
  const cached = occluderCache.get(cityId);
  if (cached) return cached;
  const list: Occluder2D[] = [];

  const showcase = getShowcaseStreetLayout();
  for (const b of showcase.buildings) {
    list.push({
      x: b.x,
      z: b.z,
      hx: b.width * 0.5,
      hz: b.depth * 0.5,
      cos: Math.cos(b.rotY),
      sin: Math.sin(b.rotY),
      r: 0.5 * Math.hypot(b.width, b.depth),
    });
  }
  for (const cp of showcase.compounds) {
    // Only the recessed society apartment block blocks sightlines (low wall lets roof glimpse over)
    const tx = cp.x - Math.sin(cp.rotY) * (cp.depth * 0.58);
    const tz = cp.z - Math.cos(cp.rotY) * (cp.depth * 0.58);
    const hx = (cp.width - 2.4) * 0.5;
    const hz = 5.25;
    list.push({
      x: tx,
      z: tz,
      hx,
      hz,
      cos: Math.cos(cp.rotY),
      sin: Math.sin(cp.rotY),
      r: Math.hypot(hx, hz),
    });
  }

  const chunks = buildDistrictChunks();
  for (const c of chunks) {
    for (const blk of c.placeholderBlocks) {
      list.push({
        x: blk.x,
        z: blk.z,
        hx: blk.sx * 0.5,
        hz: blk.sz * 0.5,
        cos: Math.cos(blk.rotY),
        sin: Math.sin(blk.rotY),
        r: 0.5 * Math.hypot(blk.sx, blk.sz),
      });
    }
  }

  occluderCache.set(cityId, list);
  return list;
}

// Segment vs oriented 2D box (slab method in box local space)
function segmentHitsOBB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  o: Occluder2D
): boolean {
  // Fast bounding-circle distance check from segment to box center
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const tProj = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((o.x - ax) * abx + (o.z - az) * abz) / lenSq)) : 0;
  const cx = ax + abx * tProj;
  const cz = az + abz * tProj;
  const dxC = cx - o.x;
  const dzC = cz - o.z;
  if (dxC * dxC + dzC * dzC > o.r * o.r) return false;

  // Transform segment endpoints into local box frame (inverse rotation by rotY)
  const lax = (ax - o.x) * o.cos - (az - o.z) * o.sin;
  const laz = (ax - o.x) * o.sin + (az - o.z) * o.cos;
  const lbx = (bx - o.x) * o.cos - (bz - o.z) * o.sin;
  const lbz = (bx - o.x) * o.sin + (bz - o.z) * o.cos;

  const dx = lbx - lax;
  const dz = lbz - laz;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-6) {
    if (lax < -o.hx || lax > o.hx) return false;
  } else {
    let t1 = (-o.hx - lax) / dx;
    let t2 = (o.hx - lax) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (laz < -o.hz || laz > o.hz) return false;
  } else {
    let t1 = (-o.hz - laz) / dz;
    let t2 = (o.hz - laz) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return true;
}

export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  maxRange = 95,
  occluders: Occluder2D[] = getDistrictOccluders()
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const distSq = dx * dx + dz * dz;
  if (distSq > maxRange * maxRange) return false;
  if (distSq < 4.0) return true;

  for (let i = 0; i < occluders.length; i++) {
    if (segmentHitsOBB(ax, az, bx, bz, occluders[i])) return false;
  }
  return true;
}
