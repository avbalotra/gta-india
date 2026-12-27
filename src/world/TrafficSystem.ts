import { clamp, hash2, lerp } from './Biomes';
import {
  INDIA_GATE_CENTER,
  ROAD_GRAPH,
  ROAD_SURFACE_LIFT,
  getTerrainHeight,
  sampleEdgeAt,
} from './RoadGraph';
import type { RoadEdge, RoadNode } from './RoadGraph';

export type TrafficKind = 'auto' | 'truck' | 'car' | 'bike';

export interface TrafficVehicle {
  id: number;
  kind: TrafficKind;
  edgeId: string;
  s: number; // arc-length position along current edge
  dir: 1 | -1; // +1 from->to, -1 to->from
  crossingNode: RoadNode | null;
  crossStart: [number, number, number];
  crossEnd: [number, number, number];
  crossT: number;
  crossLen: number;
  nextEdgeId: string;
  nextDir: 1 | -1;
  baseLaneOffset: number; // signed LEFT offset from road centerline
  laneOffset: number;
  yieldTimer: number;
  yieldAmount: number;
  cruiseSpeed: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  fwdX: number;
  fwdZ: number;
  radius: number;
  halfLen: number;
  halfWidth: number;
  mass: number;
  hitCooldown: number;
  pushVx: number;
  pushVz: number;
  color: string;
  secondaryColor: string;
}

export interface StaticCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
}

// Legacy arc-length query helper mapped onto the connected main highway edges (used by RoadProps.tsx)
const MAIN_LOOP_EDGE_IDS = [
  'hwy_rajasthan_mumbai',
  'marine_drive',
  'hwy_konkan_south',
  'hwy_east_delta',
  'hwy_himalaya_pass',
  'hwy_punjab_delhi',
];

const MAIN_LOOP_TOTAL_LEN = MAIN_LOOP_EDGE_IDS.reduce(
  (sum, id) => sum + (ROAD_GRAPH.edgeMap.get(id)?.totalLen ?? 0),
  0
);

export function getMainHighwayLength(): number {
  return Math.max(1, MAIN_LOOP_TOTAL_LEN);
}

export function sampleRoadAtArcLength(
  roadId: string,
  sRaw: number,
  out: { x: number; y: number; z: number; tx: number; tz: number; halfWidth: number; pitch: number }
): void {
  if (roadId === 'main_highway') {
    let s = ((sRaw % MAIN_LOOP_TOTAL_LEN) + MAIN_LOOP_TOTAL_LEN) % MAIN_LOOP_TOTAL_LEN;
    for (const eid of MAIN_LOOP_EDGE_IDS) {
      const e = ROAD_GRAPH.edgeMap.get(eid)!;
      if (s <= e.totalLen) {
        const sp = sampleEdgeAt(e, s);
        const spAhead = sampleEdgeAt(e, Math.min(e.totalLen, s + 2.0));
        out.x = sp.x;
        out.y = sp.y;
        out.z = sp.z;
        out.tx = sp.tx;
        out.tz = sp.tz;
        out.halfWidth = sp.halfWidth;
        out.pitch = Math.atan2(spAhead.y - sp.y, 2.0);
        return;
      }
      s -= e.totalLen;
    }
  }
  const edge = ROAD_GRAPH.edgeMap.get(roadId) ?? ROAD_GRAPH.edges[0];
  const sp = sampleEdgeAt(edge, clamp(sRaw, 0, edge.totalLen));
  const spAhead = sampleEdgeAt(edge, Math.min(edge.totalLen, sRaw + 2.0));
  out.x = sp.x;
  out.y = sp.y;
  out.z = sp.z;
  out.tx = sp.tx;
  out.tz = sp.tz;
  out.halfWidth = sp.halfWidth;
  out.pitch = Math.atan2(spAhead.y - sp.y, 2.0);
}

const CAR_COLORS = ['#f8fafc', '#cbd5e1', '#e11d48', '#0284c7', '#0f766e', '#d97706', '#64748b'];
const TRUCK_CAB_COLORS = ['#2563eb', '#ea580c', '#dc2626', '#0284c7', '#d97706'];
const TRUCK_BODY_COLORS = ['#1d4ed8', '#f59e0b', '#059669', '#b91c1c', '#0e7490'];
const BIKE_COLORS = ['#dc2626', '#2563eb', '#1e293b', '#e2e8f0', '#ea580c'];

function getSpec(kind: TrafficKind, seed: number) {
  switch (kind) {
    case 'auto':
      return {
        baseSpeed: 10.2 + seed * 2.6,
        laneFrac: 0.56,
        halfLen: 1.55,
        halfWidth: 0.85,
        radius: 1.45,
        mass: 0.85,
        color: '#facc15',
        secondaryColor: '#15803d',
      };
    case 'truck':
      return {
        baseSpeed: 11.4 + seed * 3.0,
        laneFrac: 0.45,
        halfLen: 3.7,
        halfWidth: 1.25,
        radius: 2.55,
        mass: 4.5,
        color: TRUCK_CAB_COLORS[Math.floor(seed * TRUCK_CAB_COLORS.length) % TRUCK_CAB_COLORS.length],
        secondaryColor: TRUCK_BODY_COLORS[Math.floor(seed * 7) % TRUCK_BODY_COLORS.length],
      };
    case 'bike':
      return {
        baseSpeed: 13.8 + seed * 4.2,
        laneFrac: 0.78,
        halfLen: 1.05,
        halfWidth: 0.42,
        radius: 0.85,
        mass: 0.35,
        color: BIKE_COLORS[Math.floor(seed * BIKE_COLORS.length) % BIKE_COLORS.length],
        secondaryColor: '#334155',
      };
    case 'car':
    default:
      return {
        baseSpeed: 15.2 + seed * 5.2,
        laneFrac: 0.48,
        halfLen: 2.15,
        halfWidth: 0.96,
        radius: 1.75,
        mass: 1.35,
        color: CAR_COLORS[Math.floor(seed * CAR_COLORS.length) % CAR_COLORS.length],
        secondaryColor: '#1e293b',
      };
  }
}

function computeLeftOffset(edge: RoadEdge, laneFrac: number): number {
  if (edge.direction === 'one_way') {
    return lerp(edge.halfWidth - 1.2, -edge.halfWidth + 1.2, clamp(laneFrac * 0.65, 0, 1));
  }
  return clamp(edge.halfWidth * laneFrac, 1.1, edge.halfWidth - 0.75);
}

export const trafficVehicles: TrafficVehicle[] = [];
export const staticColliders: StaticCollider[] = [];

function applyEdgeTransform(v: TrafficVehicle) {
  const edge = ROAD_GRAPH.edgeMap.get(v.edgeId);
  if (!edge) return;
  const sp = sampleEdgeAt(edge, v.s);
  const dirX = sp.tx * v.dir;
  const dirZ = sp.tz * v.dir;
  const leftX = dirZ;
  const leftZ = -dirX;
  const maxLat = edge.halfWidth - 0.55;
  const off = clamp(v.laneOffset, -maxLat, maxLat);

  v.x = sp.x + leftX * off + v.pushVx;
  v.z = sp.z + leftZ * off + v.pushVz;
  v.y = sp.y + ROAD_SURFACE_LIFT;
  v.fwdX = dirX;
  v.fwdZ = dirZ;
  v.heading = Math.atan2(-dirX, -dirZ);

  const spAhead = sampleEdgeAt(edge, clamp(v.s + v.dir * 2.5, 0, edge.totalLen));
  v.pitch = Math.atan2(spAhead.y - sp.y, 2.5);
}

function chooseNextEdge(v: TrafficVehicle, node: RoadNode): { edge: RoadEdge; dir: 1 | -1 } | null {
  const candidates: { edge: RoadEdge; dir: 1 | -1; score: number }[] = [];
  for (const eid of node.edgeIds) {
    const e = ROAD_GRAPH.edgeMap.get(eid);
    if (!e) continue;
    let outDir: 1 | -1 | null = null;
    if (e.from === node.id) outDir = 1;
    else if (e.to === node.id && e.direction === 'two_way') outDir = -1;
    if (outDir === null) continue;

    // Avoid immediate U-turns unless no other valid exit exists
    const isUTurn = e.id === v.edgeId;
    const sp = sampleEdgeAt(e, outDir === 1 ? 0 : e.totalLen);
    const outX = sp.tx * outDir;
    const outZ = sp.tz * outDir;
    const align = outX * v.fwdX + outZ * v.fwdZ;
    // Favor forward-aligned continuing edges + gentle deterministic variety
    const jitter = (hash2(v.id * 31 + Math.floor(v.x), Math.floor(v.z) + candidates.length) - 0.5) * 0.45;
    const score = isUTurn ? -10 : align + jitter + (e.kind === 'sealink' ? 0.15 : 0);
    candidates.push({ edge: e, dir: outDir, score });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { edge: candidates[0].edge, dir: candidates[0].dir };
}

export function initTrafficSystem() {
  trafficVehicles.length = 0;

  let id = 1;
  const spawnOn = (
    edgeId: string,
    frac: number,
    dirRaw: 1 | -1,
    kind: TrafficKind,
    seed: number
  ) => {
    const edge = ROAD_GRAPH.edgeMap.get(edgeId);
    if (!edge) return;
    const dir: 1 | -1 = edge.direction === 'one_way' ? 1 : dirRaw;
    const spec = getSpec(kind, seed);
    const speedLimitMs = edge.speedLimitKmh / 3.6;
    const laneOffset = computeLeftOffset(edge, spec.laneFrac);

    const v: TrafficVehicle = {
      id: id++,
      kind,
      edgeId: edge.id,
      s: clamp(frac * edge.totalLen, 4, Math.max(4, edge.totalLen - 4)),
      dir,
      crossingNode: null,
      crossStart: [0, 0, 0],
      crossEnd: [0, 0, 0],
      crossT: 0,
      crossLen: 1,
      nextEdgeId: edge.id,
      nextDir: dir,
      baseLaneOffset: laneOffset,
      laneOffset,
      yieldTimer: 0,
      yieldAmount: 0,
      cruiseSpeed: Math.min(spec.baseSpeed, speedLimitMs),
      speed: Math.min(spec.baseSpeed, speedLimitMs),
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      pitch: 0,
      fwdX: 0,
      fwdZ: -1,
      radius: spec.radius,
      halfLen: spec.halfLen,
      halfWidth: spec.halfWidth,
      mass: spec.mass,
      hitCooldown: 0,
      pushVx: 0,
      pushVz: 0,
      color: spec.color,
      secondaryColor: spec.secondaryColor,
    };
    applyEdgeTransform(v);
    trafficVehicles.push(v);
  };

  // Distribute 38 iconic Indian vehicles smoothly across the connected ROAD_GRAPH!
  const roster: { edge: string; f: number; d: 1 | -1; k: TrafficKind }[] = [
    // Rajasthan -> Gujarat -> Mumbai
    { edge: 'hwy_rajasthan_mumbai', f: 0.14, d: 1, k: 'truck' },
    { edge: 'hwy_rajasthan_mumbai', f: 0.28, d: -1, k: 'car' },
    { edge: 'hwy_rajasthan_mumbai', f: 0.44, d: 1, k: 'auto' },
    { edge: 'hwy_rajasthan_mumbai', f: 0.62, d: -1, k: 'truck' },
    { edge: 'hwy_rajasthan_mumbai', f: 0.78, d: 1, k: 'car' },
    { edge: 'hwy_rajasthan_mumbai', f: 0.90, d: -1, k: 'bike' },
    // Mumbai Marine Drive + Drivable Sea Link!
    { edge: 'marine_drive', f: 0.35, d: 1, k: 'auto' },
    { edge: 'marine_drive', f: 0.72, d: -1, k: 'car' },
    { edge: 'mumbai_sealink', f: 0.32, d: 1, k: 'car' },
    { edge: 'mumbai_sealink', f: 0.68, d: -1, k: 'bike' },
    // Konkan -> Goa -> Kerala -> Kanyakumari
    { edge: 'hwy_konkan_south', f: 0.16, d: 1, k: 'truck' },
    { edge: 'hwy_konkan_south', f: 0.32, d: -1, k: 'auto' },
    { edge: 'hwy_konkan_south', f: 0.50, d: 1, k: 'car' },
    { edge: 'hwy_konkan_south', f: 0.68, d: -1, k: 'bike' },
    { edge: 'hwy_konkan_south', f: 0.85, d: 1, k: 'auto' },
    // East Coast -> Kolkata Delta -> Northeast -> Darjeeling
    { edge: 'hwy_east_delta', f: 0.10, d: 1, k: 'car' },
    { edge: 'hwy_east_delta', f: 0.22, d: -1, k: 'truck' },
    { edge: 'hwy_east_delta', f: 0.36, d: 1, k: 'auto' },
    { edge: 'hwy_east_delta', f: 0.50, d: -1, k: 'car' },
    { edge: 'hwy_east_delta', f: 0.64, d: 1, k: 'truck' },
    { edge: 'hwy_east_delta', f: 0.78, d: -1, k: 'bike' },
    { edge: 'hwy_east_delta', f: 0.91, d: 1, k: 'truck' },
    // Himalayan Pass -> Punjab
    { edge: 'hwy_himalaya_pass', f: 0.18, d: 1, k: 'truck' },
    { edge: 'hwy_himalaya_pass', f: 0.38, d: -1, k: 'car' },
    { edge: 'hwy_himalaya_pass', f: 0.58, d: 1, k: 'auto' },
    { edge: 'hwy_himalaya_pass', f: 0.78, d: -1, k: 'truck' },
    { edge: 'hwy_punjab_delhi', f: 0.5, d: 1, k: 'auto' },
    // Delhi Roundabout & Urban Grid
    { edge: 'ig_sw', f: 0.5, d: 1, k: 'auto' },
    { edge: 'ig_ne', f: 0.5, d: 1, k: 'car' },
    { edge: 'ig_es', f: 0.5, d: 1, k: 'bike' },
    { edge: 'delhi_north_spur', f: 0.45, d: -1, k: 'truck' },
    { edge: 'delhi_east_corridor', f: 0.55, d: 1, k: 'car' },
    { edge: 'delhi_blvd_s', f: 0.65, d: 1, k: 'auto' },
    { edge: 'delhi_cross_east', f: 0.5, d: -1, k: 'car' },
    // NH-44 Central Expressway
    { edge: 'central_expressway', f: 0.18, d: 1, k: 'truck' },
    { edge: 'central_expressway', f: 0.42, d: -1, k: 'car' },
    { edge: 'central_expressway', f: 0.66, d: 1, k: 'auto' },
    { edge: 'central_expressway', f: 0.86, d: -1, k: 'bike' },
  ];

  roster.forEach((r, i) => spawnOn(r.edge, r.f, r.d, r.k, hash2(i * 19 + 5, 41)));
  initStaticColliders();
}

function initStaticColliders() {
  staticColliders.length = 0;
  staticColliders.push(
    { id: 'india_gate_west_pier', x: INDIA_GATE_CENTER.x - 6.1, z: INDIA_GATE_CENTER.z, radius: 3.35 },
    { id: 'india_gate_east_pier', x: INDIA_GATE_CENTER.x + 6.1, z: INDIA_GATE_CENTER.z, radius: 3.35 },
    { id: 'cape_lighthouse', x: -18, z: 492, radius: 7.4 },
    { id: 'rajasthan_fort', x: -256, z: -202, radius: 14.5 }
  );
}

export function registerStaticCollider(collider: StaticCollider) {
  if (!staticColliders.some((c) => c.id === collider.id)) {
    staticColliders.push(collider);
  }
}

export function unregisterStaticCollidersByPrefix(prefix: string) {
  for (let i = staticColliders.length - 1; i >= 0; i--) {
    if (staticColliders[i].id.startsWith(prefix)) {
      staticColliders.splice(i, 1);
    }
  }
}

export function triggerTrafficHornYield(playerX: number, playerZ: number, playerFwdX: number, playerFwdZ: number) {
  for (let i = 0; i < trafficVehicles.length; i++) {
    const v = trafficVehicles[i];
    const dx = v.x - playerX;
    const dz = v.z - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 36) continue;
    const dot = (dx * playerFwdX + dz * playerFwdZ) / Math.max(dist, 0.01);
    if (dot > -0.15) {
      v.yieldTimer = 3.2;
      v.yieldAmount = v.kind === 'auto' ? 1.45 : v.kind === 'bike' ? 1.15 : v.kind === 'truck' ? 0.9 : 0.75;
    }
  }
}

export function stepTrafficSystem(dtRaw: number, playerX: number, playerZ: number) {
  const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);
  const count = trafficVehicles.length;
  if (count === 0) return;

  for (let i = 0; i < count; i++) {
    const v = trafficVehicles[i];
    if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - dt);

    v.pushVx *= Math.exp(-3.5 * dt);
    v.pushVz *= Math.exp(-3.5 * dt);

    if (v.yieldTimer > 0) {
      v.yieldTimer = Math.max(0, v.yieldTimer - dt);
    } else {
      v.yieldAmount = 0;
    }
    const desiredOffset = v.baseLaneOffset + v.yieldAmount;
    v.laneOffset = lerp(v.laneOffset, desiredOffset, clamp(dt * 3.8, 0, 1));

    let targetSpeed = v.cruiseSpeed;

    // Obstacle check: player car directly ahead
    {
      const pdx = playerX - v.x;
      const pdz = playerZ - v.z;
      const ahead = pdx * v.fwdX + pdz * v.fwdZ;
      if (ahead > 0 && ahead < 24) {
        const lateral = Math.abs(pdx * v.fwdZ - pdz * v.fwdX);
        if (lateral < v.halfWidth + 2.05) {
          const stopDist = v.halfLen + 4.4;
          targetSpeed = ahead < stopDist ? 0 : Math.min(targetSpeed, v.cruiseSpeed * ((ahead - stopDist) / (24 - stopDist)));
        }
      }
    }

    // Obstacle check: slower AI vehicle ahead in same lane
    for (let j = 0; j < count; j++) {
      if (i === j) continue;
      const other = trafficVehicles[j];
      const odx = other.x - v.x;
      const odz = other.z - v.z;
      if (odx * odx + odz * odz > 729) continue;
      const ahead = odx * v.fwdX + odz * v.fwdZ;
      if (ahead <= 0 || ahead > 24) continue;
      if (v.fwdX * other.fwdX + v.fwdZ * other.fwdZ < 0.45) continue;
      const lateral = Math.abs(odx * v.fwdZ - odz * v.fwdX);
      if (lateral < v.halfWidth + other.halfWidth + 0.7) {
        const stopDist = v.halfLen + other.halfLen + 3.4;
        targetSpeed = ahead < stopDist ? 0 : Math.min(targetSpeed, Math.min(other.speed, v.cruiseSpeed) * ((ahead - stopDist) / (24 - stopDist)));
      }
    }

    const accelRate = targetSpeed < v.speed ? 6.2 : 2.6;
    v.speed = lerp(v.speed, targetSpeed, clamp(dt * accelRate, 0, 1));

    // Smooth traversal across a junction slab onto the chosen outgoing edge!
    if (v.crossingNode) {
      v.crossT += (v.speed * dt) / Math.max(1, v.crossLen);
      const t = clamp(v.crossT, 0, 1);
      v.x = lerp(v.crossStart[0], v.crossEnd[0], t) + v.pushVx;
      v.y = lerp(v.crossStart[1], v.crossEnd[1], t);
      v.z = lerp(v.crossStart[2], v.crossEnd[2], t) + v.pushVz;
      const dx = v.crossEnd[0] - v.crossStart[0];
      const dz = v.crossEnd[2] - v.crossStart[2];
      const len = Math.hypot(dx, dz) || 1;
      v.fwdX = dx / len;
      v.fwdZ = dz / len;
      v.heading = Math.atan2(-v.fwdX, -v.fwdZ);
      v.pitch = 0;

      if (v.crossT >= 1) {
        v.crossingNode = null;
        v.edgeId = v.nextEdgeId;
        v.dir = v.nextDir;
        const nextEdge = ROAD_GRAPH.edgeMap.get(v.edgeId)!;
        v.s = v.dir === 1 ? 0 : nextEdge.totalLen;
        v.baseLaneOffset = computeLeftOffset(nextEdge, v.kind === 'bike' ? 0.78 : v.kind === 'auto' ? 0.56 : 0.48);
        v.laneOffset = v.baseLaneOffset;
        v.cruiseSpeed = Math.min(v.cruiseSpeed, nextEdge.speedLimitKmh / 3.6);
        applyEdgeTransform(v);
      }
      continue;
    }

    // Advance along current trimmed edge & smoothly transition through endpoint node!
    const edge = ROAD_GRAPH.edgeMap.get(v.edgeId)!;
    v.s += v.speed * v.dir * dt;

    const reachedEnd = v.dir === 1 ? v.s >= edge.totalLen : v.s <= 0;
    if (reachedEnd) {
      const nodeId = v.dir === 1 ? edge.to : edge.from;
      const node = ROAD_GRAPH.nodeMap.get(nodeId);
      if (node) {
        const pick = chooseNextEdge(v, node);
        if (pick) {
          const nextEdge = pick.edge;
          const nextDir = pick.dir;
          const nSp = sampleEdgeAt(nextEdge, nextDir === 1 ? 0 : nextEdge.totalLen);
          const nDirX = nSp.tx * nextDir;
          const nDirZ = nSp.tz * nextDir;
          const nLeftX = nDirZ;
          const nLeftZ = -nDirX;
          const nOff = computeLeftOffset(nextEdge, v.kind === 'bike' ? 0.78 : v.kind === 'auto' ? 0.56 : 0.48);

          v.crossingNode = node;
          v.crossStart = [v.x, node.y + ROAD_SURFACE_LIFT, v.z];
          v.crossEnd = [
            nSp.x + nLeftX * nOff,
            node.y + ROAD_SURFACE_LIFT,
            nSp.z + nLeftZ * nOff,
          ];
          v.crossLen = Math.max(1.0, Math.hypot(v.crossEnd[0] - v.crossStart[0], v.crossEnd[2] - v.crossStart[2]));
          v.crossT = 0;
          v.nextEdgeId = nextEdge.id;
          v.nextDir = nextDir;
          continue;
        }
      }
      v.s = clamp(v.s, 0, edge.totalLen);
    }

    applyEdgeTransform(v);

    const terr = getTerrainHeight(v.x, v.z);
    if (v.y < terr + 0.08 && Math.abs(terr - v.y) < 3.5) {
      v.y = terr + 0.14;
    }
  }
}

export interface CollisionResult {
  collided: boolean;
  pushX: number;
  pushZ: number;
  nx: number;
  nz: number;
  impactIntensity: number;
  speedScale: number;
}

export function resolvePlayerCollisions(
  px: number,
  pz: number,
  pVx: number,
  pVz: number,
  playerRadius = 1.65
): CollisionResult {
  let collided = false;
  let pushX = 0;
  let pushZ = 0;
  let hitNx = 0;
  let hitNz = 0;
  let maxIntensity = 0;
  let minSpeedScale = 1.0;

  for (let i = 0; i < trafficVehicles.length; i++) {
    const v = trafficVehicles[i];
    const dx = px - v.x;
    const dz = pz - v.z;
    const minDist = playerRadius + v.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) continue;

    const d = Math.sqrt(dSq) || 0.001;
    const nx = dx / d;
    const nz = dz / d;
    const overlap = minDist - d;

    const playerShare = v.mass / (v.mass + 1.4);
    pushX += nx * (overlap * (0.45 + 0.55 * playerShare) + 0.06);
    pushZ += nz * (overlap * (0.45 + 0.55 * playerShare) + 0.06);

    const recoil = clamp((1.6 / (v.mass + 0.5)) * 1.35, 0.2, 2.2);
    v.pushVx -= nx * recoil;
    v.pushVz -= nz * recoil;
    v.speed *= 0.45;
    v.hitCooldown = 0.65;

    const relSpeed = Math.hypot(pVx - v.fwdX * v.speed, pVz - v.fwdZ * v.speed);
    const intensity = clamp(relSpeed / 36, 0.18, 1.0);
    if (intensity > maxIntensity) {
      maxIntensity = intensity;
      hitNx = nx;
      hitNz = nz;
    }
    minSpeedScale = Math.min(minSpeedScale, v.kind === 'truck' ? 0.35 : v.kind === 'bike' ? 0.78 : 0.54);
    collided = true;
  }

  for (let i = 0; i < staticColliders.length; i++) {
    const c = staticColliders[i];
    const dx = px - c.x;
    const dz = pz - c.z;
    const minDist = playerRadius + c.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) continue;

    const d = Math.sqrt(dSq) || 0.001;
    const nx = dx / d;
    const nz = dz / d;
    const overlap = minDist - d;

    pushX += nx * (overlap + 0.08);
    pushZ += nz * (overlap + 0.08);

    const speed = Math.hypot(pVx, pVz);
    const intensity = clamp(speed / 30, 0.22, 1.0);
    if (intensity > maxIntensity) {
      maxIntensity = intensity;
      hitNx = nx;
      hitNz = nz;
    }
    minSpeedScale = Math.min(minSpeedScale, 0.32);
    collided = true;
  }

  return {
    collided,
    pushX,
    pushZ,
    nx: hitNx,
    nz: hitNz,
    impactIntensity: maxIntensity,
    speedScale: minSpeedScale,
  };
}

// Toll Plaza positioned cleanly along hwy_rajasthan_mumbai edge near (-158, -228)
export const TOLL_PLAZA_ARC = (() => {
  const edge = ROAD_GRAPH.edgeMap.get('hwy_rajasthan_mumbai')!;
  let bestS = 0;
  let bestDist = Infinity;
  for (let i = 0; i < edge.samples.length; i++) {
    const sm = edge.samples[i];
    const d = Math.hypot(sm.x + 158, sm.z + 228);
    if (d < bestDist) {
      bestDist = d;
      bestS = edge.cumLen[i];
    }
  }
  const sp = sampleEdgeAt(edge, bestS);
  const spAhead = sampleEdgeAt(edge, Math.min(edge.totalLen, bestS + 2));
  return {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    tx: sp.tx,
    tz: sp.tz,
    halfWidth: sp.halfWidth,
    pitch: Math.atan2(spAhead.y - sp.y, 2),
  };
})();
