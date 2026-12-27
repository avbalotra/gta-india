import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flame,
  Megaphone,
} from 'lucide-react';
import { touchInput } from '../state/worldState';

interface MobileControlsProps {
  onHorn: () => void;
}

// Clean semi-transparent glassmorphic touch controls shown ONLY on touch devices or narrow viewports (<768px)
export function MobileControls({ onHorn }: MobileControlsProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const check = () => {
      const isTouch =
        'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setVisible(isTouch || window.innerWidth < 768);
    };
    check();
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('resize', check);
      // Safety reset when unmounting
      touchInput.forward = false;
      touchInput.backward = false;
      touchInput.left = false;
      touchInput.right = false;
      touchInput.handbrake = false;
      touchInput.boost = false;
    };
  }, []);

  if (!visible) return null;

  const bind = (key: keyof typeof touchInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      touchInput[key] = true;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      touchInput[key] = false;
    },
    onPointerCancel: () => {
      touchInput[key] = false;
    },
    style: { touchAction: 'none' as const },
  });

  return (
    <div
      className="fixed inset-x-0 bottom-20 z-20 flex items-end justify-between px-4 pointer-events-none select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Left Side — Steering Pads */}
      <div className="flex items-center gap-2.5 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer left"
          {...bind('left')}
          className="glass-panel w-14 h-14 rounded-2xl flex items-center justify-center text-white/90 active:bg-amber-400/40 active:scale-95 transition-transform"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <button
          type="button"
          aria-label="Steer right"
          {...bind('right')}
          className="glass-panel w-14 h-14 rounded-2xl flex items-center justify-center text-white/90 active:bg-amber-400/40 active:scale-95 transition-transform"
        >
          <ArrowRight className="w-6 h-6" />
        </button>
      </div>

      {/* Right Side — Boost, Horn, Brake/Drift & Gas */}
      <div className="flex flex-col items-end gap-2 pointer-events-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Honk horn"
            onPointerDown={(e) => {
              e.preventDefault();
              onHorn();
            }}
            style={{ touchAction: 'none' }}
            className="glass-panel w-11 h-11 rounded-xl flex items-center justify-center text-amber-300 active:bg-amber-400/35 active:scale-95"
          >
            <Megaphone className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Nitro boost"
            {...bind('boost')}
            className="glass-panel w-11 h-11 rounded-xl flex items-center justify-center text-cyan-300 active:bg-cyan-400/35 active:scale-95"
          >
            <Flame className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Handbrake drift"
            {...bind('handbrake')}
            className="glass-panel px-2.5 h-11 rounded-xl flex items-center justify-center text-[10px] font-bold tracking-wider uppercase text-amber-200 active:bg-amber-400/35 active:scale-95"
          >
            Drift
          </button>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Brake or reverse"
            {...bind('backward')}
            className="glass-panel w-14 h-14 rounded-2xl flex items-center justify-center text-rose-300 active:bg-rose-500/35 active:scale-95 transition-transform"
          >
            <ArrowDown className="w-6 h-6" />
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            {...bind('forward')}
            className="glass-panel w-16 h-16 rounded-2xl flex items-center justify-center text-emerald-300 border-emerald-400/30 active:bg-emerald-400/35 active:scale-95 transition-transform"
          >
            <ArrowUp className="w-7 h-7" />
          </button>
        </div>
      </div>
    </div>
  );
}
