import { getDrivableHeight } from '../world/RoadNetwork';
import { upgradeState } from '../state/worldState';

export type MissionType = 'courier' | 'race';
export type MissionStatus = 'idle' | 'active' | 'completed' | 'failed';
export type Medal = 'gold' | 'silver' | 'bronze';

export interface Checkpoint {
  x: number;
  z: number;
  radius: number;
  label?: string;
}

export interface MissionDef {
  id: string;
  type: MissionType;
  title: string;
  shortLabel: string;
  description: string;
  color: string;
  startX: number;
  startZ: number;
  timeLimit: number; // seconds
  checkpointBonus: number; // seconds added per checkpoint passed
  baseReward: number; // ₹
  medalTimes?: { gold: number; silver: number; bronze: number };
  checkpoints: Checkpoint[];
}

export interface CashPickup {
  id: string;
  x: number;
  z: number;
  y: number;
  value: number;
  respawnTimer: number; // 0 = available, >0 = hidden cooldown
}

export interface PaintOption {
  id: string;
  name: string;
  color: string;
  cost: number;
}

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'pearl_white', name: 'Himalayan White', color: '#f8fafc', cost: 0 },
  { id: 'saffron', name: 'Saffron GT', color: '#ea580c', cost: 1200 },
  { id: 'royal', name: 'Jaipur Cobalt', color: '#2563eb', cost: 1500 },
  { id: 'emerald', name: 'Kerala Emerald', color: '#059669', cost: 2000 },
  { id: 'crimson', name: 'Bombay Crimson', color: '#dc2626', cost: 3000 },
  { id: 'gold', name: 'Imperial Gold', color: '#f59e0b', cost: 4500 },
];

export const BOOST_TIERS = [
  { tier: 1 as const, name: 'Stock Turbo', cost: 0, drainScale: 1.0, rechargeScale: 1.0, topSpeedBonus: 0 },
  { tier: 2 as const, name: 'Street Nitro', cost: 2500, drainScale: 0.78, rechargeScale: 1.28, topSpeedBonus: 5 },
  { tier: 3 as const, name: 'Apex Twin-Jet', cost: 5000, drainScale: 0.62, rechargeScale: 1.55, topSpeedBonus: 11 },
];

// 4 Replayable Missions spanning North, Delhi, Rajasthan, Mumbai & Himalayas
export const MISSIONS: MissionDef[] = [
  {
    id: 'courier_delhi_mumbai',
    type: 'courier',
    title: 'Express Parcel: Delhi → Mumbai',
    shortLabel: 'Courier · West',
    description: 'Deliver the express parcel past the Toll Plaza to Marine Drive.',
    color: '#f59e0b',
    startX: -14,
    startZ: -172,
    timeLimit: 68,
    checkpointBonus: 6,
    baseReward: 1800,
    checkpoints: [
      { x: -128, z: -225, radius: 13, label: 'Haryana Corridor' },
      { x: -212, z: -232, radius: 13, label: 'Rajasthan Fort' },
      { x: -306, z: -124, radius: 14, label: 'Gujarat Gate' },
      { x: -206, z: -18, radius: 14, label: 'North Marine Drive' },
      { x: -204, z: 52, radius: 14, label: 'Colaba Drop-Off' },
    ],
  },
  {
    id: 'courier_punjab_delhi',
    type: 'courier',
    title: 'Chai Express: Punjab → Delhi',
    shortLabel: 'Chai Run',
    description: 'Rush fresh masala chai from the Punjab plains straight to India Gate.',
    color: '#fb923c',
    startX: -108,
    startZ: -298,
    timeLimit: 40,
    checkpointBonus: 5,
    baseReward: 1200,
    checkpoints: [
      { x: -48, z: -310, radius: 13, label: 'GT Road' },
      { x: 0, z: -272, radius: 13, label: 'North Gate Approach' },
      { x: 0, z: -206, radius: 14, label: 'India Gate Plaza' },
    ],
  },
  {
    id: 'race_marine_drift',
    type: 'race',
    title: 'Marine Drive Drift Sprint',
    shortLabel: 'Mumbai Race',
    description: 'Hit the coastal apexes from North Mumbai down to Ratnagiri.',
    color: '#38bdf8',
    startX: -204,
    startZ: -56,
    timeLimit: 42,
    checkpointBonus: 4,
    baseReward: 2000,
    medalTimes: { gold: 18, silver: 26, bronze: 38 },
    checkpoints: [
      { x: -206, z: -18, radius: 14, label: 'Sea Link Turn' },
      { x: -216, z: 12, radius: 14, label: "Queen's Necklace" },
      { x: -204, z: 52, radius: 14, label: 'Colaba Curve' },
      { x: -180, z: 124, radius: 15, label: 'Konkan Finish' },
    ],
  },
  {
    id: 'race_himalayan_pass',
    type: 'race',
    title: 'Himalayan Hairpin Run',
    shortLabel: 'Alpine Race',
    description: 'Carve across the snow-capped summit pass into the eastern foothills.',
    color: '#22d3ee',
    startX: -88,
    startZ: -424,
    timeLimit: 48,
    checkpointBonus: 5,
    baseReward: 2500,
    medalTimes: { gold: 22, silver: 32, bronze: 44 },
    checkpoints: [
      { x: -12, z: -446, radius: 14, label: 'Summit Arch' },
      { x: 44, z: -388, radius: 14, label: 'Snow Ridge' },
      { x: 124, z: -296, radius: 15, label: 'Foothills Finish' },
    ],
  },
];

// 16 Scenic Free-Roam Cash & Stunt Pickups scattered across India!
const RAW_PICKUPS: { id: string; x: number; z: number; value: number }[] = [
  { id: 'pk_delhi_1', x: 0, z: -182, value: 300 },
  { id: 'pk_delhi_2', x: 64, z: -238, value: 350 },
  { id: 'pk_punjab_1', x: -78, z: -326, value: 400 },
  { id: 'pk_punjab_2', x: -134, z: -356, value: 350 },
  { id: 'pk_himalaya_1', x: -12, z: -446, value: 600 },
  { id: 'pk_himalaya_2', x: 86, z: -342, value: 450 },
  { id: 'pk_rajasthan_1', x: -242, z: -206, value: 500 },
  { id: 'pk_rajasthan_2', x: -298, z: -185, value: 400 },
  { id: 'pk_mumbai_1', x: -216, z: 12, value: 400 },
  { id: 'pk_mumbai_2', x: -198, z: -2, value: 350 },
  { id: 'pk_goa_1', x: -148, z: 212, value: 450 },
  { id: 'pk_kerala_1', x: -74, z: 392, value: 400 },
  { id: 'pk_cape_1', x: -18, z: 468, value: 650 },
  { id: 'pk_east_1', x: 244, z: -83, value: 550 },
  { id: 'pk_northeast_1', x: 380, z: -214, value: 600 },
  { id: 'pk_deccan_1', x: 8, z: 35, value: 350 },
];

export const cashPickups: CashPickup[] = RAW_PICKUPS.map((p) => ({
  id: p.id,
  x: p.x,
  z: p.z,
  y: getDrivableHeight(p.x, p.z).height + 1.5,
  value: p.value,
  respawnTimer: 0,
}));

export interface SaveData {
  cash: number;
  bank: number;
  level: number;
  xp: number; // 0..1000 per level
  missionsCompleted: number;
  bestTimes: Record<string, number>;
  bestMedals: Record<string, Medal>;
  unlockedPaints: string[];
  selectedPaint: string;
  boostTier: 1 | 2 | 3;
}

const SAVE_KEY = 'india_roam_save_v2';

const DEFAULT_SAVE: SaveData = {
  cash: 12780,
  bank: 235000,
  level: 23,
  xp: 620,
  missionsCompleted: 0,
  bestTimes: {},
  bestMedals: {},
  unlockedPaints: ['pearl_white'],
  selectedPaint: 'pearl_white',
  boostTier: 1,
};

function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        bestTimes: {},
        bestMedals: {},
        unlockedPaints: ['pearl_white'],
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      cash: typeof parsed.cash === 'number' ? Math.max(0, Math.floor(parsed.cash)) : DEFAULT_SAVE.cash,
      bank: typeof parsed.bank === 'number' ? Math.max(0, Math.floor(parsed.bank)) : DEFAULT_SAVE.bank,
      level: typeof parsed.level === 'number' ? Math.max(1, Math.floor(parsed.level)) : DEFAULT_SAVE.level,
      xp: typeof parsed.xp === 'number' ? Math.max(0, Math.min(999, Math.floor(parsed.xp))) : DEFAULT_SAVE.xp,
      missionsCompleted: typeof parsed.missionsCompleted === 'number' ? parsed.missionsCompleted : 0,
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      bestMedals: parsed.bestMedals && typeof parsed.bestMedals === 'object' ? parsed.bestMedals : {},
      unlockedPaints: Array.isArray(parsed.unlockedPaints) && parsed.unlockedPaints.length > 0
        ? Array.from(new Set(['pearl_white', ...parsed.unlockedPaints]))
        : ['pearl_white'],
      selectedPaint: typeof parsed.selectedPaint === 'string' ? parsed.selectedPaint : 'pearl_white',
      boostTier: parsed.boostTier === 2 || parsed.boostTier === 3 ? parsed.boostTier : 1,
    };
  } catch {
    return {
      ...DEFAULT_SAVE,
      bestTimes: {},
      bestMedals: {},
      unlockedPaints: ['pearl_white'],
    };
  }
}

function addXp(amount: number) {
  missionRuntime.save.xp += amount;
  while (missionRuntime.save.xp >= 1000) {
    missionRuntime.save.xp -= 1000;
    missionRuntime.save.level += 1;
  }
}

function persistSave(save: SaveData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export interface MissionToast {
  id: number;
  title: string;
  subtitle?: string;
  accent: string;
}

export interface MissionSnapshot {
  status: MissionStatus;
  activeMission: MissionDef | null;
  checkpointIndex: number;
  timeRemaining: number;
  elapsed: number;
  nearbyMission: MissionDef | null;
  save: SaveData;
  toast: MissionToast | null;
}

export interface MissionEventCallbacks {
  onPickup?: () => void;
  onCheckpoint?: () => void;
  onComplete?: () => void;
  onFail?: () => void;
}

type Listener = (snap: MissionSnapshot) => void;

// Shared mutable mission runtime read directly at 60 FPS by 3D markers & MiniMap!
export const missionRuntime = {
  status: 'idle' as MissionStatus,
  activeMission: null as MissionDef | null,
  checkpointIndex: 0,
  timeRemaining: 0,
  elapsed: 0,
  nearbyMission: null as MissionDef | null,
  save: loadSave(),
  toast: null as MissionToast | null,
};

function syncUpgradeState() {
  const paint = PAINT_OPTIONS.find((p) => p.id === missionRuntime.save.selectedPaint) ?? PAINT_OPTIONS[0];
  const tier = BOOST_TIERS.find((t) => t.tier === missionRuntime.save.boostTier) ?? BOOST_TIERS[0];
  upgradeState.paintColor = paint.color;
  upgradeState.boostTier = tier.tier;
  upgradeState.boostDrainScale = tier.drainScale;
  upgradeState.boostRechargeScale = tier.rechargeScale;
  upgradeState.boostTopSpeedBonus = tier.topSpeedBonus;
}
syncUpgradeState();

const listeners = new Set<Listener>();
let toastSeq = 1;
let toastClearTimer: ReturnType<typeof setTimeout> | null = null;
let lastUiPush = 0;

function getSnapshot(): MissionSnapshot {
  return {
    status: missionRuntime.status,
    activeMission: missionRuntime.activeMission,
    checkpointIndex: missionRuntime.checkpointIndex,
    timeRemaining: missionRuntime.timeRemaining,
    elapsed: missionRuntime.elapsed,
    nearbyMission: missionRuntime.nearbyMission,
    save: { ...missionRuntime.save },
    toast: missionRuntime.toast,
  };
}

function notify() {
  const snap = getSnapshot();
  listeners.forEach((fn) => fn(snap));
}

export function subscribeMissionState(listener: Listener): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function pushToast(title: string, subtitle: string | undefined, accent = '#fbbf24') {
  missionRuntime.toast = { id: toastSeq++, title, subtitle, accent };
  if (toastClearTimer) clearTimeout(toastClearTimer);
  toastClearTimer = setTimeout(() => {
    missionRuntime.toast = null;
    notify();
  }, 3200);
  notify();
}

export function awardCash(amount: number, reason?: string) {
  missionRuntime.save.cash += Math.round(amount);
  addXp(Math.max(40, Math.round(amount * 0.15)));
  persistSave(missionRuntime.save);
  if (reason) {
    pushToast(`+₹${Math.round(amount).toLocaleString('en-IN')}`, reason, '#34d399');
  } else {
    notify();
  }
}

export function startMission(missionId: string): boolean {
  if (missionRuntime.status === 'active') return false;
  const def = MISSIONS.find((m) => m.id === missionId);
  if (!def) return false;
  missionRuntime.status = 'active';
  missionRuntime.activeMission = def;
  missionRuntime.checkpointIndex = 0;
  missionRuntime.timeRemaining = def.timeLimit;
  missionRuntime.elapsed = 0;
  missionRuntime.nearbyMission = null;
  pushToast(def.title, 'Follow the glowing checkpoints', def.color);
  return true;
}

export function cancelMission() {
  if (missionRuntime.status !== 'active') return;
  missionRuntime.status = 'idle';
  missionRuntime.activeMission = null;
  missionRuntime.checkpointIndex = 0;
  missionRuntime.timeRemaining = 0;
  missionRuntime.elapsed = 0;
  notify();
}

export function resetSavedProgress() {
  missionRuntime.status = 'idle';
  missionRuntime.activeMission = null;
  missionRuntime.checkpointIndex = 0;
  missionRuntime.timeRemaining = 0;
  missionRuntime.elapsed = 0;
  missionRuntime.nearbyMission = null;
  missionRuntime.save = {
    ...DEFAULT_SAVE,
    bestTimes: {},
    bestMedals: {},
    unlockedPaints: ['pearl_white'],
  };
  for (const pk of cashPickups) pk.respawnTimer = 0;
  syncUpgradeState();
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore storage errors
  }
  pushToast('Progress Reset', 'Cash, unlocks & records cleared', '#94a3b8');
}

export function buyOrSelectPaint(paintId: string): boolean {
  const option = PAINT_OPTIONS.find((p) => p.id === paintId);
  if (!option) return false;
  const save = missionRuntime.save;
  if (save.unlockedPaints.includes(paintId)) {
    save.selectedPaint = paintId;
  } else if (save.cash >= option.cost) {
    save.cash -= option.cost;
    save.unlockedPaints.push(paintId);
    save.selectedPaint = paintId;
  } else {
    return false;
  }
  syncUpgradeState();
  persistSave(save);
  notify();
  return true;
}

export function upgradeBoostTier(targetTier: 1 | 2 | 3): boolean {
  const spec = BOOST_TIERS.find((t) => t.tier === targetTier);
  if (!spec) return false;
  const save = missionRuntime.save;
  if (targetTier <= save.boostTier) return true;
  if (save.cash < spec.cost) return false;
  save.cash -= spec.cost;
  save.boostTier = targetTier;
  syncUpgradeState();
  persistSave(save);
  pushToast(`Nitro Upgraded: ${spec.name}`, `Tier ${targetTier} installed`, '#22d3ee');
  return true;
}

// Per-frame tick called inside the 3D scene loop (zero stale setIntervals!)
export function stepMissionSystem(
  dtRaw: number,
  playerX: number,
  playerZ: number,
  callbacks?: MissionEventCallbacks
) {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  let shouldNotify = false;

  // 1) Update floating Cash Pickups & collect check
  for (let i = 0; i < cashPickups.length; i++) {
    const pk = cashPickups[i];
    if (pk.respawnTimer > 0) {
      pk.respawnTimer = Math.max(0, pk.respawnTimer - dt);
      continue;
    }
    const d = Math.hypot(playerX - pk.x, playerZ - pk.z);
    if (d < 4.8) {
      pk.respawnTimer = 90;
      missionRuntime.save.cash += pk.value;
      persistSave(missionRuntime.save);
      pushToast(`+₹${pk.value}`, 'Free-Roam Token Collected', '#facc15');
      callbacks?.onPickup?.();
    }
  }

  // 2) Active Mission countdown & checkpoint checks
  if (missionRuntime.status === 'active' && missionRuntime.activeMission) {
    const m = missionRuntime.activeMission;
    missionRuntime.elapsed += dt;
    missionRuntime.timeRemaining = Math.max(0, missionRuntime.timeRemaining - dt);

    const cp = m.checkpoints[missionRuntime.checkpointIndex];
    if (cp && Math.hypot(playerX - cp.x, playerZ - cp.z) < cp.radius) {
      missionRuntime.checkpointIndex++;
      if (missionRuntime.checkpointIndex >= m.checkpoints.length) {
        // Completed!
        const finalTime = Number(missionRuntime.elapsed.toFixed(1));
        let payout = m.baseReward;
        let medalLabel = '';

        if (m.medalTimes) {
          const medal: Medal =
            finalTime <= m.medalTimes.gold
              ? 'gold'
              : finalTime <= m.medalTimes.silver
                ? 'silver'
                : 'bronze';
          payout =
            medal === 'gold'
              ? m.baseReward
              : medal === 'silver'
                ? Math.round(m.baseReward * 0.65)
                : Math.round(m.baseReward * 0.4);
          medalLabel = ` · ${medal.toUpperCase()}`;
          const prevM = missionRuntime.save.bestMedals[m.id];
          const rank = { gold: 3, silver: 2, bronze: 1 };
          if (!prevM || rank[medal] > rank[prevM]) {
            missionRuntime.save.bestMedals[m.id] = medal;
          }
        } else {
          const timeBonus = Math.round(missionRuntime.timeRemaining * 18);
          payout += timeBonus;
        }

        const prevBest = missionRuntime.save.bestTimes[m.id];
        if (!prevBest || finalTime < prevBest) {
          missionRuntime.save.bestTimes[m.id] = finalTime;
        }
        missionRuntime.save.cash += payout;
        missionRuntime.save.missionsCompleted += 1;
        addXp(280);
        persistSave(missionRuntime.save);

        missionRuntime.status = 'idle';
        missionRuntime.activeMission = null;
        missionRuntime.checkpointIndex = 0;
        missionRuntime.timeRemaining = 0;
        missionRuntime.elapsed = 0;

        pushToast(
          `Mission Complete! +₹${payout.toLocaleString('en-IN')}`,
          `${m.shortLabel} · ${finalTime}s${medalLabel}`,
          '#34d399'
        );
        callbacks?.onComplete?.();
        return;
      } else {
        missionRuntime.timeRemaining += m.checkpointBonus;
        pushToast(
          cp.label ?? `Checkpoint ${missionRuntime.checkpointIndex}`,
          `+${m.checkpointBonus}s Bonus`,
          m.color
        );
        callbacks?.onCheckpoint?.();
      }
    } else if (missionRuntime.timeRemaining <= 0) {
      missionRuntime.status = 'idle';
      missionRuntime.activeMission = null;
      missionRuntime.checkpointIndex = 0;
      missionRuntime.timeRemaining = 0;
      missionRuntime.elapsed = 0;
      pushToast('Mission Failed', `Time ran out — drive back to beacon to replay`, '#f87171');
      callbacks?.onFail?.();
      return;
    }

    // Throttle HUD timer pushes to ~10 Hz so zero 60 FPS React overhead!
    const now = performance.now();
    if (now - lastUiPush > 100) {
      lastUiPush = now;
      shouldNotify = true;
    }
  } else {
    // 3) Check proximity to idle mission beacons so "[E] Start Mission" prompt pops cleanly
    let closest: MissionDef | null = null;
    let bestD = 14.5;
    for (let i = 0; i < MISSIONS.length; i++) {
      const m = MISSIONS[i];
      const d = Math.hypot(playerX - m.startX, playerZ - m.startZ);
      if (d < bestD) {
        bestD = d;
        closest = m;
      }
    }
    if (closest?.id !== missionRuntime.nearbyMission?.id) {
      missionRuntime.nearbyMission = closest;
      shouldNotify = true;
    }
  }

  if (shouldNotify) notify();
}
