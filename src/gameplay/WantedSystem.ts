import { clamp, lerp } from '../world/Biomes';
import { getDrivableHeight } from '../world/RoadNetwork';
import { TOLL_PLAZA_ARC } from '../world/TrafficSystem';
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
}

export const wantedRuntime = {
  heat: 0, // continuous 0..5.25
  stars: 0 as 0 | 1 | 2 | 3 | 4 | 5,
  peakStars: 0 as 0 | 1 | 2 | 3 | 4 | 5,
  escapeTimer: 0, // counts down from 15s when player stays outside police close range
  hitHeatCooldown: 0,
  tollEvasionCooldown: 0,
  isInSight: false,
  policeUnits: [
    { id: 1, active: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, pitch: 0, speed: 0 },
    { id: 2, active: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, pitch: 0, speed: 0 },
  ] as PoliceUnit[],
};

const ESCAPE_DURATION = 15.0;
const CHASE_LOSE_RADIUS = 52;

export function clearWantedLevel() {
  wantedRuntime.heat = 0;
  wantedRuntime.stars = 0;
  wantedRuntime.peakStars = 0;
  wantedRuntime.escapeTimer = 0;
  wantedRuntime.isInSight = false;
  for (const unit of wantedRuntime.policeUnits) {
    unit.active = false;
    unit.vx = 0;
    unit.vz = 0;
    unit.speed = 0;
  }
}

export interface WantedCallbacks {
  onStarRaised?: () => void;
  onEscaped?: () => void;
}

function spawnPoliceUnitBehind(
  unit: PoliceUnit,
  playerX: number,
  playerZ: number,
  playerHeading: number,
  sideSign: number
) {
  // Spawn ~42m behind player + slightly offset left/right
  const fwdX = -Math.sin(playerHeading);
  const fwdZ = -Math.cos(playerHeading);
  const rightX = Math.cos(playerHeading);
  const rightZ = -Math.sin(playerHeading);
  const sx = clamp(playerX - fwdX * 42 + rightX * sideSign * 6.5, -500, 500);
  const sz = clamp(playerZ - fwdZ * 42 + rightZ * sideSign * 6.5, -580, 580);
  const g = getDrivableHeight(sx, sz);

  unit.active = true;
  unit.x = sx;
  unit.z = sz;
  unit.y = Math.max(0.4, g.height);
  unit.heading = playerHeading;
  unit.vx = fwdX * 14;
  unit.vz = fwdZ * 14;
  unit.speed = 14;
  unit.pitch = 0;
}

export function addWantedHeat(
  amount: number,
  reason?: string,
  callbacks?: WantedCallbacks
) {
  const prevStars = wantedRuntime.stars;
  wantedRuntime.heat = clamp(wantedRuntime.heat + amount, 0, 5.25);
  const nextStars = Math.min(5, Math.floor(wantedRuntime.heat)) as 0 | 1 | 2 | 3 | 4 | 5;
  wantedRuntime.stars = nextStars;
  if (nextStars > wantedRuntime.peakStars) wantedRuntime.peakStars = nextStars;

  if (nextStars > 0) {
    wantedRuntime.escapeTimer = ESCAPE_DURATION;
    if (nextStars > prevStars) {
      pushToast(
        `${'★'.repeat(nextStars)} Wanted`,
        reason ?? 'Evade the Police Interceptors for 15s!',
        '#60a5fa'
      );
      callbacks?.onStarRaised?.();
    }
  }
}

export function stepWantedSystem(
  dtRaw: number,
  playerX: number,
  playerZ: number,
  playerHeading: number,
  playerSpeedKmh: number,
  isBoosting: boolean,
  impactIntensity: number,
  callbacks?: WantedCallbacks
) {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const w = wantedRuntime;

  if (w.hitHeatCooldown > 0) w.hitHeatCooldown = Math.max(0, w.hitHeatCooldown - dt);
  if (w.tollEvasionCooldown > 0) w.tollEvasionCooldown = Math.max(0, w.tollEvasionCooldown - dt);

  // 1) Heavy collision heat trigger (debounced so single fender-bender stays playful!)
  if (impactIntensity > 0.42 && w.hitHeatCooldown <= 0) {
    w.hitHeatCooldown = 1.1;
    addWantedHeat(0.62, 'Reckless collision reported', callbacks);
  }

  // 2) Speeding through the Toll Plaza at high speed under Nitro Boost -> instant +1 Star!
  if (w.tollEvasionCooldown <= 0) {
    const dToll = Math.hypot(playerX - TOLL_PLAZA_ARC.x, playerZ - TOLL_PLAZA_ARC.z);
    if (dToll < 14 && (isBoosting || playerSpeedKmh > 155)) {
      w.tollEvasionCooldown = 14.0;
      addWantedHeat(1.05, 'Toll Plaza Evasion!', callbacks);
    }
  }

  if (w.stars === 0) {
    // Slowly cool stray fractional heat below 1 star
    w.heat = Math.max(0, w.heat - dt * 0.08);
    return;
  }

  // Desired active police count: 1 unit at 1 star, 2 units at 2-3 stars!
  const desiredCount = w.stars >= 2 ? 2 : 1;
  for (let i = 0; i < w.policeUnits.length; i++) {
    const unit = w.policeUnits[i];
    if (i < desiredCount && !unit.active) {
      spawnPoliceUnitBehind(unit, playerX, playerZ, playerHeading, i === 0 ? -1 : 1);
    } else if (i >= desiredCount && unit.active) {
      unit.active = false;
    }
  }

  // Step active pursuing Police Interceptors
  let anyClose = false;
  for (let i = 0; i < w.policeUnits.length; i++) {
    const u = w.policeUnits[i];
    if (!u.active) continue;

    // Aim slightly beside player for dual interceptors
    const sideOffset = i === 0 ? -3.2 : 3.2;
    const rightX = Math.cos(playerHeading);
    const rightZ = -Math.sin(playerHeading);
    const tx = playerX + rightX * sideOffset;
    const tz = playerZ + rightZ * sideOffset;

    const dx = tx - u.x;
    const dz = tz - u.z;
    const dist = Math.hypot(dx, dz) || 1;
    const distToPlayer = Math.hypot(playerX - u.x, playerZ - u.z);

    if (distToPlayer < CHASE_LOSE_RADIUS) anyClose = true;

    // Smooth steering toward player heading
    const targetHeading = Math.atan2(-dx, -dz);
    let diff = targetHeading - u.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    u.heading += diff * clamp(dt * 3.8, 0, 1);

    const chaseTopSpeed = 28 + w.stars * 5.2 + (dist > 60 ? 12 : 0);
    const desiredSpeed = distToPlayer < 8 ? 14 : chaseTopSpeed;
    u.speed = lerp(u.speed, desiredSpeed, clamp(dt * 3.0, 0, 1));

    const fwdX = -Math.sin(u.heading);
    const fwdZ = -Math.cos(u.heading);
    u.vx = fwdX * u.speed;
    u.vz = fwdZ * u.speed;

    const nx = clamp(u.x + u.vx * dt, -510, 510);
    const nz = clamp(u.z + u.vz * dt, -590, 590);
    const g = getDrivableHeight(nx, nz);

    if (g.height >= -0.35) {
      u.x = nx;
      u.z = nz;
      u.y = lerp(u.y, g.height + 0.14, clamp(dt * 10, 0, 1));
    }

    const gAhead = getDrivableHeight(u.x + fwdX * 2.5, u.z + fwdZ * 2.5).height;
    u.pitch = clamp(Math.atan2(gAhead - g.height, 2.5), -0.35, 0.35);

    // Gentle forgiving bump if interceptor touches player (never instant-fails!)
    if (distToPlayer < 3.6 && distToPlayer > 0.01) {
      const push = (3.6 - distToPlayer) * 0.5;
      u.x -= ((playerX - u.x) / distToPlayer) * push;
      u.z -= ((playerZ - u.z) / distToPlayer) * push;
      u.speed *= 0.65;
    }
  }

  w.isInSight = anyClose;
  if (anyClose) {
    w.escapeTimer = ESCAPE_DURATION;
  } else {
    w.escapeTimer = Math.max(0, w.escapeTimer - dt);
    if (w.escapeTimer <= 0) {
      const bonus = 500 * Math.max(1, w.peakStars);
      clearWantedLevel();
      awardCash(bonus, 'Escaped the Police!');
      callbacks?.onEscaped?.();
    }
  }
}
