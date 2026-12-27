import type { StoryPackData } from '../cities/CityPack';
import { getActiveCity } from '../world/ActiveCity';
import { findRoadPath } from '../world/RoadPathfinder';
import { awardCash } from './MissionSystem';
import { clearWantedLevel, setStoryWanted, wantedRuntime } from './WantedSystem';

// Complete original 5–8 minute story mission state machine driven strictly by active CityPack.story.

export type StoryPhase =
  | 'idle'
  | 'briefing'
  | 'drive'
  | 'complication'
  | 'chase'
  | 'escape'
  | 'deliver'
  | 'failed'
  | 'completed';

export type FailReason = 'busted' | 'time_expired' | 'vehicle_disabled';
export type CheckpointKey = 'start' | 'complication' | 'escaped';

export interface StoryComms {
  id: number;
  speaker: string;
  line: string;
  accent: string;
  ttl: number;
}

export interface StoryCheckpointSave {
  key: CheckpointKey;
  label: string;
  phase: 'drive' | 'complication' | 'deliver';
  wpIndex: number;
  x: number;
  z: number;
  heading: number;
  timeRemaining: number;
}

export interface StoryRewardSummary {
  totalTimeSec: number;
  baseReward: number;
  escapeBonus: number;
  speedBonus: number;
  totalCash: number;
  medal: 'gold' | 'silver' | 'bronze';
  isNewBest: boolean;
}

export type StoryWaypoint = StoryPackData['waypoints'][number];

// Dynamically reads the active CityPack's story data (zero hardcoded city names/coordinates!)
export function getStoryMissionDef(): StoryPackData | null {
  return getActiveCity().story ?? null;
}

// Live compatibility proxy reading active city story (fallback safe empty structure if a city omits a story)
export const STORY_MISSION: StoryPackData = new Proxy({} as StoryPackData, {
  get(_target, prop: keyof StoryPackData) {
    const active = getStoryMissionDef();
    if (active) return active[prop];
    if (prop === 'waypoints') return [];
    if (prop === 'startBeacon') return { x: 99999, z: 99999, radius: 0 };
    if (prop === 'timeLimitSec') return 480;
    return '';
  },
});

const BEST_TIME_KEY = 'india_roam_pune_story_best_v1';

function loadBestTime(): number | null {
  try {
    const raw = localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function saveBestTime(sec: number) {
  try {
    localStorage.setItem(BEST_TIME_KEY, String(Math.round(sec)));
  } catch {
    // ignore storage errors
  }
}

export interface StorySnapshot {
  phase: StoryPhase;
  objective: string;
  wpIndex: number;
  totalWaypoints: number;
  distanceMeters: number;
  timeRemaining: number;
  elapsed: number;
  holdProgress: number; // 0..1 when stopping inside pickup/dropoff ring
  checkpointLabel: string;
  nearStartBeacon: boolean;
  comms: StoryComms | null;
  failReason: FailReason | null;
  failTip: string;
  reward: StoryRewardSummary | null;
  bestTimeSec: number | null;
  wantedStars: number;
  wantedInSight: boolean;
  wantedEscapeSec: number;
  bustedProgress: number;
  hasLastKnown: boolean;
}

// Mutable 60 FPS runtime read by MiniMap, 3D arrow & MissionMarkers
export const storyRuntime = {
  phase: 'idle' as StoryPhase,
  wpIndex: 0,
  timeRemaining: STORY_MISSION.timeLimitSec,
  elapsed: 0,
  holdProgress: 0,
  distanceMeters: 0,
  nearStartBeacon: false,
  comms: null as StoryComms | null,
  failReason: null as FailReason | null,
  reward: null as StoryRewardSummary | null,
  bestTimeSec: loadBestTime(),
  checkpoint: null as StoryCheckpointSave | null,
  routePoints: [] as [number, number][],
  arrowTarget: null as { x: number; z: number; color: string } | null,
  repathTimer: 0,
  escapeBannerTimer: 0,
  pendingTeleport: null as { x: number; z: number; heading: number } | null,
};

let commsSeq = 1;
let uiPushTimer = 0;
const listeners = new Set<(snap: StorySnapshot) => void>();

function getObjectiveText(): string {
  const def = getStoryMissionDef();
  const wp = def?.waypoints[storyRuntime.wpIndex];
  switch (storyRuntime.phase) {
    case 'drive':
      return wp ? `Head to ${wp.label}` : 'Follow the road route';
    case 'complication':
      return wp ? `Evade ahead — head to ${wp.label}` : 'Keep moving!';
    case 'chase':
      return wantedRuntime.isInSight
        ? 'SPOTTED — Break line of sight behind buildings!'
        : `HIDDEN — Stay out of sight (${Math.ceil(wantedRuntime.escapeTimer)}s)`;
    case 'escape':
      return wp ? `Patrol lost! Head calmly to ${wp.label}` : 'Patrol lost!';
    case 'deliver':
      return wp ? `Deliver to ${wp.label} and stop` : 'Deliver and stop';
    default:
      return '';
  }
}

function getFailTip(reason: FailReason | null): string {
  if (reason === 'busted') {
    return 'Keep moving around sharp street corners—police can only arrest you if you stay under 8 km/h inside their sightline.';
  }
  if (reason === 'vehicle_disabled') {
    return 'Avoid head-on collisions at high speed; brake cleanly before junctions and speed breakers.';
  }
  return 'Follow the glowing yellow road-graph route line on the minimap and the 3D overhead chevron to save time.';
}

function getSnapshot(): StorySnapshot {
  return {
    phase: storyRuntime.phase,
    objective: getObjectiveText(),
    wpIndex: storyRuntime.wpIndex,
    totalWaypoints: STORY_MISSION.waypoints.length,
    distanceMeters: Math.round(storyRuntime.distanceMeters),
    timeRemaining: storyRuntime.timeRemaining,
    elapsed: storyRuntime.elapsed,
    holdProgress: storyRuntime.holdProgress,
    checkpointLabel: storyRuntime.checkpoint?.label ?? 'Start',
    nearStartBeacon: storyRuntime.nearStartBeacon,
    comms: storyRuntime.comms ? { ...storyRuntime.comms } : null,
    failReason: storyRuntime.failReason,
    failTip: getFailTip(storyRuntime.failReason),
    reward: storyRuntime.reward ? { ...storyRuntime.reward } : null,
    bestTimeSec: storyRuntime.bestTimeSec,
    wantedStars: wantedRuntime.stars,
    wantedInSight: wantedRuntime.isInSight,
    wantedEscapeSec: Math.ceil(wantedRuntime.escapeTimer),
    bustedProgress: wantedRuntime.bustedProgress,
    hasLastKnown: wantedRuntime.hasLastKnown,
  };
}

function notify() {
  const snap = getSnapshot();
  listeners.forEach((fn) => fn(snap));
}

export function subscribeStoryMission(listener: (snap: StorySnapshot) => void): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

function pushComms(line: string, accent = '#fbbf24', ttl = 6.5) {
  storyRuntime.comms = {
    id: commsSeq++,
    speaker: STORY_MISSION.character,
    line,
    accent,
    ttl,
  };
  notify();
}

export function isStoryWorldPaused(): boolean {
  return (
    storyRuntime.phase === 'briefing' ||
    storyRuntime.phase === 'failed' ||
    storyRuntime.phase === 'completed'
  );
}

export function isStoryActive(): boolean {
  return (
    storyRuntime.phase === 'drive' ||
    storyRuntime.phase === 'complication' ||
    storyRuntime.phase === 'chase' ||
    storyRuntime.phase === 'escape' ||
    storyRuntime.phase === 'deliver'
  );
}

export function openStoryBriefing() {
  if (!getStoryMissionDef() || isStoryActive()) return;
  storyRuntime.phase = 'briefing';
  storyRuntime.failReason = null;
  storyRuntime.reward = null;
  notify();
}

export function closeStoryBriefing() {
  if (storyRuntime.phase === 'briefing') {
    storyRuntime.phase = 'idle';
    notify();
  }
}

export function beginStoryMission(
  playerX = getActiveCity().spawn.x,
  playerZ = getActiveCity().spawn.z,
  playerHeading = getActiveCity().spawn.heading
) {
  const def = getStoryMissionDef();
  if (!def) return;
  clearWantedLevel();
  wantedRuntime.missionManaged = true;
  storyRuntime.phase = 'drive';
  storyRuntime.wpIndex = 0;
  storyRuntime.timeRemaining = def.timeLimitSec;
  storyRuntime.elapsed = 0;
  storyRuntime.holdProgress = 0;
  storyRuntime.failReason = null;
  storyRuntime.reward = null;
  storyRuntime.repathTimer = 0;
  storyRuntime.escapeBannerTimer = 0;
  storyRuntime.checkpoint = {
    key: 'start',
    label: `${getActiveCity().roads.fallbackAreaName} Start`,
    phase: 'drive',
    wpIndex: 0,
    x: playerX,
    z: playerZ,
    heading: playerHeading,
    timeRemaining: def.timeLimitSec,
  };
  updateRouteAndArrow(playerX, playerZ);
  pushComms(def.introLine, '#f59e0b', 6.5);
  notify();
}

export function retryStoryCheckpoint(): { x: number; z: number; heading: number } | null {
  const cp = storyRuntime.checkpoint;
  const def = getStoryMissionDef();
  const spawn = getActiveCity().spawn;
  if (!cp || !def) {
    beginStoryMission(spawn.x, spawn.z, spawn.heading);
    return { x: spawn.x, z: spawn.z, heading: spawn.heading };
  }
  clearWantedLevel();
  wantedRuntime.missionManaged = true;
  storyRuntime.phase = cp.phase;
  storyRuntime.wpIndex = cp.wpIndex;
  storyRuntime.timeRemaining = Math.max(120, cp.timeRemaining);
  storyRuntime.holdProgress = 0;
  storyRuntime.failReason = null;
  storyRuntime.repathTimer = 0;
  storyRuntime.escapeBannerTimer = 0;
  storyRuntime.pendingTeleport = { x: cp.x, z: cp.z, heading: cp.heading };

  if (cp.key === 'complication') {
    pushComms(def.complicationLine, '#38bdf8', 6.5);
  } else if (cp.key === 'escaped') {
    pushComms(def.escapeLine, '#34d399', 6.0);
  } else {
    pushComms(def.introLine, '#f59e0b', 6.0);
  }

  updateRouteAndArrow(cp.x, cp.z);
  notify();
  return { x: cp.x, z: cp.z, heading: cp.heading };
}

export function restartStoryMission() {
  const spawn = getActiveCity().spawn;
  clearWantedLevel();
  wantedRuntime.missionManaged = true;
  storyRuntime.pendingTeleport = { x: spawn.x, z: spawn.z, heading: spawn.heading };
  beginStoryMission(spawn.x, spawn.z, spawn.heading);
}

export function exitStoryToRoam() {
  clearWantedLevel();
  wantedRuntime.missionManaged = false;
  storyRuntime.phase = 'idle';
  storyRuntime.wpIndex = 0;
  storyRuntime.holdProgress = 0;
  storyRuntime.failReason = null;
  storyRuntime.reward = null;
  storyRuntime.comms = null;
  storyRuntime.routePoints = [];
  storyRuntime.arrowTarget = null;
  notify();
}

export function failStoryMission(reason: FailReason) {
  if (!isStoryActive()) return;
  clearWantedLevel();
  wantedRuntime.missionManaged = false;
  storyRuntime.phase = 'failed';
  storyRuntime.failReason = reason;
  storyRuntime.routePoints = [];
  storyRuntime.arrowTarget = null;
  storyRuntime.comms = null;
  notify();
}

function updateRouteAndArrow(playerX: number, playerZ: number) {
  if (storyRuntime.phase === 'chase') {
    // No single destination waypoint during active chase — hide route line to focus on stealth!
    storyRuntime.routePoints = [];
    storyRuntime.arrowTarget = null;
    storyRuntime.distanceMeters = 0;
    return;
  }

  const wp = STORY_MISSION.waypoints[storyRuntime.wpIndex];
  if (!wp) {
    storyRuntime.routePoints = [];
    storyRuntime.arrowTarget = null;
    storyRuntime.distanceMeters = 0;
    return;
  }

  const res = findRoadPath(playerX, playerZ, wp.x, wp.z, true);
  storyRuntime.routePoints = res.points;
  storyRuntime.distanceMeters = res.totalDist;

  // Pick a point ~18–30m ahead along the real road path for the 3D overhead chevron
  let targetX = wp.x;
  let targetZ = wp.z;
  for (let i = 1; i < res.points.length; i++) {
    const [px, pz] = res.points[i];
    if (Math.hypot(px - playerX, pz - playerZ) >= 18) {
      targetX = px;
      targetZ = pz;
      break;
    }
  }
  storyRuntime.arrowTarget = { x: targetX, z: targetZ, color: wp.color };
}

export interface StoryStepCallbacks {
  onCheckpoint?: () => void;
  onAlert?: () => void;
  onComplete?: () => void;
  onFail?: () => void;
}

export function stepStoryMission(
  dtRaw: number,
  playerX: number,
  playerZ: number,
  playerHeading: number,
  playerSpeedKmh: number,
  playerHealth: number,
  callbacks?: StoryStepCallbacks
) {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);

  // Decay comms subtitle banner
  if (storyRuntime.comms) {
    storyRuntime.comms.ttl -= dt;
    if (storyRuntime.comms.ttl <= 0) {
      storyRuntime.comms = null;
      notify();
    }
  }

  if (storyRuntime.phase === 'idle') {
    const def = getStoryMissionDef();
    if (!def) {
      if (storyRuntime.nearStartBeacon) {
        storyRuntime.nearStartBeacon = false;
        notify();
      }
      return;
    }
    const b = def.startBeacon;
    const near = Math.hypot(playerX - b.x, playerZ - b.z) <= b.radius;
    if (near !== storyRuntime.nearStartBeacon) {
      storyRuntime.nearStartBeacon = near;
      notify();
    }
    return;
  }
  storyRuntime.nearStartBeacon = false;

  if (!isStoryActive()) return;

  // Mission countdown & elapsed time
  storyRuntime.elapsed += dt;
  storyRuntime.timeRemaining = Math.max(0, storyRuntime.timeRemaining - dt);
  if (storyRuntime.timeRemaining <= 0) {
    failStoryMission('time_expired');
    callbacks?.onFail?.();
    return;
  }

  if (playerHealth <= 1) {
    failStoryMission('vehicle_disabled');
    callbacks?.onFail?.();
    return;
  }

  // Handle chase -> escape transition once player breaks line of sight for 18s
  if (storyRuntime.phase === 'chase') {
    if (wantedRuntime.bustedTriggered) {
      failStoryMission('busted');
      callbacks?.onFail?.();
      return;
    }
    if (wantedRuntime.stars === 0) {
      storyRuntime.phase = 'escape';
      storyRuntime.escapeBannerTimer = 3.5;
      storyRuntime.wpIndex = 3; // Final Registrar Gate delivery!
      storyRuntime.checkpoint = {
        key: 'escaped',
        label: 'Patrol Evaded',
        phase: 'deliver',
        wpIndex: 3,
        x: playerX,
        z: playerZ,
        heading: playerHeading,
        timeRemaining: storyRuntime.timeRemaining,
      };
      updateRouteAndArrow(playerX, playerZ);
      pushComms(getStoryMissionDef()?.escapeLine ?? 'Escaped! Head to the final delivery point.', '#34d399', 6.5);
      callbacks?.onCheckpoint?.();
      notify();
      return;
    }
  }

  if (storyRuntime.phase === 'escape') {
    storyRuntime.escapeBannerTimer -= dt;
    if (storyRuntime.escapeBannerTimer <= 0) {
      storyRuntime.phase = 'deliver';
      notify();
    }
  }

  // Periodic road-graph repath for the minimap route line & 3D directional arrow
  storyRuntime.repathTimer -= dt;
  if (storyRuntime.repathTimer <= 0 && storyRuntime.phase !== 'chase') {
    storyRuntime.repathTimer = 0.6;
    updateRouteAndArrow(playerX, playerZ);
  }

  // Evaluate active waypoint arrival (with optional slow-down stop check!)
  if (storyRuntime.phase !== 'chase') {
    const wp = STORY_MISSION.waypoints[storyRuntime.wpIndex];
    if (wp) {
      const dist = Math.hypot(playerX - wp.x, playerZ - wp.z);
      if (dist <= wp.radius) {
        if (wp.requireStop) {
          if (playerSpeedKmh < 24) {
            storyRuntime.holdProgress = Math.min(1, storyRuntime.holdProgress + dt / (wp.holdSec ?? 1.2));
          } else {
            storyRuntime.holdProgress = Math.max(0, storyRuntime.holdProgress - dt * 0.6);
          }
          if (storyRuntime.holdProgress >= 1) {
            storyRuntime.holdProgress = 0;
            advanceWaypoint(wp.id, playerX, playerZ, playerHeading, callbacks);
          }
        } else {
          advanceWaypoint(wp.id, playerX, playerZ, playerHeading, callbacks);
        }
      } else {
        storyRuntime.holdProgress = 0;
      }
    }
  }

  // Throttled UI updates (~6 Hz for timer / distance readout)
  uiPushTimer += dt;
  if (uiPushTimer >= 0.16) {
    uiPushTimer = 0;
    notify();
  }
}

function advanceWaypoint(
  wpId: string,
  playerX: number,
  playerZ: number,
  playerHeading: number,
  callbacks?: StoryStepCallbacks
) {
  const def = getStoryMissionDef();
  if (!def) return;

  if (wpId === def.waypoints[0]?.id) {
    storyRuntime.wpIndex = 1;
    updateRouteAndArrow(playerX, playerZ);
    pushComms(def.wp0Line, '#f59e0b', 6.5);
    callbacks?.onCheckpoint?.();
    notify();
  } else if (wpId === def.waypoints[1]?.id) {
    storyRuntime.phase = 'complication';
    storyRuntime.wpIndex = 2;
    storyRuntime.checkpoint = {
      key: 'complication',
      label: def.waypoints[1].label,
      phase: 'complication',
      wpIndex: 2,
      x: playerX,
      z: playerZ,
      heading: playerHeading,
      timeRemaining: storyRuntime.timeRemaining,
    };
    updateRouteAndArrow(playerX, playerZ);
    pushComms(def.complicationLine, '#38bdf8', 7.5);
    callbacks?.onCheckpoint?.();
    notify();
  } else if (wpId === def.waypoints[2]?.id) {
    storyRuntime.phase = 'chase';
    setStoryWanted(2, playerX, playerZ, { onStarRaised: callbacks?.onAlert });
    storyRuntime.routePoints = [];
    storyRuntime.arrowTarget = null;
    pushComms(def.chaseLine, '#ef4444', 8.0);
    notify();
  } else if (wpId === def.waypoints[3]?.id) {
    // Act 6: Reward!
    const totalTime = storyRuntime.elapsed;
    const isNewBest = storyRuntime.bestTimeSec === null || totalTime < storyRuntime.bestTimeSec;
    if (isNewBest) {
      storyRuntime.bestTimeSec = totalTime;
      saveBestTime(totalTime);
    }
    const speedBonus = totalTime <= STORY_MISSION.goldTimeSec ? STORY_MISSION.speedBonus : 0;
    const totalCash = STORY_MISSION.baseReward + STORY_MISSION.escapeBonus + speedBonus;
    const medal: 'gold' | 'silver' | 'bronze' =
      totalTime <= STORY_MISSION.goldTimeSec
        ? 'gold'
        : totalTime <= STORY_MISSION.silverTimeSec
          ? 'silver'
          : 'bronze';

    clearWantedLevel();
    wantedRuntime.missionManaged = false;
    awardCash(totalCash);

    storyRuntime.phase = 'completed';
    storyRuntime.reward = {
      totalTimeSec: totalTime,
      baseReward: STORY_MISSION.baseReward,
      escapeBonus: STORY_MISSION.escapeBonus,
      speedBonus,
      totalCash,
      medal,
      isNewBest,
    };
    storyRuntime.routePoints = [];
    storyRuntime.arrowTarget = null;
    storyRuntime.comms = null;
    callbacks?.onComplete?.();
    notify();
  }
}
