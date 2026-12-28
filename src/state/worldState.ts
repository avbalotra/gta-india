export type FastTravelId = string;
export type TimePreset = 'dawn' | 'day' | 'golden' | 'night' | 'auto';
export type HeadlightMode = 'auto' | 'on' | 'off';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ColorGradePreset = 'default' | 'golden_rp' | 'himalayan_crisp' | 'kashmir_film';
export type SurfaceType = 'asphalt' | 'sand' | 'grass' | 'snow';

export interface WheelContact {
  x: number;
  y: number;
  z: number;
  onGround: boolean;
}

export interface VehicleTelemetry {
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = facing -Z (North), +PI/2 = facing -X (West)
  speed: number; // m/s signed (positive forward)
  totalSpeed: number; // m/s magnitude
  speedKmh: number;
  steering: number;
  lateralSlip: number; // absolute m/s sideways slip
  isDrifting: boolean;
  isBraking: boolean;
  isReversing: boolean;
  isHardBraking: boolean;
  isBoosting: boolean;
  boostFuel: number; // 0..1
  vehicleHealth: number; // 0..100 integrity bar
  fuelPct: number; // 0..100 fuel readout
  rpmNorm: number; // 0..1 for audio + radial arc gauge
  gearNum: number; // 1..5 when moving forward
  gear: 'R' | 'N' | '1' | '2' | '3' | '4' | '5';
  throttle: number;
  surface: SurfaceType;
  wheelSpin: number;
  pitch: number;
  roll: number;
  onRoad: boolean;
  isBridge: boolean;
  headlightsOn: boolean;
  impactShake: number; // 0..1 decaying screen shake from collisions
  rearLeft: WheelContact;
  rearRight: WheelContact;
}

// Initial spawn sits near the south end of Gopal Krushna Gokhale Path (FC Road), facing North down the 200 m showcase street
export const vehicleState: VehicleTelemetry = {
  x: -23.5,
  y: 0.4,
  z: -12,
  heading: 0.08,
  speed: 0,
  totalSpeed: 0,
  speedKmh: 0,
  steering: 0,
  lateralSlip: 0,
  isDrifting: false,
  isBraking: false,
  isReversing: false,
  isHardBraking: false,
  isBoosting: false,
  boostFuel: 1,
  vehicleHealth: 96,
  fuelPct: 82,
  rpmNorm: 0.14,
  gearNum: 1,
  gear: 'N',
  throttle: 0,
  surface: 'asphalt',
  wheelSpin: 0,
  pitch: 0,
  roll: 0,
  onRoad: true,
  isBridge: false,
  headlightsOn: false,
  impactShake: 0,
  rearLeft: { x: -24.5, y: 0.4, z: -10.6, onGround: true },
  rearRight: { x: -22.5, y: 0.4, z: -10.6, onGround: true },
};

// Dynamic garage upgrades read directly by physics & car renderer (zero React frame cost)
export const upgradeState = {
  paintColor: '#f8fafc', // Pearlescent White Indian 4x4 default
  boostTier: 1 as 1 | 2 | 3,
  boostDrainScale: 1.0,
  boostRechargeScale: 1.0,
  boostTopSpeedBonus: 0,
};

export const skyState = {
  timeOfDay: 10.6, // Bright late-morning Pune sun casting diagonal tree & wire shadows across FC Road
  preset: 'day' as TimePreset,
  nightFactor: 0.0,
  sunElevation: 0.78,
  sunDirX: 0.52,
  sunDirY: 0.78,
  sunDirZ: 0.34,
};

// Shared touch input state merged seamlessly with keyboard inside PlayerController
export const touchInput = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  boost: false,
};

// Shared performance / stats / pause flags updated with zero React re-renders
export const perfState = {
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  chunksLoaded: 0,
  lod0: 0,
  lod1: 0,
  lod2: 0,
  dprCap: 1.5,
  shadowsEnabled: true,
  shadowMapRes: 2048,
  planarReflectionActive: true,
  bloomActive: true,
  motionBlurEnabled: true,
  motionBlurActive: true,
  rallyHudVisible: false,
  inGulmargZone: false,
  colorGradePreset: 'default' as ColorGradePreset,
  pauseWorld: false,
  captureRequested: false,
};

export interface TeleportRequest {
  id: number;
  x: number;
  z: number;
  heading: number;
}
