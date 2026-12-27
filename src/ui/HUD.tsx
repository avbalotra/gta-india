import { useEffect, useRef } from 'react';
import {
  Award,
  Clock,
  Coffee,
  Fuel,
  Heart,
  Landmark,
  Palette,
  Sun,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { getStreetNameAt, getTempAt } from '../world/Biomes';
import { findNearestEdge, findNearestNode } from '../world/RoadGraph';
import { skyState, vehicleState } from '../state/worldState';
import type { HeadlightMode, TimePreset } from '../state/worldState';

interface HUDProps {
  cash: number;
  bank: number;
  level: number;
  xp: number; // 0..1000
  timePreset: TimePreset;
  onChangeTimePreset: (preset: TimePreset) => void;
  audioMuted: boolean;
  onToggleAudio: () => void;
  headlightMode: HeadlightMode;
  onToggleHeadlights: () => void;
  onResetCar: () => void;
  onHorn: () => void;
  onToggleGarage: () => void;
  onTogglePhotoMode: () => void;
  onToggleSettings: () => void;
  garageOpen: boolean;
}

// Curved white arc gauge geometry (sweeps 230° around bottom-right radial cluster!)
const ARC_RADIUS = 52;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
const ARC_SWEEP = ARC_CIRCUMFERENCE * (230 / 360);

export function HUD({
  cash,
  bank,
  level,
  xp,
  onToggleGarage,
  onToggleSettings,
}: HUDProps) {
  const clockRef = useRef<HTMLSpanElement>(null);
  const tempRef = useRef<HTMLSpanElement>(null);
  const streetRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const fuelPctRef = useRef<HTMLSpanElement>(null);
  const arcFillRef = useRef<SVGCircleElement>(null);
  const staminaBarRef = useRef<HTMLDivElement>(null);
  const healthBarRef = useRef<HTMLDivElement>(null);

  // Direct 60 FPS DOM updates — crisp floating Roleplay typography with ZERO React re-renders!
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const kmh = vehicleState.speedKmh;
      if (speedRef.current) {
        speedRef.current.textContent = String(kmh).padStart(3, '0');
      }
      if (gearRef.current) {
        gearRef.current.textContent = vehicleState.gear;
      }
      if (fuelPctRef.current) {
        fuelPctRef.current.textContent = `${Math.round(vehicleState.fuelPct)}%`;
      }
      if (arcFillRef.current) {
        const ratio = Math.min(1, kmh / 220);
        const offset = ARC_SWEEP * (1 - ratio);
        arcFillRef.current.style.strokeDashoffset = offset.toFixed(2);
        arcFillRef.current.style.stroke = vehicleState.isBoosting
          ? '#fde047'
          : kmh > 170
            ? '#fb923c'
            : '#ffffff';
      }
      if (staminaBarRef.current) {
        staminaBarRef.current.style.width = `${Math.round(vehicleState.boostFuel * 100)}%`;
      }
      if (healthBarRef.current) {
        healthBarRef.current.style.width = `${Math.round(vehicleState.vehicleHealth)}%`;
      }
      if (clockRef.current) {
        const h = Math.floor(skyState.timeOfDay) % 24;
        const m = Math.floor((skyState.timeOfDay - Math.floor(skyState.timeOfDay)) * 60);
        clockRef.current.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      if (tempRef.current) {
        tempRef.current.textContent = `${getTempAt(vehicleState.x, vehicleState.z)}°C`;
      }
      if (streetRef.current) {
        const nn = findNearestNode(vehicleState.x, vehicleState.z);
        if (nn.dist <= nn.node.radius + 2.0 && nn.node.kind === 'roundabout_node') {
          streetRef.current.textContent = 'India Gate Circle';
        } else {
          const ne = findNearestEdge(vehicleState.x, vehicleState.z);
          streetRef.current.textContent =
            ne.dist < 32 ? ne.edge.name : getStreetNameAt(vehicleState.x, vehicleState.z);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const xpPct = Math.max(4, Math.min(100, Math.round((xp / 1000) * 100)));

  return (
    <>
      {/* TOP-LEFT: Floating Ultra-Clean Weather / Time / Cash / Bank + Bold Street Name + [K] Hint */}
      <div className="fixed top-4 left-4 sm:top-5 sm:left-5 z-20 flex flex-col items-start gap-0.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-white rp-shadow tracking-wide">
          <span className="flex items-center gap-1">
            <Sun className="w-3.5 h-3.5 text-amber-300 rp-drop" />
            <span ref={tempRef} className="tabular-nums">29°C</span>
          </span>
          <span className="flex items-center gap-1 text-white/90">
            <Clock className="w-3 h-3 text-white/80 rp-drop" />
            <span ref={clockRef} className="font-mono-tech tabular-nums">11:00</span>
          </span>
          <span className="flex items-center gap-1 text-emerald-300">
            <Wallet className="w-3 h-3 rp-drop" />
            <span className="font-mono-tech tabular-nums">₹{cash.toLocaleString('en-IN')}</span>
          </span>
          <span className="hidden sm:flex items-center gap-1 text-white/85">
            <Landmark className="w-3 h-3 text-white/75 rp-drop" />
            <span className="font-mono-tech tabular-nums">₹{bank.toLocaleString('en-IN')}</span>
          </span>
        </div>

        {/* Large bold floating street / zone name */}
        <div
          ref={streetRef}
          className="text-2xl sm:text-3xl font-bold tracking-tight text-white rp-shadow leading-tight mt-0.5"
        >
          Kartavya Path
        </div>

        {/* Subtle clickable pill hint */}
        <button
          type="button"
          onClick={onToggleSettings}
          className="pointer-events-auto mt-1 px-2.5 py-0.5 rounded-full bg-slate-900/30 backdrop-blur-sm text-[9px] font-semibold uppercase tracking-[0.16em] text-white/90 hover:bg-slate-900/55 transition-all cursor-pointer rp-shadow border border-white/15"
        >
          Show Hotkeys [K]
        </button>
      </div>

      {/* BOTTOM-CENTER: Clean Floating RP Status Bar (Icons + Yellow Boost + Coral Integrity + XP Track) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 hidden md:flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-3 rp-drop">
          {/* Compact RP utility icon strip */}
          <div className="flex items-center gap-2 text-white/85">
            <Coffee className="w-3.5 h-3.5" aria-label="Chai stamina" />
            <Fuel className="w-3.5 h-3.5" aria-label="Fuel" />
            <button
              type="button"
              onClick={onToggleGarage}
              title="Garage (G)"
              className="hover:text-amber-300 transition-colors cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
            </button>
            <Users className="w-3.5 h-3.5" aria-label="Crew" />
            <Award className="w-3.5 h-3.5" aria-label="Rewards" />
          </div>

          {/* Two thin crisp progress bars: Yellow Stamina/Boost & Coral Vehicle Integrity */}
          <div className="flex flex-col gap-1 w-32">
            <div className="flex items-center gap-1.5">
              <Zap className="w-2.5 h-2.5 text-yellow-300 shrink-0" />
              <div className="h-[3.5px] flex-1 rounded-full bg-black/35 overflow-hidden">
                <div
                  ref={staminaBarRef}
                  className="h-full rounded-full bg-yellow-300 shadow-[0_0_6px_rgba(253,224,71,0.75)]"
                  style={{ width: '100%' }}
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Heart className="w-2.5 h-2.5 text-rose-400 shrink-0" />
              <div className="h-[3.5px] flex-1 rounded-full bg-black/35 overflow-hidden">
                <div
                  ref={healthBarRef}
                  className="h-full rounded-full bg-rose-400"
                  style={{ width: '96%' }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Thin subtle XP track + centered LVL label */}
        <div className="flex flex-col items-center gap-0.5 w-44">
          <div className="w-full h-[2.5px] rounded-full bg-black/35 overflow-hidden">
            <div
              className="h-full rounded-full bg-white/90"
              style={{ width: `${xpPct}%` }}
            />
          </div>
          <span className="text-[9px] font-bold tracking-[0.22em] text-white/95 rp-shadow">
            LVL {level}
          </span>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Clean Floating Curved White Arc Radial Speedometer */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-6 z-20 hidden sm:flex items-center justify-center w-[132px] h-[132px] rp-drop pointer-events-none">
        <svg viewBox="0 0 132 132" className="w-full h-full">
          {/* Background curved arc track */}
          <circle
            cx="66"
            cy="66"
            r={ARC_RADIUS}
            fill="none"
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${ARC_SWEEP} ${ARC_CIRCUMFERENCE}`}
            transform="rotate(145 66 66)"
          />
          {/* Live animated white/amber speed arc */}
          <circle
            ref={arcFillRef}
            cx="66"
            cy="66"
            r={ARC_RADIUS}
            fill="none"
            stroke="#ffffff"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${ARC_SWEEP} ${ARC_CIRCUMFERENCE}`}
            strokeDashoffset={ARC_SWEEP}
            transform="rotate(145 66 66)"
          />
        </svg>

        {/* Center digital readout + gear circle + fuel % */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span
            ref={speedRef}
            className="font-mono-tech text-[34px] font-bold leading-none tracking-tight text-white tabular-nums rp-shadow"
          >
            000
          </span>
          <span className="text-[8px] font-semibold uppercase tracking-[0.22em] text-white/75 mt-0.5">
            km/h
          </span>
          <div className="flex items-center gap-2 mt-1.5">
            <span
              ref={gearRef}
              className="w-5 h-5 rounded-full bg-white text-slate-950 font-mono-tech text-[10px] font-bold flex items-center justify-center shadow"
            >
              N
            </span>
            <span className="flex items-center gap-0.5 text-[10px] font-mono-tech text-white/90 font-semibold rp-shadow">
              <Fuel className="w-2.5 h-2.5 text-amber-300" />
              <span ref={fuelPctRef}>82%</span>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
