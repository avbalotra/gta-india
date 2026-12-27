import { Camera, Moon, Sun, Sunset, X } from 'lucide-react';
import type { TimePreset } from '../state/worldState';

interface PhotoModeProps {
  fov: number;
  onChangeFov: (fov: number) => void;
  timePreset: TimePreset;
  onChangeTimePreset: (preset: TimePreset) => void;
  onCapture: () => void;
  onClose: () => void;
}

const PHOTO_LIGHTING: { id: TimePreset; label: string; icon: typeof Sun }[] = [
  { id: 'golden', label: 'Golden Hour', icon: Sunset },
  { id: 'day', label: 'Noon', icon: Sun },
  { id: 'night', label: 'Midnight', icon: Moon },
];

// Minimal cinematic Photo Mode overlay: all game HUD hidden, free orbit camera active
export function PhotoMode({
  fov,
  onChangeFov,
  timePreset,
  onChangeTimePreset,
  onCapture,
  onClose,
}: PhotoModeProps) {
  return (
    <>
      {/* Subtle cinematic framing badge top-left */}
      <div className="fixed top-4 left-4 z-30 glass-panel rounded-full px-4 py-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/80 pointer-events-none">
        <Camera className="w-3.5 h-3.5 text-amber-300" />
        <span>Photo Mode · Drag to Orbit</span>
      </div>

      {/* Exit Photo Mode button top-right */}
      <button
        type="button"
        onClick={onClose}
        title="Exit Photo Mode (P / Esc)"
        className="fixed top-4 right-4 z-30 glass-panel rounded-full px-3.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/85 hover:bg-white/15 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>Exit</span>
      </button>

      {/* Minimal Bottom Photo Strip */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-3 max-w-[94vw]">
        {/* Quick Lighting Presets */}
        <div className="flex items-center gap-1">
          {PHOTO_LIGHTING.map((opt) => {
            const Icon = opt.icon;
            const active = timePreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTimePreset(opt.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10px] font-semibold tracking-wide transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-white/75 hover:bg-white/12 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden sm:block h-5 w-[1px] bg-white/15" />

        {/* FOV / Zoom Slider */}
        <label className="flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-white/65">
          <span>FOV</span>
          <input
            type="range"
            min={28}
            max={78}
            step={1}
            value={fov}
            onChange={(e) => onChangeFov(Number(e.target.value))}
            className="w-24 accent-amber-400 cursor-pointer"
          />
          <span className="font-mono-tech text-white/90 w-6 text-right tabular-nums">{fov}</span>
        </label>

        <div className="hidden sm:block h-5 w-[1px] bg-white/15" />

        {/* Instant PNG Screenshot Download */}
        <button
          type="button"
          onClick={onCapture}
          className="rounded-xl px-3.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 hover:from-amber-200 hover:to-orange-300 active:scale-95 transition-all cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Capture PNG</span>
        </button>
      </div>
    </>
  );
}
