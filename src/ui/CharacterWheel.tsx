import { useEffect, useState } from 'react';
import {
  CHARACTER_ORDER,
  CHARACTER_PROFILES,
  INTERIOR_ENTRANCES,
  characterRuntime,
  requestSwitchCharacter,
  subscribeCharacterState,
} from '../characters/CharacterSystem';

// Translucent GTA-style Character Wheel (hold Alt or Tab quick-switch) + floating [F] / [E] prompt pills
export function CharacterWheel() {
  const [wheelOpen, setWheelOpen] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => subscribeCharacterState(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'AltLeft' || e.code === 'AltRight') {
        e.preventDefault();
        setWheelOpen(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'AltLeft' || e.code === 'AltRight') {
        setWheelOpen(false);
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  const activeInterior = characterRuntime.activeInterior
    ? INTERIOR_ENTRANCES.find((e) => e.id === characterRuntime.activeInterior)
    : null;

  return (
    <>
      {/* Translucent Character Selection Wheel (Hold Alt) */}
      {wheelOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px]">
          <div className="glass-panel rounded-full p-5 flex items-center gap-4 border border-white/25 shadow-2xl">
            {CHARACTER_ORDER.map((id) => {
              const p = CHARACTER_PROFILES[id];
              const isAct = id === characterRuntime.activeId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    requestSwitchCharacter(id);
                    setWheelOpen(false);
                  }}
                  className={`w-28 h-28 rounded-full flex flex-col items-center justify-center text-center p-2 transition-all cursor-pointer border ${
                    isAct
                      ? 'bg-white/20 border-amber-300 scale-105'
                      : 'bg-slate-900/55 border-white/15 hover:bg-white/15'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-black text-slate-950 mb-1"
                    style={{ background: p.accent }}
                  >
                    {p.name[0]}
                  </div>
                  <span className="text-xs font-bold text-white leading-tight">{p.name}</span>
                  <span className="text-[8px] text-white/70 leading-tight mt-0.5">{p.role}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Subtle Floating Interaction Prompts ([F] Enter Vehicle, [E] Enter Interior, or Inside Action) */}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
        {characterRuntime.actionToast && (
          <div className="glass-panel px-3.5 py-1.5 rounded-full text-[11px] font-semibold text-amber-200 border border-amber-400/35">
            {characterRuntime.actionToast.text}
          </div>
        )}

        {activeInterior ? (
          <div className="glass-panel px-4 py-2 rounded-2xl flex items-center gap-3 text-[11px] text-white border border-white/20">
            <span className="font-bold text-amber-300">{activeInterior.title}</span>
            <span className="text-white/70">[Enter] {activeInterior.actionLabel}</span>
            <span className="text-white/55">· [E] Exit</span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {characterRuntime.nearVehicleId && !characterRuntime.inVehicle && (
              <div className="glass-panel px-3 py-1 rounded-full text-[11px] font-semibold text-white border border-sky-400/35">
                <span className="text-sky-300 font-mono-tech mr-1.5">[F]</span>
                Enter {characterRuntime.nearVehicleLabel}
              </div>
            )}
            {characterRuntime.nearInteriorId && (
              <div className="glass-panel px-3 py-1 rounded-full text-[11px] font-semibold text-white border border-amber-400/35">
                <span className="text-amber-300 font-mono-tech mr-1.5">[E]</span>
                Enter {characterRuntime.nearInteriorLabel}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
