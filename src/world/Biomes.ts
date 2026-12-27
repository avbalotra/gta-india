import * as THREE from 'three';
import type { FastTravelId } from '../state/worldState';

// World coordinate convention:
// -Z = North (Himalayas), +Z = South (Kanyakumari)
// -X = West (Gujarat / Mumbai / Arabian Sea), +X = East (Kolkata / Northeast / Bay of Bengal)
// Sea level = y = 0

export const WORLD_BOUNDS = {
  minX: -560,
  maxX: 560,
  minZ: -640,
  maxZ: 640,
  terrainSize: 1850,
  terrainSegments: 224,
  oceanSize: 7000,
};

export type RegionId =
  | 'HIMALAYAS'
  | 'PUNJAB'
  | 'DELHI_NCR'
  | 'RAJASTHAN'
  | 'MUMBAI_COAST'
  | 'SOUTH_COAST'
  | 'EAST_DELTA'
  | 'NORTHEAST';

export interface RegionInfo {
  id: RegionId;
  name: string;
  subtitle: string;
  accent: string;
  mapColor: string;
}

export const REGIONS: Record<RegionId, RegionInfo> = {
  HIMALAYAS: {
    id: 'HIMALAYAS',
    name: 'HIMALAYAN PASS',
    subtitle: 'High Alpine Peaks · Northern Corridor',
    accent: '#93c5fd',
    mapColor: 'rgba(186, 210, 232, 0.72)',
  },
  PUNJAB: {
    id: 'PUNJAB',
    name: 'PUNJAB PLAINS',
    subtitle: 'Golden Mustard Fields · Grand Trunk Road',
    accent: '#facc15',
    mapColor: 'rgba(198, 178, 78, 0.72)',
  },
  DELHI_NCR: {
    id: 'DELHI_NCR',
    name: 'DELHI NCR',
    subtitle: 'Capital Boulevards · India Gate',
    accent: '#fb923c',
    mapColor: 'rgba(206, 130, 82, 0.74)',
  },
  RAJASTHAN: {
    id: 'RAJASTHAN',
    name: 'RAJASTHAN DESERT',
    subtitle: 'Thar Sand Dunes · Sandstone Forts',
    accent: '#f59e0b',
    mapColor: 'rgba(218, 162, 92, 0.76)',
  },
  MUMBAI_COAST: {
    id: 'MUMBAI_COAST',
    name: 'MUMBAI COAST',
    subtitle: 'Marine Drive · Arabian Sea Skyline',
    accent: '#38bdf8',
    mapColor: 'rgba(94, 152, 198, 0.74)',
  },
  SOUTH_COAST: {
    id: 'SOUTH_COAST',
    name: 'KERALA & GOA COAST',
    subtitle: 'Tropical Palms · Southern Cape Cliffs',
    accent: '#34d399',
    mapColor: 'rgba(48, 148, 98, 0.76)',
  },
  EAST_DELTA: {
    id: 'EAST_DELTA',
    name: 'KOLKATA DELTA',
    subtitle: 'River Channels · Steel Cantilever Bridge',
    accent: '#2dd4bf',
    mapColor: 'rgba(72, 156, 134, 0.74)',
  },
  NORTHEAST: {
    id: 'NORTHEAST',
    name: 'NORTHEAST HILLS',
    subtitle: 'Emerald Ridges · Eastern Mist',
    accent: '#4ade80',
    mapColor: 'rgba(52, 132, 82, 0.75)',
  },
};

// Iconic compressed mainland India silhouette (clockwise, [x, z])
export const INDIA_POLYGON: [number, number][] = [
  [-28, -530],
  [52, -510],
  [96, -460],
  [70, -398],
  [118, -342],
  [198, -290],
  [264, -274],
  [330, -274],
  [408, -286],
  [460, -238],
  [434, -180],
  [398, -132],
  [342, -142],
  [308, -86],
  [278, -14],
  [218, 38],
  [174, 102],
  [132, 168],
  [84, 248],
  [58, 348],
  [40, 434],
  [-18, 508],
  [-62, 466],
  [-108, 396],
  [-138, 306],
  [-170, 214],
  [-202, 132],
  [-230, 52],
  [-238, 8],
  [-228, -46],
  [-256, -84],
  [-298, -74],
  [-368, -96],
  [-418, -142],
  [-372, -190],
  [-422, -214],
  [-368, -270],
  [-310, -330],
  [-242, -392],
  [-178, -434],
  [-134, -482],
  [-86, -520],
];

// Sri Lanka teardrop island off the southeast coast for unmistakable geography
export const SRI_LANKA_POLYGON: [number, number][] = [
  [102, 488],
  [124, 514],
  [132, 548],
  [120, 578],
  [98, 582],
  [84, 558],
  [82, 522],
  [90, 496],
];

// Fast travel anchor spots facing scenic landmarks
export interface FastTravelAnchor {
  id: FastTravelId;
  label: string;
  regionId: RegionId;
  x: number;
  z: number;
  heading: number;
  pinX: number;
  pinZ: number;
}

export const FAST_TRAVEL_POINTS: FastTravelAnchor[] = [
  {
    id: 'north',
    label: 'North',
    regionId: 'HIMALAYAS',
    x: -78,
    z: -430,
    heading: -1.16, // facing east-northeast straight into the Himalayan snow pass & arch
    pinX: -12,
    pinZ: -446,
  },
  {
    id: 'delhi',
    label: 'Delhi',
    regionId: 'DELHI_NCR',
    x: 0,
    z: -136,
    heading: 0, // straight down tree-lined Kartavya Path toward India Gate
    pinX: 0,
    pinZ: -238,
  },
  {
    id: 'mumbai',
    label: 'Mumbai',
    regionId: 'MUMBAI_COAST',
    x: -206,
    z: 48,
    heading: 0.24, // dead-center on Marine Drive with Arabian Sea left & skyline right
    pinX: -216,
    pinZ: 10,
  },
  {
    id: 'south',
    label: 'South',
    regionId: 'SOUTH_COAST',
    x: -74,
    z: 392,
    heading: -2.42, // sweeping south toward Kanyakumari cape lighthouse & tropical coast
    pinX: -18,
    pinZ: 468,
  },
];

// Fast deterministic hash & 2D value noise (zero allocations)
export function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2D(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return value / norm;
}

export function ridgedNoise2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2D(x * freq, z * freq) * 2 - 1);
    value += n * n * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.5;
  }
  return value / norm;
}

// Signed distance to a closed 2D polygon: positive inside, negative outside
export function signedDistPolygon(x: number, z: number, poly: [number, number][]): number {
  let minDistSq = Infinity;
  let inside = false;
  const n = poly.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = poly[j][0];
    const az = poly[j][1];
    const bx = poly[i][0];
    const bz = poly[i][1];

    // Ray-cast parity check
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
      inside = !inside;
    }

    // Distance to segment
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1) : 0;
    const px = ax + t * dx;
    const pz = az + t * dz;
    const ex = x - px;
    const ez = z - pz;
    const dSq = ex * ex + ez * ez;
    if (dSq < minDistSq) minDistSq = dSq;
  }

  const dist = Math.sqrt(minDistSq);
  return inside ? dist : -dist;
}

// Organic slightly wavy coastline distance (positive inland, negative offshore)
export function signedDistToIndia(x: number, z: number): number {
  const warp = (fbm2D(x * 0.011, z * 0.011, 2) - 0.5) * 14;
  // Keep Mumbai Marine Drive bay smooth & clean for the waterfront road
  const mumbaiCalm = smoothstep(85, 22, Math.hypot(x + 216, z - 8));
  const dMain = signedDistPolygon(x, z, INDIA_POLYGON) + warp * (1 - mumbaiCalm * 0.75);
  const dLanka = signedDistPolygon(x, z, SRI_LANKA_POLYGON) + warp * 0.3;
  return Math.max(dMain, dLanka);
}

// Hooghly / Sundarbans delta river centerline curve near Kolkata (East)
// Carves below sea level so the steel cantilever bridge crosses real shimmering water!
export const DELTA_RIVER_POINTS: [number, number][] = [
  [128, -112],
  [168, -94],
  [212, -88],
  [252, -82], // Bridge crossing right here!
  [292, -62],
  [335, -35],
];

export function distanceToDeltaRiver(x: number, z: number): number {
  let minSq = Infinity;
  for (let i = 0; i < DELTA_RIVER_POINTS.length - 1; i++) {
    const [ax, az] = DELTA_RIVER_POINTS[i];
    const [bx, bz] = DELTA_RIVER_POINTS[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
    const ex = x - (ax + t * dx);
    const ez = z - (az + t * dz);
    const dSq = ex * ex + ez * ez;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

// Region classification for RegionBanner & MiniMap
export function getRegionAt(x: number, z: number): RegionInfo {
  if (z < -362) return REGIONS.HIMALAYAS;
  if (x > 292 && z < -105) return REGIONS.NORTHEAST;
  if (x > 165 && z >= -165 && z < 45) return REGIONS.EAST_DELTA;
  if (z > 135) return REGIONS.SOUTH_COAST;
  if (x < -158 && z >= -62 && z <= 135) return REGIONS.MUMBAI_COAST;
  if (Math.hypot(x, z + 195) < 92) return REGIONS.DELHI_NCR;
  if (x < -118 && z < -45 && z >= -362) return REGIONS.RAJASTHAN;
  if (x >= -150 && x < 120 && z >= -362 && z < -258) return REGIONS.PUNJAB;
  if (z < -125 && x <= 185) return REGIONS.DELHI_NCR;
  if (x > 140) return REGIONS.EAST_DELTA;
  if (x < -100) return REGIONS.RAJASTHAN;
  return REGIONS.SOUTH_COAST;
}

// Authentic GTA RP street/boulevard name & ambient temperature per world position
export function getStreetNameAt(x: number, z: number): string {
  if (z < -390) return 'Rohtang Pass';
  if (z < -350) return 'Manali-Leh Hwy';
  if (x < -194 && z > -46 && z < 68) return 'Marine Drive';
  if (x < -158 && z >= 68 && z <= 135) return 'Bandra Coast Rd';
  if (x < -105 && z > 155 && z <= 275) return 'Candolim Lane';
  if (z > 435) return 'Cape Comorin Blvd';
  if (z > 275 && x < 0) return 'Malabar Beach Rd';
  if (z > 135) return 'NH-44 Coastal Hwy';
  if (Math.abs(x) < 38 && z > -215 && z < -70) return 'Kartavya Path';
  if (Math.hypot(x, z + 238) < 42) return 'India Gate Circle';
  if (Math.hypot(x, z + 195) < 125) return 'Sector 17 Blvd';
  if (x < -118 && z < -45) return 'Jaipur Heritage Rd';
  if (x >= -150 && x < 120 && z >= -362 && z < -258) return 'GT Road';
  if (x > 292 && z < -105) return 'Kaziranga Hill Rd';
  if (x > 165 && z >= -165 && z < 45) return 'Howrah Bridge Rd';
  return 'Grand Bharat Hwy';
}

export function getTempAt(x: number, z: number): number {
  const reg = getRegionAt(x, z).id;
  if (reg === 'HIMALAYAS') return 14;
  if (reg === 'RAJASTHAN') return 34;
  if (reg === 'NORTHEAST') return 22;
  if (reg === 'PUNJAB') return 27;
  if (reg === 'MUMBAI_COAST') return 29;
  if (reg === 'SOUTH_COAST') return 30;
  return 29;
}

export interface BiomeWeights {
  himalayas: number;
  punjab: number;
  delhi: number;
  rajasthan: number;
  mumbai: number;
  south: number;
  eastDelta: number;
  northeast: number;
}

export function getBiomeWeights(x: number, z: number): BiomeWeights {
  const himalayas = smoothstep(-320, -415, z) * smoothstep(235, 95, Math.abs(x - 10));
  const punjab =
    smoothstep(-235, -305, z) *
    smoothstep(-415, -355, z) *
    smoothstep(185, 35, Math.abs(x + 65));
  const delhi = smoothstep(138, 62, Math.hypot(x, z + 195));
  const rajasthan =
    smoothstep(-80, -210, x) * smoothstep(-390, -295, z) * smoothstep(15, -90, z);
  const mumbai = smoothstep(118, 42, Math.hypot(x + 206, z - 12));
  const south = smoothstep(85, 215, z);
  const northeast = smoothstep(230, 325, x) * smoothstep(-60, -165, z);
  const eastDelta = smoothstep(135, 225, x) * smoothstep(85, -35, z) * (1 - northeast * 0.7);

  return { himalayas, punjab, delhi, rajasthan, mumbai, south, eastDelta, northeast };
}

// Smooth base elevation BEFORE jagged peaks & road flattening — used to compute smooth highway grades
export function getSmoothBaseHeight(x: number, z: number): number {
  const dist = signedDistToIndia(x, z);
  if (dist < -28) return -14;

  const landMask = smoothstep(-10, 26, dist);
  const innerRise = smoothstep(4, 72, dist);
  const w = getBiomeWeights(x, z);

  // Subtle Deccan / mainland plateau base (~5m)
  let h = 3.2 + innerRise * 4.2 + (fbm2D(x * 0.008, z * 0.008, 3) - 0.5) * 3.5;

  // Himalayan mountain pass climbs smoothly up to ~26m along northern ridge
  h += w.himalayas * 22;

  // Punjab plains flat golden floor
  h = lerp(h, 5.2, w.punjab * 0.75);

  // Delhi NCR flat ceremonial plateau
  h = lerp(h, 6.0, w.delhi * 0.92);

  // Rajasthan gentle dune elevation
  h += w.rajasthan * 3.2;

  // Mumbai coastal promenade right near sea level (3.8m)
  h = lerp(h, 3.8, w.mumbai * 0.85);

  // Southern hills / coastal cliffs (7-12m inland, dramatic drop at coast!)
  h += w.south * innerRise * 5.0;

  // Northeast lush rolling hills
  h += w.northeast * (7 + fbm2D(x * 0.012 + 4, z * 0.012 - 2, 3) * 14);

  // East delta flatlands dipping low toward river
  h = lerp(h, 3.4, w.eastDelta * 0.65);

  return lerp(-8.5, h, landMask);
}

// Detailed un-flattened terrain height (peaks, dunes, cliffs, river channel)
export function getRawTerrainHeight(x: number, z: number): number {
  const dist = signedDistToIndia(x, z);
  if (dist < -55) return -16;

  const w = getBiomeWeights(x, z);

  // Dramatic steep cliffs along the South Kerala/Goa coastline!
  const cliffBoost = w.south * smoothstep(2, 22, dist) * 6.5;
  const landEdge = smoothstep(-8, 22 - w.south * 8, dist);
  const seabedSlope = smoothstep(-55, -2, dist);
  const innerRise = smoothstep(4, 68, dist);

  let h = 2.8 + innerRise * 3.8 + cliffBoost;
  h += (fbm2D(x * 0.009, z * 0.009, 3) - 0.5) * 4.5 * innerRise;

  // Jagged snow-capped Himalayan peaks!
  if (w.himalayas > 0.01) {
    const ridge = ridgedNoise2D(x * 0.018 + 1.3, z * 0.02 + 2.1, 4);
    const finePeak = ridgedNoise2D(x * 0.042, z * 0.042, 3);
    // Keep the very outer crown super dramatic and sharp
    const peakEnvelope = smoothstep(-345, -470, z);
    const peaks = (ridge * 68 + finePeak * 22) * (0.45 + peakEnvelope * 0.85);
    h += w.himalayas * (16 + peaks * smoothstep(4, 38, dist));
  }

  // Western Ghats gentle ridge running down the interior west side of South India
  const ghatsMask = smoothstep(55, 16, Math.abs(x + 125 - (z - 190) * 0.25)) * smoothstep(80, 185, z) * smoothstep(445, 340, z);
  h += ghatsMask * ridgedNoise2D(x * 0.024, z * 0.022, 3) * 18;

  // Rajasthan sculpted desert dunes (directional wind ripples)
  if (w.rajasthan > 0.01) {
    const duneWave = Math.sin(x * 0.075 + z * 0.032 + fbm2D(x * 0.02, z * 0.02, 2) * 3.8);
    const duneHeight = (duneWave * 0.5 + 0.5) * 9.5 + fbm2D(x * 0.016, z * 0.016, 3) * 8;
    h += w.rajasthan * duneHeight * smoothstep(10, 38, dist);
  }

  // Punjab flat agricultural plains with tiny gentle undulations
  h = lerp(h, 5.2 + (noise2D(x * 0.02, z * 0.02) - 0.5) * 1.2, w.punjab * 0.78);

  // Delhi NCR flat manicured plateau
  h = lerp(h, 6.0, w.delhi * 0.94);

  // Mumbai coastal shelf + gentle Malabar hill accent east of skyline
  h = lerp(h, 3.8, w.mumbai * 0.88);
  const malabarBump = smoothstep(32, 0, Math.hypot(x + 165, z - 28)) * 10;
  h += malabarBump;

  // Northeast rolling misty emerald hills
  if (w.northeast > 0.01) {
    const neHills = ridgedNoise2D(x * 0.018 + 9, z * 0.018 - 4, 3) * 28 + fbm2D(x * 0.012, z * 0.012, 3) * 18;
    h += w.northeast * neHills * smoothstep(6, 42, dist);
  }

  // East Delta / Sundarbans low floodplains
  h = lerp(h, 3.0 + (noise2D(x * 0.025, z * 0.025) - 0.5) * 1.6, w.eastDelta * 0.7);

  // Carve the Hooghly/Sundarbans Delta river channel right below sea level
  const riverDist = distanceToDeltaRiver(x, z);
  const riverCut = smoothstep(26, 12, riverDist) * smoothstep(118, 152, x);
  if (riverCut > 0.001) {
    h = lerp(h, -4.6, riverCut);
  }

  const submergedBase = lerp(-16, -2.6, seabedSlope);
  return lerp(submergedBase, h, landEdge);
}

// Compute painterly vertex color for terrain surface given position, elevation, and slope
export function getTerrainColor(
  x: number,
  y: number,
  z: number,
  normalY: number,
  target: THREE.Color
): THREE.Color {
  const dist = signedDistToIndia(x, z);
  const w = getBiomeWeights(x, z);
  const n = fbm2D(x * 0.032, z * 0.032, 2);

  // Base rich savanna/plateau green-olive
  let r = 0.24 + n * 0.06;
  let g = 0.42 + n * 0.07;
  let b = 0.21 + n * 0.04;

  // Punjab golden-mustard & emerald striped farmland patchwork!
  if (w.punjab > 0.02) {
    const fieldX = Math.floor((x + z * 0.2) * 0.055);
    const fieldZ = Math.floor((z - x * 0.15) * 0.055);
    const patch = hash2(fieldX, fieldZ);
    const isMustard = patch > 0.46;
    const pr = isMustard ? 0.82 : 0.30;
    const pg = isMustard ? 0.68 : 0.54;
    const pb = isMustard ? 0.18 : 0.21;
    r = lerp(r, pr, w.punjab * 0.85);
    g = lerp(g, pg, w.punjab * 0.85);
    b = lerp(b, pb, w.punjab * 0.85);
  }

  // Delhi warm sandstone-trimmed urban lawns
  if (w.delhi > 0.02) {
    const lawn = 0.88 + n * 0.12;
    r = lerp(r, 0.34 * lawn, w.delhi * 0.72);
    g = lerp(g, 0.50 * lawn, w.delhi * 0.72);
    b = lerp(b, 0.27 * lawn, w.delhi * 0.72);
  }

  // Rajasthan warm terracotta/ochre sand dunes
  if (w.rajasthan > 0.02) {
    const ripple = Math.sin(x * 0.15 + z * 0.07) * 0.04;
    r = lerp(r, 0.84 + ripple + n * 0.06, w.rajasthan * 0.94);
    g = lerp(g, 0.63 + ripple * 0.7 + n * 0.05, w.rajasthan * 0.94);
    b = lerp(b, 0.38 + n * 0.04, w.rajasthan * 0.94);
  }

  // Mumbai coastal urban earth & palm grass
  if (w.mumbai > 0.02) {
    r = lerp(r, 0.33, w.mumbai * 0.55);
    g = lerp(g, 0.42, w.mumbai * 0.55);
    b = lerp(b, 0.35, w.mumbai * 0.55);
  }

  // South Kerala / Goa lush deep tropical emerald
  if (w.south > 0.02) {
    r = lerp(r, 0.14 + n * 0.05, w.south * 0.85);
    g = lerp(g, 0.44 + n * 0.09, w.south * 0.85);
    b = lerp(b, 0.19 + n * 0.04, w.south * 0.85);
  }

  // East Delta rich jade floodplain
  if (w.eastDelta > 0.02) {
    r = lerp(r, 0.18 + n * 0.05, w.eastDelta * 0.75);
    g = lerp(g, 0.45 + n * 0.06, w.eastDelta * 0.75);
    b = lerp(b, 0.27 + n * 0.04, w.eastDelta * 0.75);
  }

  // Northeast misty deep-pine rolling hills
  if (w.northeast > 0.02) {
    r = lerp(r, 0.13 + n * 0.05, w.northeast * 0.82);
    g = lerp(g, 0.39 + n * 0.08, w.northeast * 0.82);
    b = lerp(b, 0.22 + n * 0.04, w.northeast * 0.82);
  }

  // Himalayan rocky slopes & crisp snow caps
  const steep = smoothstep(0.92, 0.62, normalY);
  if (w.himalayas > 0.02 || y > 18) {
    const rockFactor = clamp(steep * (0.45 + w.himalayas * 0.7) + smoothstep(18, 30, y) * 0.45, 0, 1);
    r = lerp(r, 0.39 + n * 0.06, rockFactor);
    g = lerp(g, 0.38 + n * 0.05, rockFactor);
    b = lerp(b, 0.42 + n * 0.06, rockFactor);

    // Crisp sunlit snow caps on high Himalayan peaks (keep cliff faces slightly exposed!)
    const snowLine = 27 + (n - 0.5) * 9 - w.himalayas * 4;
    const snowFactor = smoothstep(snowLine, snowLine + 11, y) * smoothstep(0.45, 0.78, normalY) * smoothstep(0.05, 0.35, w.himalayas);
    r = lerp(r, 0.94, snowFactor);
    g = lerp(g, 0.96, snowFactor);
    b = lerp(b, 0.99, snowFactor);
  } else {
    // Exposed warm sandstone cliff rock on steep South coastal cliffs & Ghats
    const cliffRock = steep * 0.7;
    r = lerp(r, 0.48, cliffRock);
    g = lerp(g, 0.37, cliffRock);
    b = lerp(b, 0.29, cliffRock);
  }

  // Warm sandy golden beaches & riverbanks near sea level
  const beachMask = smoothstep(2.9, 0.4, y) * smoothstep(-3.0, -0.1, y) * (1 - steep * 0.75);
  const sandR = 0.85;
  const sandG = 0.74;
  const sandB = 0.52;
  r = lerp(r, sandR, beachMask * 0.9);
  g = lerp(g, sandG, beachMask * 0.9);
  b = lerp(b, sandB, beachMask * 0.9);

  // Subtle wet dark shoreline right at waterline + bright turquoise shallow seabed
  if (y < 0.2) {
    const wet = smoothstep(0.2, -1.8, y);
    r = lerp(r, 0.26, wet);
    g = lerp(g, 0.48, wet);
    b = lerp(b, 0.46, wet);
  }

  // Darken deep ocean floor slightly for rich contrast
  if (dist < -22) {
    const deep = smoothstep(-22, -55, dist);
    r = lerp(r, 0.05, deep);
    g = lerp(g, 0.16, deep);
    b = lerp(b, 0.28, deep);
  }

  return target.setRGB(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
}

// Bake a 256x256 DataTexture encoding normalized signed distance to India's coast
// for ultra-smooth animated turquoise lagoons and lapping shoreline foam in the water shader!
export function createCoastDistanceTexture(): {
  texture: THREE.DataTexture;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
} {
  const size = 256;
  const minX = -560;
  const maxX = 560;
  const minZ = -660;
  const maxZ = 660;
  const data = new Uint8Array(size * size * 4);

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1);
    const z = lerp(minZ, maxZ, v);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const x = lerp(minX, maxX, u);

      let dist = signedDistToIndia(x, z);
      // Include carved Hooghly delta river as negative distance (water!)
      const rDist = distanceToDeltaRiver(x, z);
      if (x > 120 && rDist < 19) {
        const riverWaterDist = rDist - 17;
        if (riverWaterDist < dist) dist = riverWaterDist;
      }

      // Map signed distance [-90, +90] -> [0, 255] (128 = exact shoreline)
      const norm = clamp((dist + 90) / 180, 0, 1);
      const byte = Math.round(norm * 255);
      const idx = (py * size + px) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { texture, bounds: { minX, maxX, minZ, maxZ } };
}
