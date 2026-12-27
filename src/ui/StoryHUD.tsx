import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import {
  STORY_MISSION,
  beginStoryMission,
  closeStoryBriefing,
  exitStoryToRoam,
  getStoryMissionDef,
  openStoryBriefing,
  restartStoryMission,
  retryStoryCheckpoint,
} from '../gameplay/StoryMission';
import type { StorySnapshot } from '../gameplay/StoryMission';
import { WANTED_RULES } from '../gameplay/WantedSystem';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

interface StoryHUDProps {
  snap: StorySnapshot;
}

export function StoryHUD({ snap }: StoryHUDProps) {
  const storyDef = getStoryMissionDef();
  if (!storyDef) return null;

  const isActive =
    snap.phase === 'drive' ||
    snap.phase === 'complication' ||
    snap.phase === 'chase' ||
    snap.phase === 'escape' ||
    snap.phase === 'deliver';

  const actLabel =
    snap.phase === 'drive'
      ? 'Act 1 · Drive'
      : snap.phase === 'complication'
        ? 'Act 2 · Complication'
        : snap.phase === 'chase'
          ? 'Act 3 · Police Chase'
          : snap.phase === 'escape'
            ? 'Act 4 · Escaped'
            : 'Act 4 · Deliver';

  return (
    <>
      {/* IDLE START PROMPT right ahead on Gokhale Path */}
      {snap.phase === 'idle' && snap.nearStartBeacon && (
        <div className="fixed bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={openStoryBriefing}
            className="glass-panel rounded-full px-5 py-2.5 flex items-center gap-2.5 hover:bg-white/15 transition-all cursor-pointer shadow-[0_0_28px_rgba(251,191,36,0.35)]"
          >
            <span className="font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950">
              E
            </span>
            <span className="text-xs font-bold tracking-wide text-white">
              {STORY_MISSION.title} · {STORY_MISSION.titleLocal}
            </span>
            <span className="text-[10px] font-mono-tech text-emerald-300">
              ₹{STORY_MISSION.baseReward.toLocaleString('en-IN')}+
            </span>
          </button>
        </div>
      )}

      {/* BRIEFING OVERLAY (hides rest of HUD cleanly!) */}
      {snap.phase === 'briefing' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
          <div className="glass-panel rounded-3xl p-6 max-w-lg w-full flex flex-col gap-4 border border-amber-300/30">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 flex items-center justify-center font-bold text-slate-950 text-sm shrink-0">
                  {STORY_MISSION.characterInitials}
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.22em] text-amber-300 font-semibold">
                    {STORY_MISSION.character} · {STORY_MISSION.characterRole}
                  </div>
                  <h2 className="text-2xl font-bold text-white tracking-tight">
                    {STORY_MISSION.title}{' '}
                    <span className="text-base font-semibold text-amber-200/85">
                      ({STORY_MISSION.titleLocal})
                    </span>
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={closeStoryBriefing}
                aria-label="Close briefing"
                className="p-1 text-white/55 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-white/88">{STORY_MISSION.briefingText}</p>

            {/* Clear mission flow steps */}
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-white/80">
              {['Briefing', 'Drive', 'Complication', 'Police Chase', 'Escape', 'Reward'].map((s, idx) => (
                <span
                  key={s}
                  className={`px-2 py-0.5 rounded-full ${
                    idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-white/10'
                  }`}
                >
                  {s}
                </span>
              ))}
              <span className="ml-auto font-mono-tech text-amber-200">5–8 min · Limit 08:00</span>
            </div>

            {/* Explicit Wanted Rules */}
            <div className="rounded-xl bg-black/30 border border-white/10 p-3 flex flex-col gap-1">
              <div className="text-[9px] uppercase tracking-[0.2em] text-sky-300 font-bold mb-0.5 flex items-center gap-1.5">
                <ShieldAlert className="w-3 h-3" />
                <span>Police &amp; Wanted Rules</span>
              </div>
              {WANTED_RULES.summary.map((line) => (
                <div key={line} className="text-[11px] text-white/78">
                  • {line}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => beginStoryMission()}
                className="flex-1 rounded-full py-3 bg-gradient-to-r from-amber-300 to-orange-400 hover:from-amber-200 hover:to-orange-300 text-slate-950 text-xs font-bold uppercase tracking-[0.22em] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-slate-950" />
                <span>Start Mission</span>
              </button>
              <button
                type="button"
                onClick={closeStoryBriefing}
                className="px-5 py-3 rounded-full bg-white/8 hover:bg-white/15 text-white/80 text-xs font-semibold cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP-CENTER ACTIVE MISSION BAR (minimal & focused) */}
      {isActive && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[94vw]">
          <div className="glass-panel rounded-full px-5 py-2 flex items-center gap-3.5 border border-white/20">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300 shrink-0 flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5" />
              {actLabel}
            </span>
            <span className="text-xs font-semibold text-white truncate max-w-[260px] sm:max-w-[360px]">
              {snap.objective}
            </span>
            {snap.phase !== 'chase' && (
              <span className="font-mono-tech text-[11px] font-bold text-white/85 tabular-nums shrink-0">
                {snap.distanceMeters}m
              </span>
            )}
            <span
              className={`font-mono-tech text-xs font-bold tabular-nums shrink-0 ${
                snap.timeRemaining < 45 ? 'text-rose-300 animate-pulse' : 'text-amber-200'
              }`}
            >
              {formatClock(snap.timeRemaining)}
            </span>
            <button
              type="button"
              onClick={exitStoryToRoam}
              title="Abort Mission"
              className="p-0.5 text-white/50 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* WANTED / LOS STATUS STRIP (ONLY visible during active chase!) */}
          {snap.wantedStars > 0 && (
            <div
              className={`glass-panel rounded-full px-4 py-1 flex items-center gap-2.5 text-[11px] font-bold tracking-wide border ${
                snap.wantedInSight
                  ? 'border-rose-400/50 text-rose-200'
                  : 'border-sky-400/50 text-sky-200'
              }`}
            >
              <div className="flex items-center gap-0.5">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      snap.wantedStars >= s
                        ? 'text-amber-300 fill-amber-300 animate-pulse'
                        : 'text-white/25'
                    }`}
                  />
                ))}
              </div>
              {snap.wantedInSight ? (
                <span className="flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5 text-rose-300" />
                  IN SIGHT — Hide behind buildings
                </span>
              ) : (
                <span className="flex items-center gap-1 font-mono-tech">
                  <EyeOff className="w-3.5 h-3.5 text-sky-300" />
                  HIDDEN — {snap.wantedEscapeSec}s to escape
                </span>
              )}
            </div>
          )}

          {/* BUSTED METER (ONLY visible when a patrol car is actively pinning the player!) */}
          {snap.bustedProgress > 0.02 && (
            <div className="glass-panel rounded-full px-4 py-1.5 w-64 flex flex-col gap-1 border border-rose-500/60">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300 text-center">
                Getting Busted — Move!
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-rose-500"
                  style={{ width: `${Math.round(snap.bustedProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* SLOW-DOWN PICKUP / DROPOFF RING PROGRESS */}
      {isActive && snap.holdProgress > 0.01 && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-5 py-2 flex items-center gap-3 border border-emerald-400/40">
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-200">
            {snap.phase === 'deliver' ? 'Handing over lockbox…' : 'Collecting lockbox…'}
          </span>
          <div className="w-28 h-2 rounded-full bg-black/45 overflow-hidden">
            <div
              className="h-full bg-emerald-400"
              style={{ width: `${Math.round(snap.holdProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* MEERA KULKARNI COMMS SUBTITLE */}
      {isActive && snap.comms && (
        <div
          key={snap.comms.id}
          className="fixed bottom-6 sm:bottom-8 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-2xl px-4 py-2.5 max-w-[90vw] sm:max-w-md flex items-start gap-2.5 border border-white/15"
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-[10px] text-slate-950 shrink-0 mt-0.5"
            style={{ backgroundColor: snap.comms.accent }}
          >
            {STORY_MISSION.characterInitials}
          </span>
          <div className="flex flex-col">
            <span className="text-[9px] uppercase tracking-[0.2em] font-bold text-white/65">
              {snap.comms.speaker}
            </span>
            <span className="text-xs leading-snug text-white/95">{snap.comms.line}</span>
          </div>
        </div>
      )}

      {/* FAIL OVERLAY (BUSTED / TIME EXPIRED / VEHICLE DISABLED) */}
      {snap.phase === 'failed' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
          <div className="glass-panel rounded-3xl p-6 max-w-md w-full flex flex-col items-center text-center gap-4 border border-rose-400/40">
            <AlertTriangle className="w-10 h-10 text-rose-400" />
            <div>
              <div className="text-[10px] uppercase tracking-[0.28em] text-rose-300 font-bold">
                Mission Failed
              </div>
              <h2 className="text-3xl font-bold text-white mt-0.5">
                {snap.failReason === 'busted'
                  ? 'BUSTED'
                  : snap.failReason === 'vehicle_disabled'
                    ? 'VEHICLE DISABLED'
                    : 'TIME EXPIRED'}
              </h2>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">{snap.failTip}</p>
            <div className="text-[10px] text-white/55 font-mono-tech">
              Last Checkpoint: {snap.checkpointLabel}
            </div>
            <div className="flex flex-col w-full gap-2">
              <button
                type="button"
                onClick={retryStoryCheckpoint}
                className="w-full py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Checkpoint</span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={restartStoryMission}
                  className="flex-1 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                >
                  Restart Mission
                </button>
                <button
                  type="button"
                  onClick={exitStoryToRoam}
                  className="flex-1 py-2 rounded-full bg-white/5 hover:bg-white/12 text-white/75 text-xs font-semibold cursor-pointer"
                >
                  Exit to Roam
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REWARD / MISSION COMPLETE OVERLAY */}
      {snap.phase === 'completed' && snap.reward && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="glass-panel rounded-3xl p-6 max-w-md w-full flex flex-col items-center text-center gap-4 border border-emerald-400/40">
            <CheckCircle2 className="w-11 h-11 text-emerald-400" />
            <div>
              <div className="text-[10px] uppercase tracking-[0.28em] text-emerald-300 font-bold">
                Mission Complete · {STORY_MISSION.titleLocal}
              </div>
              <h2 className="text-3xl font-bold text-white mt-0.5">{STORY_MISSION.title}</h2>
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="px-3 py-1 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40 uppercase tracking-wider flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                {snap.reward.medal} Medal
              </span>
              <span className="font-mono-tech text-white/90">
                Time {formatClock(snap.reward.totalTimeSec)}
                {snap.reward.isNewBest ? ' · NEW BEST' : ''}
              </span>
            </div>

            <div className="w-full rounded-xl bg-black/30 border border-white/10 p-3 flex flex-col gap-1.5 text-xs">
              <div className="flex justify-between text-white/80">
                <span>Delivery Payout</span>
                <span className="font-mono-tech">₹{snap.reward.baseReward.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-sky-300">
                <span>Clean Patrol Escape</span>
                <span className="font-mono-tech">+₹{snap.reward.escapeBonus.toLocaleString('en-IN')}</span>
              </div>
              {snap.reward.speedBonus > 0 && (
                <div className="flex justify-between text-amber-300">
                  <span>Gold Time Bonus</span>
                  <span className="font-mono-tech">+₹{snap.reward.speedBonus.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-emerald-300 pt-1.5 border-t border-white/10 text-sm">
                <span>Total Earned</span>
                <span className="font-mono-tech">₹{snap.reward.totalCash.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="flex gap-2 w-full">
              <button
                type="button"
                onClick={exitStoryToRoam}
                className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 text-xs font-bold uppercase tracking-[0.2em] cursor-pointer"
              >
                Continue Roam
              </button>
              <button
                type="button"
                onClick={restartStoryMission}
                className="flex-1 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
              >
                Replay
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
