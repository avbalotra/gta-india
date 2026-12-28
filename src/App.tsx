import { Component, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import {
  Camera,
  Check,
  Clock,
  Compass,
  Flame,
  Flag,
  Moon,
  Palette,
  Play,
  RotateCcw,
  Settings,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CITY_SUMMARIES, loadCityPack } from './cities/registry';
import type { CityPack } from './cities/CityPack';
import { getActiveCity, setActiveCity } from './world/ActiveCity';
import { IndiaMap } from './world/IndiaMap';
import { PuneDistrict } from './world/PuneDistrict';
import { KashmirRallyZone } from './world/KashmirRallyZone';
import { HighwayInfrastructure } from './world/HighwayInfrastructure';
import { Interiors } from './world/Interiors';
import { RealVehiclesFleet } from './world/RealVehicles';
import { CharacterController } from './characters/CharacterController';
import { CharacterWheel } from './ui/CharacterWheel';
import { RoadGraphDebug } from './world/RoadGraphDebug';
import { TrafficVehicles } from './world/TrafficVehicles';
import { initTrafficSystem } from './world/TrafficSystem';
import { rebuildRoadGraphForCity } from './world/RoadGraph';
import { DayNightSky } from './engine/DayNightSky';
import { PostProcessing } from './engine/PostProcessing';
import { PlayerController } from './engine/PlayerController';
import { CameraRig } from './engine/CameraRig';
import { PerformanceGuard } from './engine/PerformanceGuard';
import { TireMarks } from './effects/TireMarks';
import { Particles } from './effects/Particles';
import { VolumetricAtmosphere } from './effects/VolumetricAtmosphere';
import { MissionMarkers } from './gameplay/MissionMarkers';
import {
  BOOST_TIERS,
  PAINT_OPTIONS,
  buyOrSelectPaint,
  cancelMission,
  rebuildCityPickups,
  resetSavedProgress,
  spendCash,
  startMission,
  subscribeMissionState,
  upgradeBoostTier,
} from './gameplay/MissionSystem';
import type { MissionSnapshot } from './gameplay/MissionSystem';
import { subscribeStoryMission, exitStoryToRoam } from './gameplay/StoryMission';
import type { StorySnapshot } from './gameplay/StoryMission';
import { clearWantedLevel, wantedRuntime } from './gameplay/WantedSystem';
import { MiniMap } from './ui/MiniMap';
import { HUD } from './ui/HUD';
import { RallyHUD } from './ui/RallyHUD';
import { StoryHUD } from './ui/StoryHUD';
import { TravelScreen } from './ui/TravelScreen';
import { MobileControls } from './ui/MobileControls';
import { PhotoMode } from './ui/PhotoMode';
import { getFastTravelPoints } from './world/Biomes';
import { perfState, skyState, vehicleState } from './state/worldState';
import type {
  ColorGradePreset,
  FastTravelId,
  GraphicsQuality,
  HeadlightMode,
  TeleportRequest,
  TimePreset,
} from './state/worldState';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-950 text-white p-6">
          <div className="glass-panel rounded-2xl p-6 max-w-md text-center">
            <h2 className="text-lg font-semibold text-amber-400 mb-2">WebGL Renderer Notice</h2>
            <p className="text-sm text-white/75">
              {this.state.message || 'Unable to initialize 3D view.'}
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const SETTINGS_TIME_OPTIONS: { id: TimePreset; label: string; icon: typeof Sun }[] = [
  { id: 'dawn', label: 'Dawn', icon: Sunrise },
  { id: 'day', label: 'Day', icon: Sun },
  { id: 'golden', label: 'Sunset', icon: Sunset },
  { id: 'night', label: 'Night', icon: Moon },
  { id: 'auto', label: 'Auto', icon: Clock },
];

const CONTROLS_LIST: [string, string][] = [
  ['WASD / Arrows', 'Drive & Steer'],
  ['Space', 'Handbrake / Drift'],
  ['Shift', 'Nitro Boost'],
  ['L', 'Toggle Headlights'],
  ['H', 'Indian Horn (Yield)'],
  ['E', 'Start Mission Beacon'],
  ['G', 'Garage (Paint & Nitro)'],
  ['P', 'Photo Mode'],
  ['T', 'Travel (City Packs)'],
  ['Tab / Alt', 'Switch Character'],
  ['F', 'Enter / Exit Vehicle'],
  ['E', 'Enter Place / Mission'],
  ['V', 'Rally HUD Toggle'],
  ['U', 'Hide / Show HUD'],
  ['B', 'Road Graph Debug'],
  ['R', 'Reset Car to Road'],
  ['K / Esc', 'Hotkeys & Settings'],
];

export function App() {
  const [sceneReady, setSceneReady] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  const [started, setStarted] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [photoFov, setPhotoFov] = useState(48);
  const [roadDebug, setRoadDebug] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [travelOpen, setTravelOpen] = useState(false);
  const [loadingCityId, setLoadingCityId] = useState<string | null>(null);
  const [activeCityPack, setActiveCityPack] = useState<CityPack>(() => getActiveCity());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('high');
  const [colorGrade, setColorGrade] = useState<ColorGradePreset>('default');
  const [motionBlurOn, setMotionBlurOn] = useState(true);
  const [rallyHudOpen, setRallyHudOpen] = useState(false);
  const [timePreset, setTimePreset] = useState<TimePreset>('day');
  const [activeTravel, setActiveTravel] = useState<FastTravelId>(() => getActiveCity().fastTravel[0]?.id ?? '');
  const [teleportRequest, setTeleportRequest] = useState<TeleportRequest | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [hornSignal, setHornSignal] = useState(0);
  const [audioMuted, setAudioMuted] = useState(false);
  const [headlightMode, setHeadlightMode] = useState<HeadlightMode>('auto');
  const [garageOpen, setGarageOpen] = useState(false);
  const [missionSnap, setMissionSnap] = useState<MissionSnapshot | null>(null);
  const [storySnap, setStorySnap] = useState<StorySnapshot | null>(null);
  const [wantedUi, setWantedUi] = useState<{ stars: number; escapeSec: number; inSight: boolean }>({
    stars: 0,
    escapeSec: 0,
    inSight: false,
  });

  const teleportCounter = useRef(1);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const speedLinesRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeMissionState(setMissionSnap), []);
  useEffect(() => subscribeStoryMission(setStorySnap), []);

  // Sync Photo Mode pause flag with 3D simulation loop
  useEffect(() => {
    perfState.pauseWorld = photoMode;
    return () => {
      perfState.pauseWorld = false;
    };
  }, [photoMode]);

  // Fade out loading overlay smoothly once shaders/meshes render their first frames
  useEffect(() => {
    if (!sceneReady) return;
    const t = window.setTimeout(() => setLoaderGone(true), 420);
    return () => window.clearTimeout(t);
  }, [sceneReady]);

  // Lightweight 6 Hz poll for Wanted Stars & optional Settings FPS readout
  useEffect(() => {
    const id = window.setInterval(() => {
      const stars = wantedRuntime.stars;
      const escapeSec = Math.ceil(wantedRuntime.escapeTimer);
      const inSight = wantedRuntime.isInSight;
      setWantedUi((prev) =>
        prev.stars === stars && prev.escapeSec === escapeSec && prev.inSight === inSight
          ? prev
          : { stars, escapeSec, inSight }
      );
      if (fpsRef.current) {
        fpsRef.current.textContent = `${perfState.fps} FPS`;
      }
      if (statsRef.current) {
        statsRef.current.textContent = `Calls:${perfState.drawCalls} · Tris:${Math.round(perfState.triangles / 1000)}k · Refl:${perfState.planarReflectionActive ? 'ON' : 'OFF'} · Blur:${perfState.motionBlurEnabled && perfState.motionBlurActive ? 'ON' : 'OFF'} · Shad:${perfState.shadowMapRes}`;
      }
    }, 180);
    return () => window.clearInterval(id);
  }, []);

  // Direct rAF speed vignette & subtle speed-lines feedback during Nitro / high velocity
  useEffect(() => {
    let raf = 0;
    const updateFx = () => {
      const speedNorm = Math.max(0, Math.min(1, (vehicleState.totalSpeed - 32) / 30));
      const boostBoost = vehicleState.isBoosting ? 0.55 : 0;
      const intensity = photoMode || !started ? 0 : Math.min(1, speedNorm * 0.55 + boostBoost);
      if (vignetteRef.current) {
        vignetteRef.current.style.opacity = (intensity * 0.72).toFixed(3);
      }
      if (speedLinesRef.current) {
        speedLinesRef.current.style.opacity = (Math.max(0, intensity - 0.25) * 0.48).toFixed(3);
      }
      raf = requestAnimationFrame(updateFx);
    };
    raf = requestAnimationFrame(updateFx);
    return () => cancelAnimationFrame(raf);
  }, [photoMode, started]);

  const handleFirstRender = useCallback(() => setSceneReady(true), []);

  const handleAutoDowngrade = useCallback((next: GraphicsQuality) => {
    setGraphicsQuality(next);
  }, []);

  const handleFastTravel = useCallback((id: FastTravelId) => {
    const anchor = getFastTravelPoints().find((pt) => pt.id === id);
    if (!anchor) return;
    setActiveTravel(id);
    setTeleportRequest({
      id: teleportCounter.current++,
      x: anchor.x,
      z: anchor.z,
      heading: anchor.heading,
    });
  }, []);

  const handleToggleTravel = useCallback(() => {
    setSettingsOpen(false);
    setGarageOpen(false);
    setTravelOpen((prev) => !prev);
  }, []);

  const handleSelectCity = useCallback(async (cityId: string) => {
    setLoadingCityId(cityId);
    try {
      const pack = await loadCityPack(cityId);
      exitStoryToRoam();
      clearWantedLevel();
      setActiveCity(pack);
      rebuildRoadGraphForCity(pack);
      rebuildCityPickups();
      skyState.timeOfDay = pack.weather.defaultTimeOfDay;
      vehicleState.x = pack.spawn.x;
      vehicleState.z = pack.spawn.z;
      vehicleState.heading = pack.spawn.heading;
      vehicleState.speed = 0;
      vehicleState.totalSpeed = 0;
      vehicleState.speedKmh = 0;
      vehicleState.vehicleHealth = 100;
      initTrafficSystem(pack.spawn.x, pack.spawn.z);
      setActiveCityPack(pack);
      setActiveTravel(pack.fastTravel[0]?.id ?? '');
      setTeleportRequest({
        id: teleportCounter.current++,
        x: pack.spawn.x,
        z: pack.spawn.z,
        heading: pack.spawn.heading,
      });
      setTravelOpen(false);
    } finally {
      setLoadingCityId(null);
    }
  }, []);

  const handleToggleAudio = useCallback(() => setAudioMuted((prev) => !prev), []);

  const handleToggleHeadlights = useCallback(() => {
    setHeadlightMode((prev) => {
      if (prev === 'auto') return vehicleState.headlightsOn ? 'off' : 'on';
      return prev === 'on' ? 'off' : 'on';
    });
  }, []);

  const handleResetCar = useCallback(() => setResetSignal((c) => c + 1), []);
  const handleHorn = useCallback(() => setHornSignal((c) => c + 1), []);
  const handleToggleGarage = useCallback(() => {
    setSettingsOpen(false);
    setGarageOpen((prev) => !prev);
  }, []);
  const handleTogglePhotoMode = useCallback(() => {
    setSettingsOpen(false);
    setGarageOpen(false);
    setPhotoMode((prev) => !prev);
  }, []);
  const handleToggleSettings = useCallback(() => {
    setGarageOpen(false);
    setConfirmReset(false);
    setSettingsOpen((prev) => !prev);
  }, []);
  const handleToggleRoadDebug = useCallback(() => {
    setRoadDebug((prev) => !prev);
  }, []);
  const handleToggleHud = useCallback(() => {
    setHudHidden((prev) => !prev);
  }, []);
  const handleToggleRallyHud = useCallback(() => {
    setRallyHudOpen((prev) => {
      const next = !prev;
      perfState.rallyHudVisible = next;
      return next;
    });
  }, []);

  const handleCapturePhoto = useCallback(() => {
    perfState.captureRequested = true;
  }, []);

  const handleResetSaved = useCallback(() => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetSavedProgress();
    clearWantedLevel();
    setConfirmReset(false);
  }, [confirmReset]);

  const activeMission = missionSnap?.activeMission ?? null;
  const save = missionSnap?.save;
  const storyPhase = storySnap?.phase ?? 'idle';
  const storyModalOpen = storyPhase === 'briefing' || storyPhase === 'failed' || storyPhase === 'completed';
  const storyPlaying =
    storyPhase === 'drive' ||
    storyPhase === 'complication' ||
    storyPhase === 'chase' ||
    storyPhase === 'escape' ||
    storyPhase === 'deliver';

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-slate-950"
      style={{ touchAction: 'none' }}
    >
      <SceneErrorBoundary>
        <Canvas
          shadows={graphicsQuality === 'low' ? false : 'soft'}
          dpr={[1, 1.5]}
          camera={{ fov: 50, near: 0.4, far: 4800, position: [14, 18, -110] }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.02,
          }}
          onCreated={({ gl }) => {
            gl.shadowMap.enabled = graphicsQuality !== 'low';
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
            });
          }}
        >
          <PerformanceGuard
            quality={graphicsQuality}
            onFirstRender={handleFirstRender}
            onAutoDowngrade={handleAutoDowngrade}
          />
          <DayNightSky preset={timePreset} quality={graphicsQuality} />
          <IndiaMap key={`map-${activeCityPack.id}`} quality={graphicsQuality} />
          <PuneDistrict key={`dist-${activeCityPack.id}`} quality={graphicsQuality} />
          <KashmirRallyZone
            key={`ksh-${activeCityPack.id}`}
            quality={graphicsQuality}
            visible={!(activeCityPack.terrain.sea && activeCityPack.terrain.sea.width > 300)}
          />
          <HighwayInfrastructure
            key={`hwy-${activeCityPack.id}`}
            quality={graphicsQuality}
            visible={!(activeCityPack.terrain.sea && activeCityPack.terrain.sea.width > 300)}
          />
          <RealVehiclesFleet />
          <CharacterController started={started} photoMode={photoMode} />
          <Interiors onOpenGarage={handleToggleGarage} onSpendCash={spendCash} />
          <RoadGraphDebug key={`dbg-${activeCityPack.id}`} visible={roadDebug} />
          <TrafficVehicles key={`trf-${activeCityPack.id}`} />
          <MissionMarkers key={`mrk-${activeCityPack.id}`} />
          <TireMarks />
          <Particles />
          <VolumetricAtmosphere quality={graphicsQuality} />
          <PlayerController
            started={started}
            photoMode={photoMode}
            teleportRequest={teleportRequest}
            resetSignal={resetSignal}
            hornSignal={hornSignal}
            headlightMode={headlightMode}
            audioMuted={audioMuted}
            onToggleHeadlights={handleToggleHeadlights}
            onToggleGarage={handleToggleGarage}
            onTogglePhotoMode={handleTogglePhotoMode}
            onToggleSettings={handleToggleSettings}
            onToggleRoadDebug={handleToggleRoadDebug}
            onToggleHud={handleToggleHud}
            onToggleTravel={handleToggleTravel}
            onToggleRallyHud={handleToggleRallyHud}
            activeCityId={activeCityPack.id}
          />
          <CameraRig
            started={started}
            photoMode={photoMode}
            photoFov={photoFov}
            teleportRequest={teleportRequest}
            quality={graphicsQuality}
          />
          <PostProcessing quality={graphicsQuality} colorGrade={colorGrade} />
        </Canvas>
      </SceneErrorBoundary>

      {/* Subtle High-Speed & Nitro Radial Vignette + Edge Speed Lines */}
      <div
        ref={vignetteRef}
        className="fixed inset-0 z-10 pointer-events-none speed-vignette transition-opacity duration-150"
        style={{ opacity: 0 }}
      />
      <div
        ref={speedLinesRef}
        className="fixed inset-0 z-10 pointer-events-none speed-lines transition-opacity duration-150"
        style={{ opacity: 0 }}
      />

      {/* Minimal Fade-Out Loading Screen while Shaders & Instanced Meshes Compile */}
      {!loaderGone && (
        <div
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 transition-opacity duration-400 ${
            sceneReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <span className="text-[10px] uppercase tracking-[0.42em] text-amber-300/80 font-semibold mb-2">
            Preparing World
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[0.2em] text-white mb-6">
            INDIA ROAM
          </h1>
          <div className="w-48 h-1 rounded-full bg-white/10 overflow-hidden relative">
            <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-amber-300 animate-loading-bar" />
          </div>
        </div>
      )}

      {/* Sleek Minimal Start Screen Overlay over Live Rotating World */}
      {!started && loaderGone && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/55">
          <div className="flex flex-col items-center text-center px-6">
            <span className="text-[11px] uppercase tracking-[0.42em] text-amber-300/90 font-semibold mb-2 drop-shadow">
              {activeCityPack.district} · {activeCityPack.name}
            </span>
            <h1 className="text-5xl sm:text-7xl font-bold tracking-[0.14em] text-white drop-shadow-[0_6px_32px_rgba(0,0,0,0.65)]">
              INDIA ROAM
            </h1>
            <div className="h-[2px] w-32 bg-gradient-to-r from-transparent via-amber-400 to-transparent my-4" />
            <p className="text-xs sm:text-sm text-white/85 max-w-md tracking-wide drop-shadow mb-8">
              {activeCityPack.tagline} Press <span className="font-mono-tech text-amber-300">[T]</span> to travel between city packs or <span className="font-mono-tech text-amber-300">[U]</span> to hide the HUD.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setStarted(true)}
                className="glass-panel rounded-full px-10 py-3.5 flex items-center gap-3 text-sm font-bold tracking-[0.26em] uppercase text-slate-950 bg-gradient-to-r from-amber-300 to-orange-400 hover:from-amber-200 hover:to-orange-300 border-amber-200/60 shadow-[0_0_40px_rgba(251,146,60,0.45)] transition-all active:scale-95 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                <span>Play</span>
              </button>
              <button
                type="button"
                onClick={handleToggleTravel}
                className="glass-panel rounded-full px-6 py-3.5 flex items-center gap-2 text-xs font-bold tracking-[0.2em] uppercase text-white hover:bg-white/15 transition-all cursor-pointer"
              >
                <Compass className="w-4 h-4 text-sky-300" />
                <span>Travel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Mode (hides all HUD elements!) */}
      {started && photoMode && (
        <PhotoMode
          fov={photoFov}
          onChangeFov={setPhotoFov}
          timePreset={timePreset}
          onChangeTimePreset={setTimePreset}
          onCapture={handleCapturePhoto}
          onClose={handleTogglePhotoMode}
        />
      )}

      {/* Visible OpenStreetMap ODbL Attribution Badge (reads live from active CityPack!) */}
      <a
        href={activeCityPack.attribution.url}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-1 right-2 z-30 text-[10px] font-medium tracking-wide text-white/80 hover:text-white bg-slate-950/38 backdrop-blur-sm px-2 py-0.5 rounded rp-shadow transition-colors"
      >
        {activeCityPack.name}: {activeCityPack.attribution.text} ({activeCityPack.attribution.license})
      </a>

      {/* Travel Screen overlay for switching between lazy-loaded CityPacks */}
      {travelOpen && (
        <TravelScreen
          cities={CITY_SUMMARIES}
          activeCityId={activeCityPack.id}
          loadingCityId={loadingCityId}
          onSelectCity={handleSelectCity}
          onClose={() => setTravelOpen(false)}
        />
      )}

      {/* Story Mission Overlays (Briefing, Fail, Reward) & Active Mission Comms/LOS UI */}
      {started && !photoMode && storySnap && (storyModalOpen || !hudHidden) && (
        <StoryHUD snap={storySnap} />
      )}

      {/* Active Game HUD (hides automatically during Briefing/Fail/Reward, Photo Mode, or [U]!) */}
      {started && !photoMode && !hudHidden && !storyModalOpen && (
        <>
          <MiniMap
            onFastTravel={handleFastTravel}
            activeTravel={activeTravel}
            audioMuted={audioMuted}
            onToggleAudio={handleToggleAudio}
            toast={storyPlaying ? null : (missionSnap?.toast ?? null)}
            missionMode={storyPlaying}
          />

          {/* Top-Center Active Side Mission Bar (hidden during story mission) */}
          {!storyPlaying && activeMission && missionSnap && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-5 py-1.5 flex items-center gap-4 max-w-[92vw]">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <Flag className="w-3.5 h-3.5 shrink-0" style={{ color: activeMission.color }} />
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white truncate">
                  {activeMission.title}
                </span>
                <span className="hidden sm:inline text-[10px] text-white/70">
                  {Math.min(missionSnap.checkpointIndex + 1, activeMission.checkpoints.length)}/
                  {activeMission.checkpoints.length}
                </span>
              </div>
              <div
                className={`font-mono-tech text-sm font-bold tabular-nums ${
                  missionSnap.timeRemaining < 10 ? 'text-rose-300 animate-pulse' : 'text-amber-300'
                }`}
              >
                {missionSnap.timeRemaining.toFixed(1)}s
              </div>
              <button
                type="button"
                onClick={cancelMission}
                title="Cancel mission"
                className="p-0.5 text-white/55 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Subtle Start Prompt for Side Mission when idle and not at main Story Beacon */}
          {!storyPlaying && storyPhase === 'idle' && !storySnap?.nearStartBeacon && !activeMission && missionSnap?.nearbyMission && (
            <div className="fixed bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-30">
              <button
                type="button"
                onClick={() => startMission(missionSnap.nearbyMission!.id)}
                className="glass-panel rounded-full px-4 sm:px-5 py-2 flex items-center gap-2 hover:bg-white/14 transition-all cursor-pointer max-w-[92vw]"
              >
                <span className="font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-400 text-slate-950">
                  E
                </span>
                <span className="text-xs font-semibold tracking-wide text-white truncate">
                  {missionSnap.nearbyMission.title}
                </span>
                <span className="text-[11px] font-mono-tech text-emerald-300 shrink-0">
                  ₹{missionSnap.nearbyMission.baseReward.toLocaleString('en-IN')}
                </span>
              </button>
            </div>
          )}

          {/* TOP-RIGHT: Hide during Story Mission (StoryHUD renders active Wanted/LOS pill only when > 0!) */}
          {!storyPlaying && (
          <div className="fixed top-4 right-4 sm:top-5 sm:right-5 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-3">
              {/* 5 Crisp Wanted Stars (muted translucent white when inactive, glowing warm amber when wanted) */}
              <div
                className="flex items-center gap-1 rp-drop"
                title={`Wanted Level: ${wantedUi.stars}/3`}
              >
                {[1, 2, 3].map((s) => {
                  const active = wantedUi.stars >= s;
                  return (
                    <Star
                      key={s}
                      className={`w-4 h-4 sm:w-[18px] sm:h-[18px] transition-all ${
                        active
                          ? 'text-amber-300 fill-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)] animate-pulse'
                          : 'text-white/45 fill-white/15'
                      }`}
                    />
                  );
                })}
                {wantedUi.stars > 0 && !wantedUi.inSight && (
                  <span className="ml-1 font-mono-tech text-[11px] font-bold text-white rp-shadow tabular-nums">
                    {wantedUi.escapeSec}s
                  </span>
                )}
              </div>

              {/* Discreet floating utility icons (Travel, Photo, Settings/Hotkeys) */}
              <button
                type="button"
                onClick={handleToggleTravel}
                title="Travel to another city (T)"
                aria-label="Open travel screen"
                className="p-1 text-white/75 hover:text-sky-300 transition-colors rp-drop cursor-pointer"
              >
                <Compass className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePhotoMode}
                title="Photo Mode (P)"
                aria-label="Open photo mode"
                className="p-1 text-white/75 hover:text-white transition-colors rp-drop cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleSettings}
                title="Hotkeys & Settings (K / Esc)"
                aria-label="Open settings"
                className={`p-1 transition-colors rp-drop cursor-pointer ${
                  settingsOpen ? 'text-amber-300' : 'text-white/75 hover:text-white'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            {/* Minimal Garage / Paint & Boost Upgrade Popover (G) */}
            {garageOpen && save && (
              <div className="glass-panel rounded-2xl p-3.5 w-[248px] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-white/80 font-semibold">
                    <Palette className="w-3.5 h-3.5 text-amber-300" />
                    <span>Garage</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGarageOpen(false)}
                    className="p-0.5 text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    Paint Finish
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAINT_OPTIONS.map((p) => {
                      const unlocked = save.unlockedPaints.includes(p.id);
                      const selected = save.selectedPaint === p.id;
                      const canAfford = save.cash >= p.cost;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => buyOrSelectPaint(p.id)}
                          disabled={!unlocked && !canAfford}
                          className={`rounded-lg p-1.5 flex flex-col items-center gap-1 border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            selected
                              ? 'border-amber-300 bg-white/15'
                              : 'border-white/10 bg-white/5 hover:bg-white/12'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-full border border-white/40 flex items-center justify-center"
                            style={{ backgroundColor: p.color }}
                          >
                            {selected && <Check className="w-3 h-3 text-slate-950 drop-shadow" />}
                          </span>
                          <span className="text-[9px] text-white/80 font-medium truncate w-full text-center">
                            {unlocked ? p.name.split(' ')[1] ?? p.name : `₹${p.cost}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10">
                  <div className="flex items-center gap-1 text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    <Flame className="w-2.5 h-2.5 text-cyan-300" />
                    <span>Nitro Tier</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {BOOST_TIERS.map((bt) => {
                      const owned = save.boostTier >= bt.tier;
                      const active = save.boostTier === bt.tier;
                      const canAfford = save.cash >= bt.cost;
                      return (
                        <button
                          key={bt.tier}
                          type="button"
                          onClick={() => upgradeBoostTier(bt.tier)}
                          disabled={owned || !canAfford}
                          className={`rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[10px] font-semibold transition-all cursor-pointer disabled:cursor-default ${
                            active
                              ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                              : owned
                                ? 'bg-white/6 text-white/55'
                                : canAfford
                                  ? 'bg-white/10 text-white hover:bg-cyan-400/25'
                                  : 'bg-white/4 text-white/35'
                          }`}
                        >
                          <span>T{bt.tier} · {bt.name}</span>
                          <span className="font-mono-tech">
                            {active ? 'Active' : owned ? 'Owned' : `₹${bt.cost}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-[9px] text-white/45 flex justify-between pt-1 border-t border-white/10">
                  <span>Missions Completed</span>
                  <span className="font-mono-tech text-white/75">{save.missionsCompleted}</span>
                </div>
              </div>
            )}

            {/* Minimal Settings & Controls Modal (Esc) */}
            {settingsOpen && (
              <div className="glass-panel rounded-2xl p-4 w-[280px] sm:w-[300px] flex flex-col gap-3.5 max-h-[82vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-white/85 font-semibold">
                    <Settings className="w-3.5 h-3.5 text-amber-300" />
                    <span>Settings &amp; Controls</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      ref={fpsRef}
                      className="font-mono-tech text-[9px] px-1.5 py-0.5 rounded bg-emerald-400/15 text-emerald-300 tabular-nums"
                    >
                      60 FPS
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="p-0.5 text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Graphics Quality */}
                <div>
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    Graphics Quality
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setGraphicsQuality(q)}
                        className={`py-1.5 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                          graphicsQuality === q
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/6 text-white/75 hover:bg-white/14'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Grading Preset */}
                <div>
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    Color Grading
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['default', 'Default'],
                      ['golden_rp', 'Golden RP'],
                      ['himalayan_crisp', 'Himalayan'],
                      ['kashmir_film', 'Kashmir Film'],
                    ] as [ColorGradePreset, string][]).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setColorGrade(id);
                          perfState.colorGradePreset = id;
                        }}
                        className={`py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                          colorGrade === id
                            ? 'bg-sky-400 text-slate-950'
                            : 'bg-white/6 text-white/75 hover:bg-white/14'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Kashmir Rally & Motion Blur Controls */}
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !motionBlurOn;
                      setMotionBlurOn(next);
                      perfState.motionBlurEnabled = next;
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      motionBlurOn
                        ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/40'
                        : 'bg-white/6 text-white/60 hover:bg-white/14'
                    }`}
                  >
                    Blur: {motionBlurOn ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleRallyHud}
                    className={`py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      rallyHudOpen
                        ? 'bg-amber-400/25 text-amber-200 border border-amber-400/40'
                        : 'bg-white/6 text-white/75 hover:bg-white/14'
                    }`}
                  >
                    Rally [V]
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (getFastTravelPoints().some((p) => p.id === 'gulmarg')) {
                        handleFastTravel('gulmarg');
                        setColorGrade('kashmir_film');
                        setTimePreset('golden');
                        setRallyHudOpen(true);
                        setSettingsOpen(false);
                      }
                    }}
                    className="py-1.5 rounded-lg text-[10px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    Gulmarg
                  </button>
                </div>

                {/* Time of Day Quick Switch */}
                <div>
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    Time of Day
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SETTINGS_TIME_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = timePreset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTimePreset(opt.id)}
                          className={`py-1.5 rounded-lg flex flex-col items-center gap-0.5 text-[9px] font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-white/6 text-white/75 hover:bg-white/14'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Audio Master Toggle & Garage Shortcut */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleAudio}
                    className={`flex-1 rounded-lg py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[10px] font-semibold transition-all cursor-pointer ${
                      audioMuted
                        ? 'bg-white/6 text-white/55'
                        : 'bg-sky-400/20 text-sky-200 border border-sky-400/35'
                    }`}
                  >
                    {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{audioMuted ? 'Audio Muted' : 'Audio On'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleGarage}
                    className="flex-1 rounded-lg py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[10px] font-semibold bg-white/8 text-white/85 hover:bg-white/15 cursor-pointer"
                  >
                    <Palette className="w-3.5 h-3.5 text-amber-300" />
                    <span>Garage (G)</span>
                  </button>
                </div>

                {/* Quick Mobile/Desktop Actions: Lights, Graph Debug & Reset Car */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleHeadlights}
                    className="flex-1 rounded-lg py-1.5 px-2 text-[10px] font-semibold bg-white/6 text-white/80 hover:bg-white/14 cursor-pointer"
                  >
                    Lights: {headlightMode.toUpperCase()}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleRoadDebug}
                    className={`flex-1 rounded-lg py-1.5 px-2 text-[10px] font-semibold cursor-pointer ${
                      roadDebug ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/40' : 'bg-white/6 text-white/80 hover:bg-white/14'
                    }`}
                  >
                    Graph [B]: {roadDebug ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCar}
                    className="flex-1 rounded-lg py-1.5 px-2 text-[10px] font-semibold bg-white/6 text-white/80 hover:bg-white/14 cursor-pointer"
                  >
                    Reset (R)
                  </button>
                </div>

                {/* Controls Cheat-Sheet */}
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[9px] uppercase tracking-[0.18em] text-white/45 mb-1.5">
                    Controls
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                    {CONTROLS_LIST.map(([key, desc]) => (
                      <div key={key} className="flex items-center justify-between gap-1.5">
                        <span className="font-mono-tech text-[9px] text-amber-300/95 bg-white/8 px-1.5 py-0.5 rounded shrink-0">
                          {key}
                        </span>
                        <span className="text-white/65 truncate">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Renderer & Chunk/LOD Stats */}
                <div
                  ref={statsRef}
                  className="font-mono-tech text-[9px] text-white/65 bg-black/25 rounded-lg px-2 py-1 text-center tabular-nums"
                >
                  Calls: 0 · Tris: 0k · Chunks: 0
                </div>

                {/* Reset Saved Progress (inline 2-step confirm) */}
                <button
                  type="button"
                  onClick={handleResetSaved}
                  className={`w-full rounded-lg py-1.5 px-3 flex items-center justify-center gap-1.5 text-[10px] font-semibold transition-all cursor-pointer ${
                    confirmReset
                      ? 'bg-rose-500 text-white'
                      : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{confirmReset ? 'Click Again to Confirm Reset' : 'Reset Saved Progress'}</span>
                </button>
              </div>
            )}
          </div>
          )}

          <RallyHUD visible={rallyHudOpen && !storyPlaying} />
          <CharacterWheel />
          <HUD
            cash={save?.cash ?? 12780}
            bank={save?.bank ?? 235000}
            level={save?.level ?? 23}
            xp={save?.xp ?? 620}
            timePreset={timePreset}
            onChangeTimePreset={setTimePreset}
            audioMuted={audioMuted}
            onToggleAudio={handleToggleAudio}
            headlightMode={headlightMode}
            onToggleHeadlights={handleToggleHeadlights}
            onResetCar={handleResetCar}
            onHorn={handleHorn}
            onToggleGarage={handleToggleGarage}
            onTogglePhotoMode={handleTogglePhotoMode}
            onToggleSettings={handleToggleSettings}
            garageOpen={garageOpen}
            missionMode={storyPlaying}
          />
          <MobileControls onHorn={handleHorn} />
        </>
      )}
    </div>
  );
}

export default App;
