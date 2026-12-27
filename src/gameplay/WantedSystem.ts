import { getActiveCity } from '../world/ActiveCity';
import { clamp, lerp } from '../world/Biomes';
import { ROAD_GRAPH, findClosestRoadGlobal, getDrivableHeight } from '../world/RoadNetwork';
import { findRoadPath, hasLineOfSight } from '../world/RoadPathfinder';
import { awardCash, pushToast } from './MissionSystem';

export interface PoliceUnit {
  id: number;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  pitch: number;
  speed: number;
  inSight: boolean;
  path: [number, number][];
  pathIdx: number;
  repathTimer: number;
}

// Clear, player-visible rules shared across WantedSystem AI and StoryHUD
export const WANTED_RULES = {
  maxStars: 3 as const,
  losMaxRangeMeters: 95,
  escapeDurationSec: 18.0,
  collisionHeatTrigger: 0.44,
  collisionCooldownSec: 4.0,
  speedingInSightKmh: 72,
  speedingCooldownSec: 6.0,
  bustedDistanceMeters: 4.8,
  bustedSpeedKmh: 8,
  bustedFillSec: 4.0,
  repathIntervalSec: 1.25,
  summary: [
    'Heavy crash or speeding past patrol in sight: +1 ★',
    'Break line of sight behind buildings for 18s: 0 ★ (Escape)',
    'Pinned under 8 km/h next to police for 4s: BUSTED',
  ],
};

export const wantedRuntime = {
  heat: 0, // continuous 0..3.25
  stars: 0 as 0 | 1 | 2 | 3,
  peakStars: 0 as 0 | 1 | 2 | 3,
  escapeTimer: 0,
  hitHeatCooldown: 0,
  speedHeatCooldown: 0,
  isInSight: false,
  hasLastKnown: false,
  lastKnownX: 0,
  lastKnownZ: 0,
  bustedProgress: 0, // 0..1 when pinned by a police car
  bustedTriggered: false,
  missionManaged: false, // when true, StoryMission awards escape bonuses/handles fail
  policeUnits: [
    { id: 1, active: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, pitch: 0, speed: 0, inSight: false, path: [], pathIdx: 0, repathTimer: 0 },
    { id: 2, active: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, pitch: 0, speed: 0, inSight: false, path: [], pathIdx: 0, repathTimer: 0 },
    { id: 3, active: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, pitch: 0, speed: 0, inSight: false, path: [], pathIdx: 0, repathTimer: 0 },
  ] as PoliceUnit[],
};

export function clearWantedLevel() {
  wantedRuntime.heat = 0;
  wantedRuntime.stars = 0;
  wantedRuntime.peakStars = 0;
  wantedRuntime.escapeTimer = 0;
  wantedRuntime.hitHeatCooldown = 0;
  wantedRuntime.speedHeatCooldown = 0;
  wantedRuntime.isInSight = false;
  wantedRuntime.hasLastKnown = false;
  wantedRuntime.bustedProgress = 0;
  wantedRuntime.bustedTriggered = false;
  for (const unit of wantedRuntime.policeUnits) {
    unit.active = false;
    unit.vx = 0;
    unit.vz = 0;
    unit.speed = 0;
    unit.inSight = false;
    unit.path = [];
    unit.pathIdx = 0;
    unit.repathTimer = 0;
  }
}

export interface WantedCallbacks {
  onStarRaised?: () => void;
  onEscaped?: () => void;
  onBusted?: () => void;
}

// Spawn a police car cleanly on a real ROAD_GRAPH edge ~65–115m away from the player
function spawnPoliceOnRoadGraph(
  unit: PoliceUnit,
  playerX: number,
  playerZ: number,
  unitIndex: number
) {
  let bestX = playerX;
  let bestZ = playerZ - 80;
  let bestScore = Infinity;

  for (let i = 0; i < ROAD_GRAPH.edges.length; i++) {
    const e = ROAD_GRAPH.edges[i];
    if (e.totalLen < 24) continue;
    const mid = e.samples[Math.floor(e.samples.length * 0.5)];
    const d = Math.hypot(mid.x - playerX, mid.z - playerZ);
    if (d < 58 || d > 130) continue;
    // Prefer different road corridors per patrol car so they flank cleanly
    const tooClose = wantedRuntime.policeUnits.some(
      (o) => o.active && o.id !== unit.id && Math.hypot(o.x - mid.x, o.z - mid.z) < 42
    );
    if (tooClose) continue;
    const score = Math.abs(d - (80 + unitIndex * 18));
    if (score < bestScore) {
      bestScore = score;
      bestX = mid.x;
      bestZ = mid.z;
    }
  }

  const snap = findClosestRoadGlobal(bestX, bestZ);
  const g = getDrivableHeight(snap.x, snap.z);
  unit.active = true;
  unit.x = snap.x;
  unit.z = snap.z;
  unit.y = Math.max(0.2, g.height + 0.12);
  unit.heading = Math.atan2(-(playerX - snap.x), -(playerZ - snap.z));
  unit.vx = 0;
  unit.vz = 0;
  unit.speed = 10;
  unit.pitch = 0;
  unit.inSight = false;
  unit.path = findRoadPath(unit.x, unit.z, playerX, playerZ, false).points;
  unit.pathIdx = 0;
  unit.repathTimer = WANTED_RULES.repathIntervalSec;
}

export function setStoryWanted(stars: 0 | 1 | 2 | 3, playerX: number, playerZ: number, callbacks?: WantedCallbacks) {
  if (stars === 0) {
    clearWantedLevel();
    return;
  }
  wantedRuntime.heat = stars + 0.2;
  wantedRuntime.stars = stars;
  wantedRuntime.peakStars = Math.max(wantedRuntime.peakStars, stars) as 0 | 1 | 2 | 3;
  wantedRuntime.escapeTimer = WANTED_RULES.escapeDurationSec;
  wantedRuntime.hasLastKnown = true;
  wantedRuntime.lastKnownX = playerX;
  wantedRuntime.lastKnownZ = playerZ;
  wantedRuntime.isInSight = true;
  wantedRuntime.bustedProgress = 0;
  wantedRuntime.bustedTriggered = false;

  for (let i = 0; i < wantedRuntime.policeUnits.length; i++) {
    const unit = wantedRuntime.policeUnits[i];
    if (i < stars && !unit.active) {
      spawnPoliceOnRoadGraph(unit, playerX, playerZ, i);
    } else if (i >= stars && unit.active) {
      unit.active = false;
    }
  }
  callbacks?.onStarRaised?.();
}

export function addWantedHeat(
  amount: number,
  reason?: string,
  callbacks?: WantedCallbacks
) {
  const prevStars = wantedRuntime.stars;
  wantedRuntime.heat = clamp(wantedRuntime.heat + amount, 0, WANTED_RULES.maxStars + 0.25);
  const nextStars = Math.min(WANTED_RULES.maxStars, Math.floor(wantedRuntime.heat)) as 0 | 1 | 2 | 3;
  wantedRuntime.stars = nextStars;
  if (nextStars > wantedRuntime.peakStars) wantedRuntime.peakStars = nextStars;

  if (nextStars > 0) {
    wantedRuntime.escapeTimer = WANTED_RULES.escapeDurationSec;
    if (nextStars > prevStars) {
      if (!wantedRuntime.missionManaged) {
        pushToast(
          `${'★'.repeat(nextStars)} Wanted`,
          reason ?? 'Break line of sight behind buildings for 18s!',
          '#60a5fa'
        );
      }
      callbacks?.onStarRaised?.();
    }
  }
}

export function stepWantedSystem(
  dtRaw: number,
  playerX: number,
  playerZ: number,
  _playerHeading: number,
  playerSpeedKmh: number,
  _isBoosting: boolean,
  impactIntensity: number,
  callbacks?: WantedCallbacks
) {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const w = wantedRuntime;

  if (w.hitHeatCooldown > 0) w.hitHeatCooldown = Math.max(0, w.hitHeatCooldown - dt);
  if (w.speedHeatCooldown > 0) w.speedHeatCooldown = Math.max(0, w.speedHeatCooldown - dt);

  // Rule 1: Heavy crash with traffic raises Wanted by +1 ★ (cooldown-gated)
  if (impactIntensity > WANTED_RULES.collisionHeatTrigger && w.hitHeatCooldown <= 0) {
    w.hitHeatCooldown = WANTED_RULES.collisionCooldownSec;
    addWantedHeat(1.0, 'Heavy collision reported', callbacks);
  }

  if (w.stars === 0) {
    w.heat = Math.max(0, w.heat - dt * 0.06);
    w.bustedProgress = Math.max(0, w.bustedProgress - dt * 0.6);
    return;
  }

  // Ensure active patrol car count matches star level (1★ = 1 unit, 2★ = 2, 3★ = 3)
  const desiredCount = clamp(w.stars, 1, 3);
  for (let i = 0; i < w.policeUnits.length; i++) {
    const unit = w.policeUnits[i];
    if (i < desiredCount && !unit.active) {
      spawnPoliceOnRoadGraph(unit, playerX, playerZ, i);
    } else if (i >= desiredCount && unit.active) {
      unit.active = false;
    }
  }

  // Evaluate REAL Line of Sight against Pune buildings & compound towers
  let anyInSight = false;
  let anyPinning = false;
  for (let i = 0; i < w.policeUnits.length; i++) {
    const u = w.policeUnits[i];
    if (!u.active) continue;

    const sight = hasLineOfSight(u.x, u.z, playerX, playerZ, WANTED_RULES.losMaxRangeMeters);
    u.inSight = sight;
    if (sight) anyInSight = true;

    const distToPlayer = Math.hypot(playerX - u.x, playerZ - u.z);
    if (distToPlayer < WANTED_RULES.bustedDistanceMeters && playerSpeedKmh < WANTED_RULES.bustedSpeedKmh && sight) {
      anyPinning = true;
    }
  }

  // Rule 2: Speeding past an active patrol unit in LOS escalates Wanted (+1 ★)
  if (anyInSight && playerSpeedKmh > WANTED_RULES.speedingInSightKmh && w.speedHeatCooldown <= 0 && w.stars < WANTED_RULES.maxStars) {
    w.speedHeatCooldown = WANTED_RULES.speedingCooldownSec;
    addWantedHeat(1.0, 'Speeding in patrol view!', callbacks);
  }

  w.isInSight = anyInSight;
  if (anyInSight) {
    w.hasLastKnown = true;
    w.lastKnownX = playerX;
    w.lastKnownZ = playerZ;
    w.escapeTimer = WANTED_RULES.escapeDurationSec;
  } else if (!w.hasLastKnown) {
    w.hasLastKnown = true;
    w.lastKnownX = playerX;
    w.lastKnownZ = playerZ;
  }

  // Step every active police interceptor strictly ALONG THE ROAD GRAPH (never clipping buildings!)
  for (let i = 0; i < w.policeUnits.length; i++) {
    const u = w.policeUnits[i];
    if (!u.active) continue;

    const goalX = u.inSight ? playerX : w.lastKnownX;
    const goalZ = u.inSight ? playerZ : w.lastKnownZ;

    u.repathTimer -= dt;
    if (u.repathTimer <= 0 || u.path.length < 2 || u.pathIdx >= u.path.length) {
      u.repathTimer = WANTED_RULES.repathIntervalSec + i * 0.22;
      const res = findRoadPath(u.x, u.z, goalX, goalZ, false);
      u.path = res.points;
      u.pathIdx = res.points.length > 1 ? 1 : 0;
    }

    // Follow active Dijkstra road-graph waypoint
    while (u.pathIdx < u.path.length - 1) {
      const wp = u.path[u.pathIdx];
      if (Math.hypot(wp[0] - u.x, wp[1] - u.z) < 6.5) u.pathIdx++;
      else break;
    }

    const target = u.path[Math.min(u.pathIdx, Math.max(0, u.path.length - 1))] ?? [goalX, goalZ];
    const distToGoal = Math.hypot(goalX - u.x, goalZ - u.z);
    const distToPlayer = Math.hypot(playerX - u.x, playerZ - u.z);

    // If very close with direct LOS on the street, steer directly to close the intercept
    const aimX = u.inSight && distToPlayer < 26 ? playerX : target[0];
    const aimZ = u.inSight && distToPlayer < 26 ? playerZ : target[1];

    const dx = aimX - u.x;
    const dz = aimZ - u.z;
    const targetHeading = Math.atan2(-dx, -dz);
    let diff = targetHeading - u.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    u.heading += diff * clamp(dt * 4.4, 0, 1);

    const chaseTopSpeed = u.inSight ? 17.5 + w.stars * 2.2 : 14.5;
    const desiredSpeed =
      !u.inSight && distToGoal < 7
        ? 4.0 // patrol slowly searching last-known spot
        : distToPlayer < 5.5
          ? Math.max(2.0, playerSpeedKmh / 3.6)
          : chaseTopSpeed;
    u.speed = lerp(u.speed, desiredSpeed, clamp(dt * 3.5, 0, 1));

    const fwdX = -Math.sin(u.heading);
    const fwdZ = -Math.cos(u.heading);
    u.vx = fwdX * u.speed;
    u.vz = fwdZ * u.speed;

    const bound = getActiveCity().terrain.worldClamp;
    const nx = clamp(u.x + u.vx * dt, -bound, bound);
    const nz = clamp(u.z + u.vz * dt, -bound, bound);
    const g = getDrivableHeight(nx, nz);
    u.x = nx;
    u.z = nz;
    u.y = lerp(u.y, g.height + 0.08, clamp(dt * 12, 0, 1));

    const gAhead = getDrivableHeight(u.x + fwdX * 2.2, u.z + fwdZ * 2.2).height;
    u.pitch = clamp(Math.atan2(gAhead - g.height, 2.2), -0.35, 0.35);

    // Gentle separation if overlapping player
    if (distToPlayer < 3.4 && distToPlayer > 0.01) {
      const push = (3.4 - distToPlayer) * 0.5;
      u.x -= ((playerX - u.x) / distToPlayer) * push;
      u.z -= ((playerZ - u.z) / distToPlayer) * push;
      u.speed *= 0.6;
    }
  }

  // Rule 3: Busted progress when pinned under 8 km/h inside LOS
  if (anyPinning) {
    w.bustedProgress = clamp(w.bustedProgress + dt / WANTED_RULES.bustedFillSec, 0, 1);
    if (w.bustedProgress >= 1 && !w.bustedTriggered) {
      w.bustedTriggered = true;
      callbacks?.onBusted?.();
      return;
    }
  } else {
    w.bustedProgress = Math.max(0, w.bustedProgress - dt * 0.45);
  }

  // Rule 4: Escape timer counts down cleanly while line of sight is broken
  if (!anyInSight) {
    w.escapeTimer = Math.max(0, w.escapeTimer - dt);
    if (w.escapeTimer <= 0) {
      const bonus = 450 * Math.max(1, w.peakStars);
      clearWantedLevel();
      if (!w.missionManaged) {
        awardCash(bonus, 'Clean Escape!');
      }
      callbacks?.onEscaped?.();
    }
  }
}
