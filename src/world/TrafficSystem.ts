import { getActiveCity } from './ActiveCity';
import { clamp, hash2, lerp } from './Biomes';
import {
  ROAD_GRAPH,
  ROAD_SURFACE_LIFT,
  SHOWCASE_EDGE_ID,
  getTerrainHeight,
  sampleEdgeAt,
} from './RoadGraph';
import type { RoadEdge, RoadNode } from './RoadGraph';
import { TRAFFIC_CONFIG } from './TrafficConfig';

export type TrafficKind = 'auto' | 'truck' | 'car' | 'bike' | 'bus';

export interface TrafficVehicle {
  id: number;
  active: boolean;
  kind: TrafficKind;
  edgeId: string;
  s: number; // arc-length position along current edge
  dir: 1 | -1; // +1 from->to, -1 to->from
  laneIndex: number; // 0 = leftmost lane in direction of travel
  crossingNode: RoadNode | null;
  crossStart: [number, number, number];
  crossCtrl: [number, number, number];
  crossEnd: [number, number, number];
  crossT: number;
  crossLen: number;
  // Cached exit choice while approaching a junction so vehicles never oscillate
  pendingNodeId: string | null;
  nextEdgeId: string;
  nextDir: 1 | -1;
  nextLaneIndex: number;
  baseLaneOffset: number; // signed LEFT offset from road centerline
  laneOffset: number;
  yieldTimer: number;
  yieldAmount: number;
  waitTime: number; // time waiting at junction stop line (priority tie-breaker!)
  stuckTime: number; // anti-jam watchdog timer
  braking: boolean;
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

// Fixed pre-allocated object pool (zero GC allocations during gameplay!)
export const trafficVehicles: TrafficVehicle[] = [];
export const staticColliders: StaticCollider[] = [];

// Live traffic stats for testing & soak verification
export const trafficStats = {
  activeCount: 0,
  spawns: 0,
  despawns: 0,
  junctionCrossings: 0,
  starvationReleases: 0,
  stuckRecycles: 0,
  maxWaitSec: 0,
};

let spawnTimer = 0;
let seedCounter = 1;
let initialized = false;

function nextRand(): number {
  seedCounter = (seedCounter + 1) | 0;
  return hash2(seedCounter * 19 + 7, seedCounter * 37 + 13);
}

// Exact Indian LEFT-HAND lane center offset along left axis (dirZ, -dirX)
function getLaneCountForDir(edge: RoadEdge, dir: 1 | -1): number {
  if (edge.direction === 'one_way') return Math.max(1, edge.lanesForward);
  return Math.max(1, dir === 1 ? edge.lanesForward : edge.lanesBackward);
}

function computeLeftOffsetForLane(edge: RoadEdge, dir: 1 | -1, laneIndex: number): number {
  const count = getLaneCountForDir(edge, dir);
  const idx = clamp(laneIndex, 0, count - 1);
  // Lane 0 is always the leftmost curb lane; higher indices step right toward centerline / far edge
  if (edge.direction === 'one_way') {
    return edge.halfWidth - (idx + 0.5) * edge.laneWidth;
  }
  return edge.halfWidth - (idx + 0.5) * edge.laneWidth;
}

function applyEdgeTransform(v: TrafficVehicle) {
  const edge = ROAD_GRAPH.edgeMap.get(v.edgeId);
  if (!edge) return;
  const sp = sampleEdgeAt(edge, clamp(v.s, 0, edge.totalLen));
  const dirX = sp.tx * v.dir;
  const dirZ = sp.tz * v.dir;
  const leftX = dirZ;
  const leftZ = -dirX;
  const maxLat = Math.max(0.2, edge.halfWidth - v.halfWidth - 0.15);
  const off = clamp(v.laneOffset, -maxLat, maxLat);

  v.x = sp.x + leftX * off + v.pushVx;
  v.z = sp.z + leftZ * off + v.pushVz;
  v.y = sp.y + ROAD_SURFACE_LIFT;
  v.fwdX = dirX;
  v.fwdZ = dirZ;
  v.heading = Math.atan2(-dirX, -dirZ);

  const look = TRAFFIC_CONFIG.cars.maxEdgeGradeLookahead;
  const spAhead = sampleEdgeAt(edge, clamp(v.s + v.dir * look, 0, edge.totalLen));
  v.pitch = Math.atan2(spAhead.y - sp.y, look);
}

function evalBezier(
  a: [number, number, number],
  c: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
    u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
    u * u * a[2] + 2 * u * t * c[2] + t * t * b[2],
  ];
}

function chooseNextEdge(
  v: TrafficVehicle,
  node: RoadNode
): { edge: RoadEdge; dir: 1 | -1; laneIndex: number } | null {
  const candidates: { edge: RoadEdge; dir: 1 | -1; score: number }[] = [];
  for (const eid of node.edgeIds) {
    const e = ROAD_GRAPH.edgeMap.get(eid);
    if (!e) continue;
    let outDir: 1 | -1 | null = null;
    if (e.from === node.id) outDir = 1;
    else if (e.to === node.id && e.direction === 'two_way') outDir = -1;
    if (outDir === null) continue;

    const isUTurn = e.id === v.edgeId;
    const sp = sampleEdgeAt(e, outDir === 1 ? 0 : e.totalLen);
    const outX = sp.tx * outDir;
    const outZ = sp.tz * outDir;
    const align = outX * v.fwdX + outZ * v.fwdZ;
    const jitter = (hash2(v.id * 31 + Math.floor(v.x), Math.floor(v.z) + candidates.length * 13) - 0.5) * 0.9;
    const kindBonus = e.kind === 'arterial' ? 0.18 : e.kind === 'collector' ? 0.08 : 0;
    const score = isUTurn ? -10 : align + jitter + kindBonus;
    candidates.push({ edge: e, dir: outDir, score });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0];
  const outLanes = getLaneCountForDir(chosen.edge, chosen.dir);
  const laneIndex = clamp(v.laneIndex, 0, outLanes - 1);
  return { edge: chosen.edge, dir: chosen.dir, laneIndex };
}

function isSpotClearForSpawn(x: number, z: number, minSpacing: number, playerX: number, playerZ: number): boolean {
  const pd = Math.hypot(x - playerX, z - playerZ);
  if (pd < TRAFFIC_CONFIG.viewSpawn.playerClearanceOnSpawn) return false;
  const minSq = minSpacing * minSpacing;
  for (let i = 0; i < trafficVehicles.length; i++) {
    const o = trafficVehicles[i];
    if (!o.active) continue;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  return true;
}

function isInsidePlayerViewCone(
  x: number,
  z: number,
  playerX: number,
  playerZ: number,
  playerFwdX: number,
  playerFwdZ: number
): boolean {
  const dx = x - playerX;
  const dz = z - playerZ;
  const d = Math.hypot(dx, dz) || 1;
  if (d < 32) return true;
  const dot = (dx * playerFwdX + dz * playerFwdZ) / d;
  return dot > TRAFFIC_CONFIG.viewSpawn.viewConeDotThreshold;
}

function activateCarOnEdge(v: TrafficVehicle, edge: RoadEdge, s: number, dirRaw: 1 | -1, laneIdx?: number): boolean {
  const cfg = TRAFFIC_CONFIG.cars;
  const mix = getActiveCity().trafficMix;
  const dir: 1 | -1 = edge.direction === 'one_way' ? 1 : dirRaw;
  const count = getLaneCountForDir(edge, dir);
  const lane = laneIdx !== undefined ? clamp(laneIdx, 0, count - 1) : Math.floor(nextRand() * count);
  const off = computeLeftOffsetForLane(edge, dir, lane);

  const seed = nextRand();
  v.active = true;
  v.kind = 'car';
  v.edgeId = edge.id;
  v.s = clamp(s, 3, Math.max(3, edge.totalLen - 3));
  v.dir = dir;
  v.laneIndex = lane;
  v.crossingNode = null;
  v.crossT = 0;
  v.pendingNodeId = null;
  v.nextEdgeId = edge.id;
  v.nextDir = dir;
  v.nextLaneIndex = lane;
  v.baseLaneOffset = off;
  v.laneOffset = off;
  v.yieldTimer = 0;
  v.yieldAmount = 0;
  v.waitTime = 0;
  v.stuckTime = 0;
  v.braking = false;
  v.pushVx = 0;
  v.pushVz = 0;
  v.hitCooldown = 0;
  const edgeLimit = edge.speedLimitKmh / 3.6;
  v.cruiseSpeed = Math.min(edgeLimit, lerp(mix.cruiseSpeedMinMs, mix.cruiseSpeedMaxMs, seed));
  v.speed = v.cruiseSpeed * 0.65;
  v.color = mix.colors[Math.floor(seed * mix.colors.length) % mix.colors.length];
  v.secondaryColor = mix.secondaryRoofColor && v.color === '#facc15' ? mix.secondaryRoofColor : v.color;
  v.halfLen = cfg.halfLen;
  v.halfWidth = cfg.halfWidth;
  v.radius = cfg.radius;
  v.mass = cfg.mass;
  applyEdgeTransform(v);
  return true;
}

function createPooledCarSlot(id: number): TrafficVehicle {
  const cfg = TRAFFIC_CONFIG.cars;
  return {
    id,
    active: false,
    kind: 'car',
    edgeId: SHOWCASE_EDGE_ID,
    s: 0,
    dir: 1,
    laneIndex: 0,
    crossingNode: null,
    crossStart: [0, 0, 0],
    crossCtrl: [0, 0, 0],
    crossEnd: [0, 0, 0],
    crossT: 0,
    crossLen: 1,
    pendingNodeId: null,
    nextEdgeId: SHOWCASE_EDGE_ID,
    nextDir: 1,
    nextLaneIndex: 0,
    baseLaneOffset: 0,
    laneOffset: 0,
    yieldTimer: 0,
    yieldAmount: 0,
    waitTime: 0,
    stuckTime: 0,
    braking: false,
    cruiseSpeed: cfg.cruiseSpeedMinMs,
    speed: 0,
    x: 0,
    y: -100,
    z: 0,
    heading: 0,
    pitch: 0,
    fwdX: 0,
    fwdZ: -1,
    radius: cfg.radius,
    halfLen: cfg.halfLen,
    halfWidth: cfg.halfWidth,
    mass: cfg.mass,
    hitCooldown: 0,
    pushVx: 0,
    pushVz: 0,
    color: cfg.colors[id % cfg.colors.length],
    secondaryColor: '#1e293b',
  };
}

// Refreshed dynamically on every initTrafficSystem() so city swaps work cleanly
let spawnableEdges: RoadEdge[] = [];

export function initTrafficSystem(playerX = getActiveCity().spawn.x, playerZ = getActiveCity().spawn.z) {
  spawnableEdges = ROAD_GRAPH.edges.filter((e) => e.totalLen >= 28);
  trafficVehicles.length = 0;
  trafficStats.activeCount = 0;
  trafficStats.spawns = 0;
  trafficStats.despawns = 0;
  trafficStats.junctionCrossings = 0;
  trafficStats.starvationReleases = 0;
  trafficStats.stuckRecycles = 0;
  trafficStats.maxWaitSec = 0;
  spawnTimer = 0;
  seedCounter = 1;
  initialized = true;

  const poolSize = getActiveCity().trafficMix.carPoolSize;
  for (let i = 0; i < poolSize; i++) {
    trafficVehicles.push(createPooledCarSlot(i + 1));
  }

  let slot = 0;
  // Seed the 200 m showcase street with lively multi-lane one-way cars from frame 1
  const showcaseEdge = ROAD_GRAPH.edgeMap.get(SHOWCASE_EDGE_ID);
  if (showcaseEdge) {
    const seeds: { f: number; lane: number }[] = [
      { f: 0.22, lane: 0 },
      { f: 0.44, lane: 1 },
      { f: 0.68, lane: 0 },
      { f: 0.86, lane: 1 },
    ];
    for (const sd of seeds) {
      if (slot >= poolSize) break;
      const v = trafficVehicles[slot];
      activateCarOnEdge(v, showcaseEdge, sd.f * showcaseEdge.totalLen, 1, sd.lane);
      if (isSpotClearForSpawn(v.x, v.z, TRAFFIC_CONFIG.viewSpawn.initialMinSpacing, playerX, playerZ)) {
        slot++;
      } else {
        v.active = false;
      }
    }
  }

  // Populate remaining pooled car slots cleanly across the surrounding Pune OSM streets
  const sorted = spawnableEdges
    .filter((e) => e.id !== SHOWCASE_EDGE_ID)
    .slice()
    .sort((a, b) => b.totalLen - a.totalLen);

  for (let i = 0; i < sorted.length && slot < poolSize; i++) {
    const e = sorted[i];
    const dir: 1 | -1 = e.direction === 'one_way' ? 1 : i % 2 === 0 ? 1 : -1;
    const s = lerp(0.2, 0.8, nextRand()) * e.totalLen;
    const v = trafficVehicles[slot];
    activateCarOnEdge(v, e, s, dir);
    if (isSpotClearForSpawn(v.x, v.z, TRAFFIC_CONFIG.viewSpawn.initialMinSpacing, playerX, playerZ)) {
      slot++;
      trafficStats.spawns++;
    } else {
      v.active = false;
    }
  }

  trafficStats.activeCount = slot;
  staticColliders.length = 0;
}

// Compute IDM longitudinal acceleration given leader gap `gapMeters` and `leaderSpeed`
function computeIdmAccel(
  speed: number,
  desiredSpeed: number,
  gapMeters: number,
  leaderSpeed: number
): number {
  const cfg = TRAFFIC_CONFIG.cars;
  const v0 = Math.max(1.0, desiredSpeed);
  const freeTerm = 1 - Math.pow(speed / v0, 4);
  if (!Number.isFinite(gapMeters)) {
    return clamp(cfg.maxAccel * freeTerm, -cfg.emergencyDecel, cfg.maxAccel);
  }
  const dv = speed - leaderSpeed;
  const sStar =
    cfg.minGapMeters +
    Math.max(0, speed * cfg.timeHeadwaySec + (speed * dv) / (2 * Math.sqrt(cfg.maxAccel * cfg.comfortDecel)));
  const s = Math.max(0.35, gapMeters);
  const interactTerm = (sStar / s) * (sStar / s);
  return clamp(cfg.maxAccel * (freeTerm - interactTerm), -cfg.emergencyDecel, cfg.maxAccel);
}

// Check if target junction & entry lane are clear enough for car `v` to enter without deadlocking
function evaluateJunctionClearance(
  v: TrafficVehicle,
  node: RoadNode,
  nextEdge: RoadEdge,
  nextDir: 1 | -1,
  nextLaneIndex: number
): { canEnter: boolean; forcedByWait: boolean } {
  const cfg = TRAFFIC_CONFIG.cars;

  // 1) Never block the junction box if a stopped/slow car is still sitting right at the entry of nextEdge
  for (let i = 0; i < trafficVehicles.length; i++) {
    const o = trafficVehicles[i];
    if (!o.active || o.id === v.id) continue;
    if (o.edgeId === nextEdge.id && o.dir === nextDir && !o.crossingNode && o.laneIndex === nextLaneIndex) {
      const distFromEntry = nextDir === 1 ? o.s : nextEdge.totalLen - o.s;
      if (distFromEntry < cfg.entryLaneClearanceMeters) {
        return { canEnter: false, forcedByWait: false };
      }
    }
  }

  // 2) Exclusive junction occupancy for compact Pune intersections + priority tie-breaking for waiting cars
  let hardOverlap = false;
  let conflictInside = false;
  let higherPriorityWaiting = false;

  for (let i = 0; i < trafficVehicles.length; i++) {
    const o = trafficVehicles[i];
    if (!o.active || o.id === v.id) continue;

    if (o.crossingNode && o.crossingNode.id === node.id) {
      const dToNose = Math.hypot(o.x - v.x, o.z - v.z);
      const dToNode = Math.hypot(o.x - node.x, o.z - node.z);
      if (dToNose < 6.2 || dToNode < node.radius + 1.2) hardOverlap = true;
      if (o.crossT < 0.88 || dToNose < cfg.junctionConflictRadiusMeters + 1.8) {
        conflictInside = true;
      }
    } else if (o.pendingNodeId === node.id && o.waitTime > v.waitTime + 0.2 && o.speed < 1.2) {
      higherPriorityWaiting = true;
    }
  }

  // Starvation breaker: after waiting junctionMaxWaitSec, proceed cleanly once node center is clear
  if (v.waitTime >= cfg.junctionMaxWaitSec) {
    if (!hardOverlap) {
      return { canEnter: true, forcedByWait: true };
    }
    return { canEnter: false, forcedByWait: false };
  }

  if (conflictInside || higherPriorityWaiting) {
    return { canEnter: false, forcedByWait: false };
  }
  return { canEnter: true, forcedByWait: false };
}

function trySpawnOutOfView(
  v: TrafficVehicle,
  playerX: number,
  playerZ: number,
  playerFwdX: number,
  playerFwdZ: number
): boolean {
  const vs = TRAFFIC_CONFIG.viewSpawn;
  // Pass 1: strictly outside player's forward view cone; Pass 2: fallback distant edge
  for (let pass = 0; pass < 2; pass++) {
    for (let t = 0; t < vs.edgeCandidateTries; t++) {
      const edge = spawnableEdges[Math.floor(nextRand() * spawnableEdges.length)];
      if (!edge) continue;
      const frac = 0.18 + nextRand() * 0.64;
      const s = frac * edge.totalLen;
      const sp = sampleEdgeAt(edge, s);
      const d = Math.hypot(sp.x - playerX, sp.z - playerZ);
      if (d < vs.spawnMinDist || d > vs.spawnMaxDist) continue;
      if (pass === 0 && isInsidePlayerViewCone(sp.x, sp.z, playerX, playerZ, playerFwdX, playerFwdZ)) {
        continue;
      }
      const dir: 1 | -1 = edge.direction === 'one_way' ? 1 : nextRand() > 0.5 ? 1 : -1;
      const laneCount = getLaneCountForDir(edge, dir);
      const lane = Math.floor(nextRand() * laneCount);
      const off = computeLeftOffsetForLane(edge, dir, lane);
      const sx = sp.x + sp.tz * dir * off;
      const sz = sp.z - sp.tx * dir * off;
      if (!isSpotClearForSpawn(sx, sz, vs.initialMinSpacing, playerX, playerZ)) continue;

      activateCarOnEdge(v, edge, s, dir, lane);
      trafficStats.spawns++;
      return true;
    }
  }
  return false;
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

export function triggerTrafficHornYield(
  playerX: number,
  playerZ: number,
  playerFwdX: number,
  playerFwdZ: number
) {
  const cfg = TRAFFIC_CONFIG.cars;
  for (let i = 0; i < trafficVehicles.length; i++) {
    const v = trafficVehicles[i];
    if (!v.active) continue;
    const dx = v.x - playerX;
    const dz = v.z - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist > cfg.hornYieldRadiusMeters) continue;
    const dot = (dx * playerFwdX + dz * playerFwdZ) / Math.max(dist, 0.01);
    if (dot > -0.15) {
      v.yieldTimer = cfg.hornYieldDurationSec;
      v.yieldAmount = cfg.hornYieldAmountMeters;
    }
  }
}

export function stepTrafficSystem(
  dtRaw: number,
  playerX: number,
  playerZ: number,
  playerHeading = 0
) {
  if (!initialized) initTrafficSystem(playerX, playerZ);
  const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);
  const cfg = TRAFFIC_CONFIG.cars;
  const vs = TRAFFIC_CONFIG.viewSpawn;
  const playerFwdX = -Math.sin(playerHeading);
  const playerFwdZ = -Math.cos(playerHeading);

  // Periodically despawn out-of-view distant cars & refill pool out of view
  spawnTimer += dt;
  if (spawnTimer >= vs.spawnCheckIntervalSec) {
    spawnTimer = 0;
    let activeCount = 0;
    for (let i = 0; i < trafficVehicles.length; i++) {
      const v = trafficVehicles[i];
      if (!v.active) continue;
      const d = Math.hypot(v.x - playerX, v.z - playerZ);
      const inView = isInsidePlayerViewCone(v.x, v.z, playerX, playerZ, playerFwdX, playerFwdZ);
      if (d > vs.despawnHardDist || (d > vs.despawnDist && !inView)) {
        v.active = false;
        trafficStats.despawns++;
      } else {
        activeCount++;
      }
    }
    let spawnedThisTick = 0;
    for (let i = 0; i < trafficVehicles.length && activeCount < getActiveCity().trafficMix.carPoolSize && spawnedThisTick < vs.maxSpawnsPerTick; i++) {
      const v = trafficVehicles[i];
      if (v.active) continue;
      if (trySpawnOutOfView(v, playerX, playerZ, playerFwdX, playerFwdZ)) {
        activeCount++;
        spawnedThisTick++;
      }
    }
    trafficStats.activeCount = activeCount;
  }

  // Step every active car in the pool
  for (let i = 0; i < trafficVehicles.length; i++) {
    const v = trafficVehicles[i];
    if (!v.active) continue;

    if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - dt);
    v.pushVx *= Math.exp(-3.8 * dt);
    v.pushVz *= Math.exp(-3.8 * dt);

    if (v.yieldTimer > 0) {
      v.yieldTimer = Math.max(0, v.yieldTimer - dt);
    } else {
      v.yieldAmount = 0;
    }
    v.laneOffset = lerp(v.laneOffset, v.baseLaneOffset + v.yieldAmount, clamp(dt * cfg.laneLateralLerpRate, 0, 1));

    // --- 1) Find nearest obstacle ahead in our lane (player + other cars) ---
    let bestGap = Infinity;
    let leaderSpeed = v.cruiseSpeed;
    let blockedByPlayer = false;

    {
      const pdx = playerX - v.x;
      const pdz = playerZ - v.z;
      const ahead = pdx * v.fwdX + pdz * v.fwdZ;
      if (ahead > 0 && ahead < 30) {
        const lateral = Math.abs(pdx * v.fwdZ - pdz * v.fwdX);
        if (lateral < v.halfWidth + 1.55) {
          const gap = ahead - (v.halfLen + 2.3 + (cfg.playerSafeGapMeters - cfg.minGapMeters));
          if (gap < bestGap) {
            bestGap = gap;
            leaderSpeed = 0;
            blockedByPlayer = true;
          }
        }
      }
    }

    for (let j = 0; j < trafficVehicles.length; j++) {
      if (i === j) continue;
      const o = trafficVehicles[j];
      if (!o.active) continue;
      const odx = o.x - v.x;
      const odz = o.z - v.z;
      if (odx * odx + odz * odz > 900) continue;
      const ahead = odx * v.fwdX + odz * v.fwdZ;
      if (ahead <= 0 || ahead > 30) continue;
      // Ignore opposing oncoming traffic unless physically overlapping our corridor
      const headingAlign = v.fwdX * o.fwdX + v.fwdZ * o.fwdZ;
      if (headingAlign < 0.35 && Math.abs(odx * v.fwdZ - odz * v.fwdX) > 1.35) continue;
      const lateral = Math.abs(odx * v.fwdZ - odz * v.fwdX);
      if (lateral > cfg.lateralMatchMeters) continue;

      const gap = ahead - (v.halfLen + o.halfLen);
      if (gap < bestGap) {
        bestGap = gap;
        leaderSpeed = o.speed * Math.max(0, headingAlign);
      }
    }

    // --- 2) Currently crossing a junction along a smooth quadratic Bezier ---
    if (v.crossingNode) {
      const accel = computeIdmAccel(v.speed, Math.min(v.cruiseSpeed, cfg.junctionSpeedMs), bestGap, leaderSpeed);
      v.speed = clamp(v.speed + accel * dt, 0, Math.min(v.cruiseSpeed, cfg.junctionSpeedMs + 1.0));
      v.braking = accel < -1.1 || v.speed < 0.6;
      v.crossT += (v.speed * dt) / Math.max(1.0, v.crossLen);

      const t = clamp(v.crossT, 0, 1);
      const pos = evalBezier(v.crossStart, v.crossCtrl, v.crossEnd, t);
      const posAhead = evalBezier(v.crossStart, v.crossCtrl, v.crossEnd, Math.min(1, t + 0.06));
      const dx = posAhead[0] - pos[0];
      const dz = posAhead[2] - pos[2];
      const dl = Math.hypot(dx, dz) || 1;

      v.x = pos[0] + v.pushVx;
      v.y = pos[1];
      v.z = pos[2] + v.pushVz;
      v.fwdX = dx / dl;
      v.fwdZ = dz / dl;
      v.heading = Math.atan2(-v.fwdX, -v.fwdZ);
      v.pitch = 0;

      if (v.crossT >= 1) {
        v.crossingNode = null;
        v.pendingNodeId = null;
        v.edgeId = v.nextEdgeId;
        v.dir = v.nextDir;
        v.laneIndex = v.nextLaneIndex;
        v.waitTime = 0;
        const nextEdge = ROAD_GRAPH.edgeMap.get(v.edgeId)!;
        v.s = v.dir === 1 ? 0 : nextEdge.totalLen;
        v.baseLaneOffset = computeLeftOffsetForLane(nextEdge, v.dir, v.laneIndex);
        v.laneOffset = v.baseLaneOffset;
        v.cruiseSpeed = Math.min(
          lerp(cfg.cruiseSpeedMinMs, cfg.cruiseSpeedMaxMs, hash2(v.id, nextEdge.osmWayId % 997)),
          nextEdge.speedLimitKmh / 3.6
        );
        trafficStats.junctionCrossings++;
        applyEdgeTransform(v);
      }
      continue;
    }

    // --- 3) Driving along an OSM road edge ---
    const edge = ROAD_GRAPH.edgeMap.get(v.edgeId);
    if (!edge) {
      v.active = false;
      continue;
    }

    const distToEnd = v.dir === 1 ? edge.totalLen - v.s : v.s;
    let targetDesiredSpeed = v.cruiseSpeed;
    let holdAtStopLine = false;

    if (distToEnd < cfg.junctionApproachDistMeters) {
      const nodeId = v.dir === 1 ? edge.to : edge.from;
      const node = ROAD_GRAPH.nodeMap.get(nodeId);
      if (node) {
        if (v.pendingNodeId !== node.id) {
          const pick = chooseNextEdge(v, node);
          if (pick) {
            v.pendingNodeId = node.id;
            v.nextEdgeId = pick.edge.id;
            v.nextDir = pick.dir;
            v.nextLaneIndex = pick.laneIndex;
          }
        }
        targetDesiredSpeed = Math.min(targetDesiredSpeed, cfg.junctionSpeedMs);
        const nextEdge = ROAD_GRAPH.edgeMap.get(v.nextEdgeId);
        if (nextEdge && v.pendingNodeId === node.id) {
          const check = evaluateJunctionClearance(v, node, nextEdge, v.nextDir, v.nextLaneIndex);
          if (!check.canEnter) {
            const stopGap = Math.max(0.2, distToEnd - cfg.stopLineDistMeters);
            if (stopGap < bestGap) {
              bestGap = stopGap;
              leaderSpeed = 0;
            }
            if (distToEnd <= cfg.stopLineDistMeters + 1.1) {
              holdAtStopLine = true;
            }
          } else if (distToEnd <= cfg.stopLineDistMeters + 0.6) {
            // Enter junction smoothly along a quadratic Bezier through the node center
            if (check.forcedByWait) trafficStats.starvationReleases++;
            const nSp = sampleEdgeAt(nextEdge, v.nextDir === 1 ? 0 : nextEdge.totalLen);
            const nOff = computeLeftOffsetForLane(nextEdge, v.nextDir, v.nextLaneIndex);
            const nLeftX = nSp.tz * v.nextDir;
            const nLeftZ = -nSp.tx * v.nextDir;
            const endX = nSp.x + nLeftX * nOff;
            const endZ = nSp.z + nLeftZ * nOff;

            v.crossingNode = node;
            v.crossStart = [v.x, node.y + ROAD_SURFACE_LIFT, v.z];
            v.crossCtrl = [
              lerp((v.x + endX) * 0.5, node.x, 0.55),
              node.y + ROAD_SURFACE_LIFT,
              lerp((v.z + endZ) * 0.5, node.z, 0.55),
            ];
            v.crossEnd = [endX, node.y + ROAD_SURFACE_LIFT, endZ];
            v.crossLen = Math.max(
              1.5,
              Math.hypot(v.crossCtrl[0] - v.crossStart[0], v.crossCtrl[2] - v.crossStart[2]) +
                Math.hypot(v.crossEnd[0] - v.crossCtrl[0], v.crossEnd[2] - v.crossCtrl[2])
            );
            v.crossT = 0;
            continue;
          }
        }
      }
    } else {
      v.pendingNodeId = null;
      v.waitTime = 0;
    }

    if (holdAtStopLine) {
      v.waitTime += dt;
      if (v.waitTime > trafficStats.maxWaitSec) trafficStats.maxWaitSec = v.waitTime;
    } else if (v.speed > 1.5) {
      v.waitTime = Math.max(0, v.waitTime - dt * 2);
    }

    const accel = computeIdmAccel(v.speed, targetDesiredSpeed, bestGap, leaderSpeed);
    v.speed = clamp(v.speed + accel * dt, 0, v.cruiseSpeed);
    v.braking = accel < -1.1 || holdAtStopLine || v.speed < 0.5;
    v.s = clamp(v.s + v.speed * v.dir * dt, 0, edge.totalLen);

    // Anti-jam watchdog: if permanently stuck (not behind player), recycle out of view
    if (v.speed < cfg.stuckSpeedThresholdMs && !blockedByPlayer) {
      v.stuckTime += dt;
      if (v.stuckTime > cfg.stuckForceReleaseSec) {
        v.waitTime = Math.max(v.waitTime, cfg.junctionMaxWaitSec + 0.5);
      }
      if (v.stuckTime > cfg.stuckRecycleSec) {
        const dPlayer = Math.hypot(v.x - playerX, v.z - playerZ);
        if (!isInsidePlayerViewCone(v.x, v.z, playerX, playerZ, playerFwdX, playerFwdZ) || dPlayer > 65 || v.stuckTime > cfg.stuckRecycleSec * 1.6) {
          v.active = false;
          trafficStats.stuckRecycles++;
          trafficStats.despawns++;
          continue;
        }
      }
    } else {
      v.stuckTime = 0;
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
    if (!v.active) continue;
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
    v.speed *= 0.4;
    v.braking = true;
    v.hitCooldown = 0.65;

    const relSpeed = Math.hypot(pVx - v.fwdX * v.speed, pVz - v.fwdZ * v.speed);
    const intensity = clamp(relSpeed / 36, 0.18, 1.0);
    if (intensity > maxIntensity) {
      maxIntensity = intensity;
      hitNx = nx;
      hitNz = nz;
    }
    minSpeedScale = Math.min(minSpeedScale, 0.54);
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

export const TOLL_PLAZA_ARC = {
  x: 9999,
  y: 0,
  z: 9999,
  tx: 0,
  tz: -1,
  halfWidth: 4,
  pitch: 0,
};
