import { useEffect, useRef } from 'react';
import { perfState, vehicleState } from '../state/worldState';

interface RallyHUDProps {
  visible: boolean;
}

const PHASES = ['P4', 'P3', 'P2', 'P1'] as const;

// Minimal optional top frosted-glass Rally strip showing phase P4-P1, speed bar & km/h readout
// Updated directly via rAF DOM refs for zero React per-frame overhead!
export function RallyHUD({ visible }: RallyHUDProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const phaseRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const show = visible || perfState.inGulmargZone;
      if (rootRef.current) {
        rootRef.current.style.opacity = show ? '1' : '0';
        rootRef.current.style.transform = show ? 'translate(-50%, 0)' : 'translate(-50%, -12px)';
      }
      if (show) {
        const kmh = vehicleState.speedKmh;
        if (speedRef.current) {
          speedRef.current.textContent = String(kmh).padStart(3, '0');
        }
        if (barRef.current) {
          const pct = Math.min(100, Math.round((kmh / 190) * 100));
          barRef.current.style.width = `${pct}%`;
          barRef.current.style.background = vehicleState.isBoosting
            ? 'linear-gradient(90deg, #38bdf8, #e0f2fe)'
            : kmh > 130
              ? 'linear-gradient(90deg, #f59e0b, #fb7185)'
              : 'linear-gradient(90deg, #fbbf24, #fde68a)';
        }
        // Map gear / speed tier cleanly across P4 (cruise) -> P1 (full rally attack!)
        const activeIdx =
          kmh >= 140 ? 3 : kmh >= 95 ? 2 : kmh >= 50 ? 1 : 0;
        for (let i = 0; i < 4; i++) {
          const el = phaseRefs.current[i];
          if (!el) continue;
          if (i === activeIdx) {
            el.className = 'px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold text-[10px] tracking-wider shadow';
          } else {
            el.className = 'px-1.5 py-0.5 rounded bg-white/10 text-white/55 font-semibold text-[10px] tracking-wider';
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  return (
    <div
      ref={rootRef}
      className="fixed top-4 left-1/2 z-20 pointer-events-none glass-panel rounded-xl px-3.5 py-1.5 flex items-center gap-3 transition-all duration-300"
      style={{ opacity: 0, transform: 'translate(-50%, -12px)' }}
    >
      <div className="flex flex-col leading-none">
        <span className="text-[8px] uppercase tracking-[0.22em] text-amber-300/90 font-bold">
          Gulmarg Rally
        </span>
        <div className="flex items-center gap-1 mt-1">
          {PHASES.map((p, i) => (
            <span
              key={p}
              ref={(el) => {
                phaseRefs.current[i] = el;
              }}
              className="px-1.5 py-0.5 rounded bg-white/10 text-white/55 font-semibold text-[10px] tracking-wider"
            >
              {p}
            </span>
          ))}
        </div>
      </div>

      <div className="w-28 sm:w-36 h-2 rounded-full bg-black/40 overflow-hidden">
        <div
          ref={barRef}
          className="h-full rounded-full transition-[width] duration-75"
          style={{ width: '0%', background: '#fbbf24' }}
        />
      </div>

      <div className="flex items-baseline gap-1 font-mono-tech text-white">
        <span ref={speedRef} className="text-lg font-bold tabular-nums leading-none">
          000
        </span>
        <span className="text-[9px] uppercase text-white/65 tracking-wider">km/h</span>
      </div>
    </div>
  );
}
