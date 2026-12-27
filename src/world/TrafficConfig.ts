// Single source of truth for ALL traffic, pedestrian & animal behaviour values.
// Steps are enabled strictly in order:
//   1 = Cars (lanes, IDM following distance, deadlock-free junctions, pooling)
//   2 = Autos, bikes (gap filtering) & buses (scheduled stops)
//   3 = Pedestrians (footpaths, road crossings, vehicle avoidance)
//   4 = Cows & dogs (slowing traffic smoothly)

export const TRAFFIC_CONFIG = {
  activeStage: 1 as 1 | 2 | 3 | 4,

  pool: {
    carPoolSize: 28,
    // Reserved counts for later stages (inactive while activeStage === 1)
    autoPoolSize: 12,
    bikePoolSize: 14,
    busPoolSize: 4,
    pedestrianPoolSize: 24,
    cowPoolSize: 4,
    dogPoolSize: 6,
  },

  viewSpawn: {
    // Out-of-view spawn / despawn envelope around the player (meters)
    spawnMinDist: 75,
    spawnMaxDist: 235,
    despawnDist: 285,
    despawnHardDist: 360, // recycle even if inside view cone when very far away
    viewConeDotThreshold: 0.35, // cos(~70°): avoid popping in inside the player's forward view
    initialMinSpacing: 15,
    playerClearanceOnSpawn: 18,
    spawnCheckIntervalSec: 0.35,
    maxSpawnsPerTick: 2,
    edgeCandidateTries: 24,
  },

  cars: {
    cruiseSpeedMinMs: 7.4, // ~27 km/h realistic Pune city flow
    cruiseSpeedMaxMs: 11.4, // ~41 km/h
    maxAccel: 2.8, // m/s²
    comfortDecel: 3.4, // m/s²
    emergencyDecel: 7.8, // m/s²
    minGapMeters: 3.2, // bumper-to-bumper standstill gap
    timeHeadwaySec: 1.25, // IDM desired time headway
    playerSafeGapMeters: 4.5,
    lateralMatchMeters: 1.45, // same-lane detection threshold
    stopLineDistMeters: 1.8, // wait position behind trimmed junction port edge
    junctionApproachDistMeters: 14.0,
    junctionSpeedMs: 5.4,
    junctionConflictRadiusMeters: 4.8,
    entryLaneClearanceMeters: 7.2, // don't enter/block the box if target edge entry is full
    junctionMaxWaitSec: 5.0, // starvation breaker for low-priority approaches
    stuckSpeedThresholdMs: 0.35,
    stuckForceReleaseSec: 8.5, // escalates priority to break symmetric gridlocks
    stuckRecycleSec: 22.0, // safely recycles a permanently wedged vehicle
    laneLateralLerpRate: 4.2,
    hornYieldRadiusMeters: 34,
    hornYieldAmountMeters: 0.65,
    hornYieldDurationSec: 2.8,
    halfLen: 2.15,
    halfWidth: 0.96,
    radius: 1.75,
    mass: 1.35,
    maxEdgeGradeLookahead: 2.5,
    colors: ['#f8fafc', '#cbd5e1', '#d97706', '#0284c7', '#0f766e', '#991b1b', '#64748b', '#e5e7eb'],
  },

  // Reserved for Step 2 (inactive while activeStage < 2)
  autos: {
    cruiseSpeedMinMs: 6.2,
    cruiseSpeedMaxMs: 8.6,
    filterGapMeters: 1.65,
    halfLen: 1.4,
    halfWidth: 0.72,
  },
  bikes: {
    cruiseSpeedMinMs: 7.8,
    cruiseSpeedMaxMs: 12.2,
    filterGapMeters: 1.15,
    halfLen: 1.0,
    halfWidth: 0.4,
  },
  buses: {
    cruiseSpeedMinMs: 6.4,
    cruiseSpeedMaxMs: 8.2,
    stopDwellSec: 5.5,
    halfLen: 4.8,
    halfWidth: 1.25,
  },

  // Reserved for Step 3 (inactive while activeStage < 3)
  pedestrians: {
    walkSpeedMinMs: 1.15,
    walkSpeedMaxMs: 1.65,
    crossingLookaheadMeters: 16,
    vehicleAvoidRadiusMeters: 4.2,
  },

  // Reserved for Step 4 (inactive while activeStage < 4)
  animals: {
    cowSpeedMs: 0.65,
    dogSpeedMs: 1.5,
    trafficSlowDistMeters: 14,
  },
};
