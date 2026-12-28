export type CharacterId = 'kabir' | 'aarav' | 'meera';
export type VehicleClass = 'suv' | 'sedan' | 'hatchback' | 'bike' | 'auto' | 'truck';
export type InteriorId = 'hotel' | 'mart' | 'chai' | 'showroom';

export interface VehicleHandlingSpec {
  id: VehicleClass;
  label: string;
  maxFwdSpeed: number;     // m/s normal
  boostMaxSpeed: number;   // m/s boost
  accel: number;           // m/s^2
  brakeForce: number;      // m/s^2
  lateralGrip: number;
  turnAuthority: number;
  leanScale: number;       // motorcycle lean / SUV body roll
  collisionRadius: number;
  doorOffsetX: number;     // exit offset to the left/right
  priceTag?: string;
}

export const REAL_VEHICLE_SPECS: Record<VehicleClass, VehicleHandlingSpec> = {
  suv: {
    id: 'suv',
    label: 'Thar 4x4 SUV',
    maxFwdSpeed: 39.0,
    boostMaxSpeed: 52.8,
    accel: 23.5,
    brakeForce: 44,
    lateralGrip: 9.0,
    turnAuthority: 1.0,
    leanScale: 1.0,
    collisionRadius: 1.65,
    doorOffsetX: -2.05,
  },
  sedan: {
    id: 'sedan',
    label: 'Executive Sedan',
    maxFwdSpeed: 42.5,
    boostMaxSpeed: 55.0,
    accel: 25.5,
    brakeForce: 48,
    lateralGrip: 11.2,
    turnAuthority: 1.04,
    leanScale: 0.65,
    collisionRadius: 1.65,
    doorOffsetX: -1.95,
  },
  hatchback: {
    id: 'hatchback',
    label: 'City Hatchback',
    maxFwdSpeed: 36.5,
    boostMaxSpeed: 47.0,
    accel: 22.0,
    brakeForce: 46,
    lateralGrip: 10.6,
    turnAuthority: 1.15,
    leanScale: 0.78,
    collisionRadius: 1.48,
    doorOffsetX: -1.85,
  },
  bike: {
    id: 'bike',
    label: 'Sportbike 600',
    maxFwdSpeed: 46.5,
    boostMaxSpeed: 58.0,
    accel: 32.0,
    brakeForce: 52,
    lateralGrip: 12.2,
    turnAuthority: 1.28,
    leanScale: 2.8, // authentic bike banking into corners!
    collisionRadius: 0.95,
    doorOffsetX: -1.35,
  },
  auto: {
    id: 'auto',
    label: 'Auto-Rickshaw',
    maxFwdSpeed: 22.5,
    boostMaxSpeed: 29.5,
    accel: 16.5,
    brakeForce: 38,
    lateralGrip: 8.2,
    turnAuthority: 1.38,
    leanScale: 1.35,
    collisionRadius: 1.25,
    doorOffsetX: -1.65,
  },
  truck: {
    id: 'truck',
    label: 'Highway Truck',
    maxFwdSpeed: 27.5,
    boostMaxSpeed: 34.0,
    accel: 11.5,
    brakeForce: 26,
    lateralGrip: 6.4,
    turnAuthority: 0.68,
    leanScale: 0.55,
    collisionRadius: 2.35,
    doorOffsetX: -2.4,
  },
};

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  role: string;
  starterVehicleId: string;
  accent: string;
  skinColor: string;
  topColor: string;
  pantsColor: string;
  shoeColor: string;
  hairColor: string;
  hasSunglasses?: boolean;
  hasBackpack?: boolean;
  hasBlazer?: boolean;
}

export interface CharacterLiveState {
  id: CharacterId;
  x: number;
  y: number;
  z: number;
  heading: number;
  inVehicle: boolean;
  vehicleId: string | null;
  movingSpeed: number;
  health: number;
  stamina: number;
}

export interface FleetVehicleInstance {
  id: string;
  kind: VehicleClass;
  name: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  color: string;
  accentColor: string;
}

export interface InteriorEntrance {
  id: InteriorId;
  title: string;
  subtitle: string;
  actionLabel: string;
  x: number;
  z: number;
  exitHeading: number;
  accentColor: string;
  roomOrigin: [number, number, number];
}

export const CHARACTER_PROFILES: Record<CharacterId, CharacterProfile> = {
  kabir: {
    id: 'kabir',
    name: 'Kabir',
    role: 'Ex-Street Racer · Deccan',
    starterVehicleId: 'fleet_suv',
    accent: '#f59e0b',
    skinColor: '#c68d60',
    topColor: '#1e242b',
    pantsColor: '#27323f',
    shoeColor: '#e2e8f0',
    hairColor: '#141210',
    hasSunglasses: true,
  },
  aarav: {
    id: 'aarav',
    name: 'Aarav',
    role: 'Tech Courier · Expressway',
    starterVehicleId: 'fleet_bike',
    accent: '#38bdf8',
    skinColor: '#d0986d',
    topColor: '#ea580c',
    pantsColor: '#1f2937',
    shoeColor: '#0284c7',
    hairColor: '#1c1816',
    hasBackpack: true,
  },
  meera: {
    id: 'meera',
    name: 'Meera',
    role: 'Fixer · Grand Hotel',
    starterVehicleId: 'fleet_sedan',
    accent: '#2dd4bf',
    skinColor: '#d6a278',
    topColor: '#0f766e',
    pantsColor: '#334155',
    shoeColor: '#18181b',
    hairColor: '#1a1412',
    hasBlazer: true,
  },
};

export const CHARACTER_ORDER: CharacterId[] = ['kabir', 'aarav', 'meera'];

export const INTERIOR_ENTRANCES: InteriorEntrance[] = [
  {
    id: 'hotel',
    title: 'Grand Deccan Hotel',
    subtitle: 'Lobby · Rest & Save',
    actionLabel: 'Rest & Restore Health (Free)',
    x: -146,
    z: -24,
    exitHeading: Math.PI * 0.5,
    accentColor: '#f59e0b',
    roomOrigin: [0, -80, 0],
  },
  {
    id: 'mart',
    title: 'Deccan Mart',
    subtitle: 'Convenience Store',
    actionLabel: 'Buy Energy Drink (₹150 · Full Boost)',
    x: -33,
    z: -42,
    exitHeading: Math.PI * 0.5,
    accentColor: '#38bdf8',
    roomOrigin: [42, -80, 0],
  },
  {
    id: 'chai',
    title: 'Katta Chai Cafe',
    subtitle: 'Masala Chai & Snacks',
    actionLabel: 'Sip Masala Chai (₹50 · Full Health & Boost)',
    x: -14,
    z: -74,
    exitHeading: -Math.PI * 0.5,
    accentColor: '#fb923c',
    roomOrigin: [84, -80, 0],
  },
  {
    id: 'showroom',
    title: 'Apex Auto Showroom',
    subtitle: 'Garage & Vehicle Swap',
    actionLabel: 'Open Garage & Paint Studio',
    x: -144,
    z: 86,
    exitHeading: Math.PI * 0.5,
    accentColor: '#a855f7',
    roomOrigin: [126, -80, 0],
  },
];

// Initial 6 detailed drivable fleet vehicles parked logically around Pune / Expressway
export function createInitialFleetVehicles(): FleetVehicleInstance[] {
  return [
    { id: 'fleet_suv', kind: 'suv', name: 'Thar 4x4 SUV', x: -23.5, y: 0.4, z: -12, heading: 0.08, color: '#f8fafc', accentColor: '#181c22' },
    { id: 'fleet_bike', kind: 'bike', name: 'Sportbike 600', x: -158, y: 0.4, z: 128, heading: 0.02, color: '#ea580c', accentColor: '#1e293b' },
    { id: 'fleet_sedan', kind: 'sedan', name: 'Executive Sedan', x: -135, y: 0.4, z: -18, heading: -0.15, color: '#1e293b', accentColor: '#cbd5e1' },
    { id: 'fleet_hatch', kind: 'hatchback', name: 'City Hatchback', x: -142, y: 0.4, z: 98, heading: Math.PI * 0.5, color: '#0284c7', accentColor: '#e2e8f0' },
    { id: 'fleet_auto', kind: 'auto', name: 'Auto-Rickshaw', x: -16, y: 0.4, z: -60, heading: 0.08, color: '#15803d', accentColor: '#facc15' },
    { id: 'fleet_truck', kind: 'truck', name: 'Highway Truck', x: -182, y: 0.4, z: 192, heading: 0, color: '#b91c1c', accentColor: '#f59e0b' },
  ];
}

export const characterRuntime = {
  activeId: 'kabir' as CharacterId,
  activeVehicleKind: 'suv' as VehicleClass,
  activeVehicleId: 'fleet_suv' as string | null,
  inVehicle: true,
  activeInterior: null as InteriorId | null,
  nearVehicleId: null as string | null,
  nearVehicleLabel: null as string | null,
  nearInteriorId: null as InteriorId | null,
  nearInteriorLabel: null as string | null,
  nearInteriorAction: false,

  // GTA-style aerial character switch camera transition
  switching: false,
  switchTimer: 0,
  switchDuration: 1.35,
  switchFrom: { x: -23.5, y: 0.4, z: -12 },
  switchTo: { x: -23.5, y: 0.4, z: -12 },
  pendingTargetId: null as CharacterId | null,
  pendingTeleportVehicle: null as { x: number; z: number; heading: number; kind: VehicleClass; id: string } | null,
  actionToast: null as { text: string; timer: number } | null,

  // Dynamic live character & fleet registries
  characters: {
    kabir: { id: 'kabir', x: -23.5, y: 0.4, z: -12, heading: 0.08, inVehicle: true, vehicleId: 'fleet_suv', movingSpeed: 0, health: 100, stamina: 100 },
    aarav: { id: 'aarav', x: -158, y: 0.4, z: 128, heading: 0.02, inVehicle: true, vehicleId: 'fleet_bike', movingSpeed: 0, health: 100, stamina: 100 },
    meera: { id: 'meera', x: -135, y: 0.4, z: -18, heading: -0.15, inVehicle: true, vehicleId: 'fleet_sedan', movingSpeed: 0, health: 100, stamina: 100 },
  } as Record<CharacterId, CharacterLiveState>,

  fleet: createInitialFleetVehicles(),
};

type Listener = () => void;
const listeners = new Set<Listener>();
export function subscribeCharacterState(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function notifyCharacterState() {
  listeners.forEach((fn) => fn());
}

export function triggerActionToast(text: string) {
  characterRuntime.actionToast = { text, timer: 2.8 };
  notifyCharacterState();
}

export function requestSwitchCharacter(targetId: CharacterId) {
  if (targetId === characterRuntime.activeId || characterRuntime.switching) return;
  if (characterRuntime.activeInterior) {
    characterRuntime.activeInterior = null;
  }
  const from = characterRuntime.characters[characterRuntime.activeId];
  const to = characterRuntime.characters[targetId];
  characterRuntime.switching = true;
  characterRuntime.switchTimer = 0;
  characterRuntime.pendingTargetId = targetId;
  characterRuntime.switchFrom = { x: from.x, y: from.y, z: from.z };
  characterRuntime.switchTo = { x: to.x, y: to.y, z: to.z };
  notifyCharacterState();
}

export function cycleCharacter() {
  const idx = CHARACTER_ORDER.indexOf(characterRuntime.activeId);
  const next = CHARACTER_ORDER[(idx + 1) % CHARACTER_ORDER.length];
  requestSwitchCharacter(next);
}

export function completeSwitchCharacter() {
  const nextId = characterRuntime.pendingTargetId;
  if (!nextId) return;
  characterRuntime.activeId = nextId;
  characterRuntime.pendingTargetId = null;
  const ch = characterRuntime.characters[nextId];
  characterRuntime.inVehicle = ch.inVehicle;
  characterRuntime.activeVehicleId = ch.vehicleId;

  if (ch.inVehicle && ch.vehicleId) {
    const fv = characterRuntime.fleet.find((v) => v.id === ch.vehicleId);
    if (fv) {
      characterRuntime.activeVehicleKind = fv.kind;
      characterRuntime.pendingTeleportVehicle = {
        x: fv.x,
        z: fv.z,
        heading: fv.heading,
        kind: fv.kind,
        id: fv.id,
      };
    }
  }
  notifyCharacterState();
}
