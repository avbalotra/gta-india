import type { CityPack } from '../cities/CityPack';
import { PUNE_PACK } from '../cities/pune/punePack';

// Active city state read generically by all engine, world, audio, traffic & UI modules.
// Note: imports PUNE_PACK only as initial synchronous fallback for Node unit scripts;
// in the browser App.tsx loads packs lazily via loadCityPack() in src/cities/registry.ts!
let activeCity: CityPack = PUNE_PACK;
const listeners = new Set<(pack: CityPack) => void>();

export function getActiveCity(): CityPack {
  return activeCity;
}

export function setActiveCity(pack: CityPack) {
  activeCity = pack;
  listeners.forEach((fn) => fn(pack));
}

export function subscribeActiveCity(listener: (pack: CityPack) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
