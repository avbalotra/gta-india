import { clamp, getBiomeWeights, lerp } from '../world/Biomes';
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

// 5-speed automatic ratios (m/s speed thresholds for snappy GTA sports-coupe gear cadence)
const GEAR_MAX_SPEEDS = [14, 24, 34, 44, 68];

export function createInitialPhysicsState(): VehiclePhysicsState {
  const startX = 0;
  const startZ = -136;
  const g = getDrivableHeight(startX, startZ);
  return {
    x: startX,
    y: g.height,
    z: startZ,
    heading: 0,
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
    rearLeft: { x: startX - 1.0, y: g.height, z: startZ + 1.38, onGround: true },
    rearRight: { x: startX + 1.0, y: g.height, z: startZ + 1.38, onGround: true },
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

function classifySurface(x: number, y: number, z: number, onRoad: boolean): SurfaceType {
  if (onRoad) return 'asphalt';
  const w = getBiomeWeights(x, z);
  if (w.himalayas > 0.25 && y > 22) return 'snow';
  if (w.rajasthan > 0.35 || y < 2.8) return 'sand';
  return 'grass';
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

  // Query surface under the car
  const groundNow = getDrivableHeight(s.x, s.z);
  s.onRoad = groundNow.onRoad;
  s.isBridge = groundNow.isBridge;
  s.surface = classifySurface(s.x, s.y, s.z, groundNow.onRoad);

  // Surface traction tuning (crisp asphalt vs playful loose dirt/sand/snow)
  const lateralGripBase =
    s.surface === 'asphalt' ? 9.2 : s.surface === 'grass' ? 5.6 : s.surface === 'sand' ? 4.3 : 3.5;
  const accelSurfaceScale =
    s.surface === 'asphalt' ? 1.0 : s.surface === 'grass' ? 0.88 : s.surface === 'sand' ? 0.8 : 0.78;
  const rollingDrag = s.surface === 'asphalt' ? 0.78 : s.surface === 'grass' ? 1.25 : 1.55;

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
  const yawAuthority = driftingNow ? 1.56 : 1.0;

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

  // Acceleration curve: punchy low-end torque tapering gently toward max speed
  const maxFwdSpeed =
    (isBoosting ? 67 + upgradeState.boostTopSpeedBonus : 50) *
    (s.surface === 'asphalt' ? 1 : 0.86);
  const speedRatio = clamp(Math.max(0, vFwd) / maxFwdSpeed, 0, 1);
  const torqueCurve = lerp(1.18, 0.42, speedRatio * speedRatio);
  const baseAccel = (isBoosting ? 46 : 31) * accelSurfaceScale * torqueCurve;
  const brakeForce = 48;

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

  // Integrate candidate position with safe coastal ocean barrier
  const nextX = s.x + s.vx * dt;
  const nextZ = s.z + s.vz * dt;
  const nextGround = getDrivableHeight(nextX, nextZ);

  if (nextGround.height < -0.55) {
    s.vx *= -0.28;
    s.vz *= -0.28;
    vFwd *= -0.22;
    vLat *= 0.3;
  } else {
    s.x = clamp(nextX, -520, 520);
    s.z = clamp(nextZ, -600, 600);
  }

  // Resolve bounding-circle collisions against AI traffic & major landmarks!
  const hit = resolvePlayerCollisions(s.x, s.z, s.vx, s.vz, 1.65);
  let impactIntensity = 0;
  if (hit.collided) {
    s.x = clamp(s.x + hit.pushX, -520, 520);
    s.z = clamp(s.z + hit.pushZ, -600, 600);
    // Bounce/deflect impulse along collision normal + speed drop
    const vn = s.vx * hit.nx + s.vz * hit.nz;
    if (vn < 0) {
      const restitution = 0.42;
      s.vx -= (1 + restitution) * vn * hit.nx;
      s.vz -= (1 + restitution) * vn * hit.nz;
    }
    s.vx *= hit.speedScale;
    s.vz *= hit.speedScale;
    vFwd = s.vx * newFwdX + s.vz * newFwdZ;
    vLat = s.vx * newRightX + s.vz * newRightZ;
    impactIntensity = hit.impactIntensity;
  }

  // Suspension height follow
  const currGround = getDrivableHeight(s.x, s.z);
  s.y = lerp(s.y, currGround.height, clamp(dt * 15, 0, 1));

  // 4-wheel slope alignment across Himalayan passes, ramps & coastal cliffs
  const hF = getDrivableHeight(s.x + newFwdX * 2.05, s.z + newFwdZ * 2.05).height;
  const hB = getDrivableHeight(s.x - newFwdX * 2.05, s.z - newFwdZ * 2.05).height;
  const hR = getDrivableHeight(s.x + newRightX * 1.15, s.z + newRightZ * 1.15).height;
  const hL = getDrivableHeight(s.x - newRightX * 1.15, s.z - newRightZ * 1.15).height;

  s.slopePitch = clamp(Math.atan2(hF - hB, 4.1), -0.45, 0.45);
  s.slopeRoll = clamp(Math.atan2(hL - hR, 2.3), -0.38, 0.38);

  // Expressive body dynamics: squat back on accel/boost, dive forward on brake, lean in corners!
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
  const targetRoll = clamp(s.yawRate * vFwd * 0.0026 + vLat * 0.004, -0.098, 0.098);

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
