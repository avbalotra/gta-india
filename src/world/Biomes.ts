import * as THREE from 'three';
import { getActiveCity } from './ActiveCity';

// Live bounds/helpers driven 100% by the active CityPack — zero city-specific constants!
export const WORLD_BOUNDS = {
  get districtSize() {
    return getActiveCity().terrain.districtSize;
  },
  get terrainSize() {
    return getActiveCity().terrain.terrainSize;
  },
  get terrainSegments() {
    return getActiveCity().terrain.terrainSegments;
  },
  get horizonSkirtSize() {
    return getActiveCity().terrain.horizonSkirtSize;
  },
};

export interface FastTravelAnchor {
  id: string;
  label: string;
  subtitle: string;
  x: number;
  z: number;
  heading: number;
}

export function getFastTravelPoints(): FastTravelAnchor[] {
  return getActiveCity().fastTravel;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise(x: number, z: number): number {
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
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm(x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

export function getSmoothBaseHeight(x: number, z: number): number {
  const t = getActiveCity().terrain;
  const roll = (fbm(x * 0.0022 + 3.1, z * 0.0022 + 1.7, 2) - 0.5) * t.rollAmplitude;
  return t.baseElevation + roll;
}

export function getRawTerrainHeight(x: number, z: number): number {
  const base = getSmoothBaseHeight(x, z);
  const micro = (fbm(x * 0.015, z * 0.015, 2) - 0.5) * 0.16;
  return base + micro;
}

export function getStreetNameAt(_x: number, _z: number): string {
  return getActiveCity().roads.fallbackAreaName;
}

export function getTempAt(_x: number, _z: number): number {
  return getActiveCity().weather.defaultTempC;
}

export function getTerrainColor(
  x: number,
  _y: number,
  z: number,
  _ny: number,
  target: THREE.Color
): THREE.Color {
  const t = getActiveCity().terrain;
  const n1 = fbm(x * 0.009 + 4.2, z * 0.009 + 1.9, 3);
  const n2 = fbm(x * 0.032 - 2.3, z * 0.032 + 5.7, 2);
  const half = t.districtSize * 0.5;
  const edgeFade = smoothstep(half * 0.8, half * 1.18, Math.max(Math.abs(x), Math.abs(z)));

  let r = lerp(t.earthRgb[0], t.concreteRgb[0], smoothstep(0.32, 0.68, n1));
  let g = lerp(t.earthRgb[1], t.concreteRgb[1], smoothstep(0.32, 0.68, n1));
  let b = lerp(t.earthRgb[2], t.concreteRgb[2], smoothstep(0.32, 0.68, n1));

  const patch = smoothstep(0.46, 0.76, n2) * 0.45;
  r = lerp(r, t.grassRgb[0], patch);
  g = lerp(g, t.grassRgb[1], patch);
  b = lerp(b, t.grassRgb[2], patch);

  r = lerp(r, t.concreteRgb[0] * 0.94, edgeFade * 0.5);
  g = lerp(g, t.concreteRgb[1] * 0.94, edgeFade * 0.5);
  b = lerp(b, t.concreteRgb[2] * 0.94, edgeFade * 0.5);

  return target.setRGB(r, g, b);
}
