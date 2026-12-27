import { Compass, Loader2, MapPin, Thermometer, X } from 'lucide-react';
import type { CitySummary } from '../cities/CityPack';

interface TravelScreenProps {
  cities: CitySummary[];
  activeCityId: string;
  loadingCityId: string | null;
  onSelectCity: (cityId: string) => void;
  onClose: () => void;
}

export function TravelScreen({
  cities,
  activeCityId,
  loadingCityId,
  onSelectCity,
  onClose,
}: TravelScreenProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-4">
      <div className="glass-panel rounded-3xl p-6 max-w-2xl w-full flex flex-col gap-5 border border-white/15">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.28em] text-amber-300 font-bold flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              <span>District Travel</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
              Choose a City Data Pack
            </h2>
            <p className="text-xs text-white/65 mt-1">
              Each city loads separately with its own OpenStreetMap roads, building kit, props, traffic mix, weather &amp; procedural audio.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingCityId !== null}
            onClick={onClose}
            aria-label="Close travel screen"
            className="p-1.5 rounded-full bg-white/8 hover:bg-white/16 text-white/75 hover:text-white cursor-pointer disabled:opacity-35"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {cities.map((c) => {
            const isCurrent = c.id === activeCityId;
            const isLoading = c.id === loadingCityId;
            return (
              <button
                key={c.id}
                type="button"
                disabled={loadingCityId !== null}
                onClick={() => (isCurrent ? onClose() : onSelectCity(c.id))}
                className={`text-left rounded-2xl p-4 border transition-all flex flex-col gap-2.5 cursor-pointer disabled:opacity-75 ${
                  isCurrent
                    ? 'bg-white/14 border-amber-300/60'
                    : 'bg-white/5 hover:bg-white/12 border-white/12 hover:border-white/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.accentColor }}
                    />
                    <span className="text-lg font-bold text-white">{c.name}</span>
                  </div>
                  <span
                    className={`text-[9px] font-bold uppercase tracking-[0.18em] px-2 py-0.5 rounded-full ${
                      isLoading
                        ? 'bg-sky-400/25 text-sky-200'
                        : isCurrent
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {isLoading ? 'Loading…' : isCurrent ? 'Current' : 'Travel'}
                  </span>
                </div>

                <div className="text-[11px] font-semibold text-white/85 flex items-center gap-1.5">
                  <MapPin className="w-3 h-3 text-white/55" />
                  <span>{c.district}</span>
                </div>

                <p className="text-[11px] leading-relaxed text-white/68">{c.tagline}</p>

                <div className="mt-auto pt-2 border-t border-white/10 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono-tech text-white/70">
                  <span>{c.areaLabel}</span>
                  <span className="flex items-center gap-0.5">
                    <Thermometer className="w-3 h-3" />
                    {c.tempLabel}
                  </span>
                  <span>{c.trafficLabel}</span>
                </div>

                {isLoading && (
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-sky-300 pt-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading {c.name} district pack…</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
