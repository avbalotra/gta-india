import type { CityPack, CitySummary } from './CityPack';

// Only lightweight metadata lives in the main bundle.
// Each city pack + its OpenStreetMap JSON is dynamically imported on demand when traveling!
export const CITY_SUMMARIES: CitySummary[] = [
  {
    id: 'pune',
    name: 'Pune',
    district: 'Deccan Gymkhana',
    tagline: 'Shaded avenues, Marathi shopfronts, chai tapris & "The Late Dabba" story mission.',
    areaLabel: '1.0 km² · 144 nodes',
    tempLabel: '28°C · Clear',
    trafficLabel: 'Hatchbacks & sedans',
    accentColor: '#f59e0b',
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    district: 'Churchgate & Marine Drive',
    tagline: 'Art Deco sea-facing facades, coastal breeze, taxi-heavy flow & Arabian Sea horizon.',
    areaLabel: '0.39 km² · 56 nodes',
    tempLabel: '31°C · Humid Haze',
    trafficLabel: 'Yellow-black taxis & city cars',
    accentColor: '#38bdf8',
  },
];

const packCache = new Map<string, CityPack>();

export async function loadCityPack(cityId: string): Promise<CityPack> {
  const cached = packCache.get(cityId);
  if (cached) return cached;

  let pack: CityPack;
  if (cityId === 'mumbai') {
    const mod = await import('./mumbai/mumbaiPack');
    pack = mod.MUMBAI_PACK;
  } else {
    const mod = await import('./pune/punePack');
    pack = mod.PUNE_PACK;
  }
  packCache.set(pack.id, pack);
  return pack;
}
