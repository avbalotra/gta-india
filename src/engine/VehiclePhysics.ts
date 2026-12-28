import { REAL_VEHICLE_SPECS, characterRuntime } from '../characters/CharacterSystem';
import { getActiveCity } from '../world/ActiveCity';
import { clamp, lerp } from '../world/Biomes';
import { getDrivableHeight } from '../world/RoadNetwork';
import { resolvePlayerCollisions } from '../world/TrafficSystem';
import { upgradeState } from '../state/worldState';
import type { SurfaceType } from '../state/worldState';

export interface VehicleInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  yawRate: number;
  steerAngle: number;
  pitch: number;
  roll: number;
  slopePitch: number;
  slopeRoll: number;
  wheelSpin: number;
  boostFuel: number;
  boostCooldown: number;
  boostDepleted: boolean;
  gearNum: number;
  rpmNorm: number;
  lastShiftEvent: number; // increments when an upshift happens so audio can play a crisp chime
  surface: SurfaceType;
  onRoad: boolean;
  isBridge: boolean;
  vFwd: number;
  vLat: number;
  isDrifting: boolean;
  isBraking: boolean;
  isHardBraking: boolean;
  isBoosting: boolean;
  throttle: number;
  steerInput: number;
  rearLeft: { x: number; y: number; z: number; onGround: boolean };
  rearRight: { x: number; y: number; z: number; onGround: boolean };
}

export interface PhysicsStepResult {
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  didShiftUp: boolean;
  totalSpeed: number;
  impactIntensity: number; // 0 if no collision, 0..1 on collision
}

// 5-speed automatic ratios tuned for realistic 140 km/h normal / 190 km/h boost arcade SUV speeds
const GEAR_MAX_SPEEDS = [10, 17, 25, 33, 53];
const NORMAL_MAX_SPEED = 39.0; // ~140.4 km/h
const BOOST_HARD_CAP = 52.8;   // ~190.1 km/h absolute hard cap

export function createInitialPhysicsState(): VehiclePhysicsState {
  const sp = getActiveCity().spawn;
  const g = getDrivableHeight(sp.x, sp.z);
  return {
    x: sp.x,
    y: g.height,
    z: sp.z,
    heading: sp.heading,
    vx: 0,
    vz: 0,
    yawRate: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    slopePitch: 0,
    slopeRoll: 0,
    wheelSpin: 0,
    boostFuel: 1,
    boostCooldown: 0,
    boostDepleted: false,
    gearNum: 1,
    rpmNorm: 0.14,
    lastShiftEvent: 0,
    surface: 'asphalt',
    onRoad: true,
    isBridge: false,
    vFwd: 0,
    vLat: 0,
    isDrifting: false,
    isBraking: false,
    isHardBraking: false,
    isBoosting: false,
    throttle: 0,
    steerInput: 0,
    rearLeft: { x: sp.x - 1.0, y: g.height, z: sp.z + 1.38, onGround: true },
    rearRight: { x: sp.x + 1.0, y: g.height, z: sp.z + 1.38, onGround: true },
  };
}

export function resetPhysicsTo(state: VehiclePhysicsState, x: number, z: number, heading: number) {
  const g = getDrivableHeight(x, z);
  state.x = x;
  state.z = z;
  state.y = Math.max(0.5, g.height);
  state.heading = heading;
  state.vx = 0;
  state.vz = 0;
  state.yawRate = 0;
  state.pitch = 0;
  state.roll = 0;
  state.vFwd = 0;
  state.vLat = 0;
  state.isDrifting = false;
  state.isBraking = false;
  state.isHardBraking = false;
  state.isBoosting = false;
  state.gearNum = 1;
  state.rpmNorm = 0.14;
  state.boostFuel = 1;
  state.boostCooldown = 0;
  state.boostDepleted = false;
}

function classifySurface(_x: number, _y: number, _z: number, onRoad: boolean): SurfaceType {
  return onRoad ? 'asphalt' : 'grass';
}

export function stepVehiclePhysics(
  s: VehiclePhysicsState,
  input: VehicleInput,
  dtRaw: number
): PhysicsStepResult {
  const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);

  const fwdX = -Math.sin(s.heading);
  const fwdZ = -Math.cos(s.heading);
  const rightX = Math.cos(s.heading);
  const rightZ = -Math.sin(s.heading);

  const prevVFwd = s.vx * fwdX + s.vz * fwdZ;

  // Query surface under the car (pass current Y so elevated flyovers & bridges support driving both OVER & UNDER!)
  const groundNow = getDrivableHeight(s.x, s.z, s.y);
  s.onRoad = groundNow.onRoad;
  s.isBridge = groundNow.isBridge;
  s.surface = classifySurface(s.x, s.y, s.z, groundNow.onRoad);

  // Pull active vehicle class handling profile (SUV / Sedan / Hatchback / Sportbike / Auto / Truck)
  const spec = REAL_VEHICLE_SPECS[characterRuntime.activeVehicleKind];

  // Surface traction tuning (crisp asphalt vs playful loose dirt/sand/snow)
  const lateralGripBase =
    s.surface === 'asphalt' ? spec.lateralGrip : s.surface === 'grass' ? spec.lateralGrip * 0.62 : 4.3;
  const accelSurfaceScale =
    s.surface === 'asphalt' ? 1.0 : s.surface === 'grass' ? 0.88 : 0.8;
  const rollingDrag = s.surface === 'asphalt' ? 0.78 : 1.25;

  const throttleInput = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  s.throttle = throttleInput;
  s.steerInput = steerInput;

  // Nitro Boost fuel management with brief cooldown & depletion hysteresis
  const wantsBoost = input.boost && input.forward && !input.handbrake && prevVFwd > -0.5;
  const canBoost = !s.boostDepleted && s.boostFuel > 0.02;
  const isBoosting = wantsBoost && canBoost;

  if (isBoosting) {
    s.boostFuel = Math.max(0, s.boostFuel - 0.34 * upgradeState.boostDrainScale * dt);
    s.boostCooldown = 0.55;
    if (s.boostFuel <= 0.025) {
      s.boostFuel = 0;
      s.boostDepleted = true;
    }
  } else {
    if (s.boostCooldown > 0) {
      s.boostCooldown = Math.max(0, s.boostCooldown - dt);
    } else {
      s.boostFuel = Math.min(1, s.boostFuel + 0.23 * upgradeState.boostRechargeScale * dt);
      if (s.boostDepleted && s.boostFuel >= 0.2) {
        s.boostDepleted = false;
      }
    }
  }

  // Smooth speed-sensitive steering + damped counter-steer assist for effortless GTA drifting
  const targetSteerAngle = steerInput * lerp(0.50, 0.28, clamp(Math.abs(prevVFwd) / 52, 0, 1));
  const steerLerpSpeed = steerInput === 0 ? 12.5 : 9.2;
  s.steerAngle = lerp(s.steerAngle, targetSteerAngle, clamp(dt * steerLerpSpeed, 0, 1));

  const speedSteerFactor = clamp(Math.abs(prevVFwd) / 7.5, 0, 1);
  const highSpeedTame = lerp(1.0, 0.56, clamp(Math.abs(prevVFwd) / 56, 0, 1));
  const reverseFlip = prevVFwd >= -0.4 ? 1 : -1;

  // Handbrake kicks the tail out smoothly around corners!
  const driftingNow = input.handbrake && Math.abs(prevVFwd) > 7;
  const yawAuthority = (driftingNow ? 1.56 : 1.0) * spec.turnAuthority;

  const prevVLat = s.vx * rightX + s.vz * rightZ;
  const slipRatio = clamp(prevVLat / 14, -1, 1);
  const counterAssist = driftingNow ? 0 : slipRatio * 0.28;

  const targetYawRate =
    s.steerAngle * 4.45 * reverseFlip * speedSteerFactor * highSpeedTame * yawAuthority +
    counterAssist * speedSteerFactor;

  s.yawRate = lerp(s.yawRate, targetYawRate, clamp(dt * (driftingNow ? 7.2 : 10.2), 0, 1));
  s.heading += s.yawRate * dt;

  // Compute updated heading basis FIRST, then project existing momentum (s.vx, s.vz)
  // onto the new frame so real rotational inertia generates authentic lateral slip!
  const newFwdX = -Math.sin(s.heading);
  const newFwdZ = -Math.cos(s.heading);
  const newRightX = Math.cos(s.heading);
  const newRightZ = -Math.sin(s.heading);

  let vFwd = s.vx * newFwdX + s.vz * newFwdZ;
  let vLat = s.vx * newRightX + s.vz * newRightZ;

  // Acceleration curve tuned dynamically to active vehicle class (SUV / Sedan / Hatchback / Bike / Auto / Truck)
  const maxFwdSpeed =
    (isBoosting ? Math.min(spec.boostMaxSpeed, spec.boostMaxSpeed + upgradeState.boostTopSpeedBonus * 0.25) : spec.maxFwdSpeed) *
    (s.surface === 'asphalt' ? 1 : 0.86);
  const speedRatio = clamp(Math.max(0, vFwd) / maxFwdSpeed, 0, 1);
  const torqueCurve = lerp(1.18, 0.38, speedRatio * speedRatio);
  const baseAccel = (isBoosting ? spec.accel * 1.48 : spec.accel) * accelSurfaceScale * torqueCurve;
  const brakeForce = spec.brakeForce;

  let isBraking = false;
  let isHardBraking = false;

  if (throttleInput > 0) {
    if (vFwd < -1.2) {
      vFwd += brakeForce * dt;
      isBraking = true;
    } else {
      vFwd += baseAccel * dt;
    }
  } else if (throttleInput < 0) {
    if (vFwd > 1.2) {
      vFwd -= brakeForce * dt;
      isBraking = true;
      if (vFwd > 14) isHardBraking = true;
    } else {
      vFwd -= 16 * accelSurfaceScale * dt;
    }
  } else {
    vFwd *= Math.exp(-rollingDrag * dt);
  }

  if (input.handbrake) {
    vFwd *= Math.exp(-1.5 * dt);
    isBraking = true;
    if (Math.abs(vFwd) > 10) isHardBraking = true;
  }

  vFwd = clamp(vFwd, -18, maxFwdSpeed);

  // Rear lateral grip drops sharply on handbrake for luscious arcade power slides!
  const effectiveLatGrip = driftingNow
    ? 1.55 * (s.surface === 'asphalt' ? 1.0 : 0.85)
    : lateralGripBase;
  vLat *= Math.exp(-effectiveLatGrip * dt);

  // Subtle natural drift momentum scrub so slides feel weighty
  if (Math.abs(vLat) > 6 && !isBoosting) {
    vFwd *= Math.exp(-0.18 * dt);
  }

  s.vx = newFwdX * vFwd + newRightX * vLat;
  s.vz = newFwdZ * vFwd + newRightZ * vLat;

  // Keep player smoothly inside the active CityPack bounds
  const bound = getActiveCity().terrain.worldClamp;
  const nextX = s.x + s.vx * dt;
  const nextZ = s.z + s.vz * dt;
  s.x = clamp(nextX, -bound, bound);
  s.z = clamp(nextZ, -bound, bound);

  // Resolve bounding-circle collisions against AI traffic & static props
  const hit = resolvePlayerCollisions(s.x, s.z, s.vx, s.vz, spec.collisionRadius);
  let impactIntensity = 0;
  if (hit.collided) {
    s.x = clamp(s.x + hit.pushX, -bound, bound);
    s.z = clamp(s.z + hit.pushZ, -bound, bound);
    // Bounce/deflect impulse along collision normal + speed drop (bounded to prevent spikes!)
    const vn = Math.max(s.vx * hit.nx + s.vz * hit.nz, -32);
    if (vn < 0) {
      const restitution = 0.38;
      s.vx -= (1 + restitution) * vn * hit.nx;
      s.vz -= (1 + restitution) * vn * hit.nz;
    }
    s.vx *= hit.speedScale;
    s.vz *= hit.speedScale;
    vFwd = s.vx * newFwdX + s.vz * newFwdZ;
    vLat = s.vx * newRightX + s.vz * newRightZ;
    impactIntensity = hit.impactIntensity;
  }

  // Absolute final velocity magnitude clamp tuned to active vehicle class
  const hardCap = isBoosting ? Math.max(BOOST_HARD_CAP, spec.boostMaxSpeed) : Math.max(NORMAL_MAX_SPEED + 1.5, spec.maxFwdSpeed + 1.5);
  const rawMag = Math.hypot(s.vx, s.vz);
  if (rawMag > hardCap) {
    const scale = hardCap / rawMag;
    s.vx *= scale;
    s.vz *= scale;
    vFwd = s.vx * newFwdX + s.vz * newFwdZ;
    vLat = s.vx * newRightX + s.vz * newRightZ;
  }

  // Suspension height follow (passes s.y so player stays smoothly on flyover deck!)
  const currGround = getDrivableHeight(s.x, s.z, s.y);
  s.y = lerp(s.y, currGround.height, clamp(dt * 15, 0, 1));

  // 4-wheel slope alignment across ramps, passes & river bridges
  const hF = getDrivableHeight(s.x + newFwdX * 2.05, s.z + newFwdZ * 2.05, s.y).height;
  const hB = getDrivableHeight(s.x - newFwdX * 2.05, s.z - newFwdZ * 2.05, s.y).height;
  const hR = getDrivableHeight(s.x + newRightX * 1.15, s.z + newRightZ * 1.15, s.y).height;
  const hL = getDrivableHeight(s.x - newRightX * 1.15, s.z - newRightZ * 1.15, s.y).height;

  s.slopePitch = clamp(Math.atan2(hF - hB, 4.1), -0.45, 0.45);
  s.slopeRoll = clamp(Math.atan2(hL - hR, 2.3), -0.38, 0.38);

  // Expressive body dynamics scaled per vehicle class (sportbikes bank dramatically into corners!)
  const targetPitch =
    isBraking && vFwd > 2
      ? -0.055
      : isBoosting
        ? 0.052
        : throttleInput > 0
          ? 0.032 * torqueCurve
          : throttleInput < 0
            ? -0.022
            : 0;
  const maxLean = Math.max(0.11, 0.1 * spec.leanScale);
  const targetRoll = clamp((s.yawRate * vFwd * 0.0026 + vLat * 0.004) * spec.leanScale, -maxLean, maxLean);

  s.pitch = lerp(s.pitch, targetPitch, clamp(dt * 9.0, 0, 1));
  s.roll = lerp(s.roll, targetRoll, clamp(dt * 8.5, 0, 1));
  s.wheelSpin -= vFwd * dt * 2.25;

  // Automatic 5-speed gearbox + RPM synthesis for audio pitch shifting!
  const absFwd = Math.abs(vFwd);
  let targetGear = 1;
  if (vFwd > 0.5) {
    for (let g = 0; g < GEAR_MAX_SPEEDS.length; g++) {
      if (absFwd <= GEAR_MAX_SPEEDS[g] || g === GEAR_MAX_SPEEDS.length - 1) {
        targetGear = g + 1;
        break;
      }
    }
  }

  let didShiftUp = false;
  if (targetGear > s.gearNum && throttleInput > 0 && vFwd > 4) {
    didShiftUp = true;
    s.lastShiftEvent++;
  }
  s.gearNum = targetGear;

  const gearLow = targetGear === 1 ? 0 : GEAR_MAX_SPEEDS[targetGear - 2] * 0.65;
  const gearHigh = GEAR_MAX_SPEEDS[targetGear - 1];
  const rawRpm =
    vFwd < -0.5
      ? clamp(absFwd / 18, 0.18, 0.85)
      : absFwd < 0.8
        ? 0.12 + (throttleInput !== 0 ? 0.12 : 0)
        : clamp((absFwd - gearLow) / Math.max(gearHigh - gearLow, 4), 0.24, 1.0);
  s.rpmNorm = lerp(s.rpmNorm, clamp(rawRpm + (isBoosting ? 0.12 : 0), 0.12, 1.0), clamp(dt * 7.5, 0, 1));

  // Final derived flags
  const totalSpeed = Math.hypot(s.vx, s.vz);
  const absLat = Math.abs(vLat);
  const isDrifting = (input.handbrake || absLat > 4.2) && totalSpeed > 7.5;

  s.vFwd = vFwd;
  s.vLat = vLat;
  s.isDrifting = isDrifting;
  s.isBraking = isBraking;
  s.isHardBraking = isHardBraking;
  s.isBoosting = isBoosting;

  // Exact world positions of rear tire contact patches (rear axle at local z = +1.38, x = ±1.02)
  const rlX = s.x - newFwdX * 1.38 - newRightX * 1.02;
  const rlZ = s.z - newFwdZ * 1.38 - newRightZ * 1.02;
  const rrX = s.x - newFwdX * 1.38 + newRightX * 1.02;
  const rrZ = s.z - newFwdZ * 1.38 + newRightZ * 1.02;

  s.rearLeft.x = rlX;
  s.rearLeft.z = rlZ;
  s.rearLeft.y = getDrivableHeight(rlX, rlZ).height;
  s.rearLeft.onGround = true;

  s.rearRight.x = rrX;
  s.rearRight.z = rrZ;
  s.rearRight.y = getDrivableHeight(rrX, rrZ).height;
  s.rearRight.onGround = true;

  return {
    fwdX: newFwdX,
    fwdZ: newFwdZ,
    rightX: newRightX,
    rightZ: newRightZ,
    didShiftUp,
    totalSpeed,
    impactIntensity,
  };
}
