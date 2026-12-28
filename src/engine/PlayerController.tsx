import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  characterRuntime,
  cycleCharacter,
  subscribeCharacterState,
} from '../characters/CharacterSystem';
import type { VehicleClass } from '../characters/CharacterSystem';
import { VehicleModelByKind } from '../world/RealVehicles';
import { getActiveCity } from '../world/ActiveCity';
import { createMetalPbrMaps } from '../world/PbrTextures';
import { createHornOkPleaseTexture, createRallyBadgeTexture } from './SnowPBRMaterials';
import { clamp } from '../world/Biomes';
import { findClosestRoadGlobal } from '../world/RoadNetwork';
import { triggerTrafficHornYield } from '../world/TrafficSystem';
import { missionRuntime, startMission, stepMissionSystem } from '../gameplay/MissionSystem';
import {
  beginStoryMission,
  failStoryMission,
  isStoryActive,
  isStoryWorldPaused,
  openStoryBriefing,
  retryStoryCheckpoint,
  stepStoryMission,
  storyRuntime,
} from '../gameplay/StoryMission';
import { clearWantedLevel, stepWantedSystem } from '../gameplay/WantedSystem';
import {
  createInitialPhysicsState,
  resetPhysicsTo,
  stepVehiclePhysics,
} from './VehiclePhysics';
import { VehicleAudio } from './VehicleAudio';
import { perfState, skyState, touchInput, upgradeState, vehicleState } from '../state/worldState';
import type { HeadlightMode, TeleportRequest } from '../state/worldState';

interface PlayerControllerProps {
  started: boolean;
  photoMode: boolean;
  teleportRequest: TeleportRequest | null;
  resetSignal: number;
  hornSignal: number;
  headlightMode: HeadlightMode;
  audioMuted: boolean;
  onToggleHeadlights: () => void;
  onToggleGarage: () => void;
  onTogglePhotoMode: () => void;
  onToggleSettings: () => void;
  onToggleRoadDebug: () => void;
  onToggleHud: () => void;
  onToggleTravel: () => void;
  onToggleRallyHud: () => void;
  activeCityId: string;
}

export function PlayerController({
  started,
  photoMode,
  teleportRequest,
  resetSignal,
  hornSignal,
  headlightMode,
  audioMuted,
  onToggleHeadlights,
  onToggleGarage,
  onTogglePhotoMode,
  onToggleSettings,
  onToggleRoadDebug,
  onToggleHud,
  onToggleTravel,
  onToggleRallyHud,
  activeCityId,
}: PlayerControllerProps) {
  const carRootRef = useRef<THREE.Group>(null);
  const chassisRef = useRef<THREE.Group>(null);
  const wheelFLPivotRef = useRef<THREE.Group>(null);
  const wheelFRPivotRef = useRef<THREE.Group>(null);
  const wheelMeshesRef = useRef<(THREE.Group | null)[]>([]);
  const brakeLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const brakeLightRMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseLightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const brakeGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const paintBodyMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const paintHoodMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const paintFrameMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const paintTailMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const paintDoorLMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const paintDoorRMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const metalPbr = useMemo(() => createMetalPbrMaps(), []);
  const rallyBadgeTex = useMemo(() => createRallyBadgeTexture('07'), []);
  const hornPlateTex = useMemo(() => createHornOkPleaseTexture(), []);
  const rallyFlagRef = useRef<THREE.Mesh>(null);
  const [drivenKind, setDrivenKind] = useState<VehicleClass>(characterRuntime.activeVehicleKind);
  const [drivenColor, setDrivenColor] = useState<string>('#f8fafc');
  const [inVehicleUi, setInVehicleUi] = useState<boolean>(characterRuntime.inVehicle);

  useEffect(
    () =>
      subscribeCharacterState(() => {
        setDrivenKind(characterRuntime.activeVehicleKind);
        setInVehicleUi(characterRuntime.inVehicle && !characterRuntime.activeInterior);
        const fv = characterRuntime.fleet.find((v) => v.id === characterRuntime.activeVehicleId);
        if (fv) setDrivenColor(fv.color);
      }),
    []
  );
  const headlightBeamLMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const headlightBeamRMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const headlightLensMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const headlightRoadGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const spotLightRef = useRef<THREE.SpotLight>(null);
  const spotTargetObj = useMemo(() => new THREE.Object3D(), []);
  const flameLRef = useRef<THREE.Mesh>(null);
  const flameRRef = useRef<THREE.Mesh>(null);
  const flameMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const physicsRef = useRef(createInitialPhysicsState());
  const audioRef = useRef<VehicleAudio | null>(null);
  const lastTeleportIdRef = useRef(-1);
  const lastResetSignalRef = useRef(resetSignal);
  const lastHornSignalRef = useRef(hornSignal);
  const lastImpactAudioTimeRef = useRef(0);
  const onToggleLightsRef = useRef(onToggleHeadlights);
  onToggleLightsRef.current = onToggleHeadlights;
  const onToggleGarageRef = useRef(onToggleGarage);
  onToggleGarageRef.current = onToggleGarage;
  const onTogglePhotoRef = useRef(onTogglePhotoMode);
  onTogglePhotoRef.current = onTogglePhotoMode;
  const onToggleSettingsRef = useRef(onToggleSettings);
  onToggleSettingsRef.current = onToggleSettings;
  const onToggleRoadDebugRef = useRef(onToggleRoadDebug);
  onToggleRoadDebugRef.current = onToggleRoadDebug;
  const onToggleHudRef = useRef(onToggleHud);
  onToggleHudRef.current = onToggleHud;
  const onToggleTravelRef = useRef(onToggleTravel);
  onToggleTravelRef.current = onToggleTravel;
  const onToggleRallyHudRef = useRef(onToggleRallyHud);
  onToggleRallyHudRef.current = onToggleRallyHud;
  const startedRef = useRef(started);
  startedRef.current = started;
  const photoModeRef = useRef(photoMode);
  photoModeRef.current = photoMode;

  const keys = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
    resetPressed: false,
    hornPressed: false,
    interactPressed: false,
  });

  // Procedural radial soft decal for headlight asphalt projection & rear brake glow
  const roadGlowTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(128, 220, 8, 128, 145, 130);
    grad.addColorStop(0, 'rgba(255, 248, 214, 0.78)');
    grad.addColorStop(0.45, 'rgba(255, 232, 178, 0.32)');
    grad.addColorStop(1, 'rgba(255, 220, 150, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const brakeGlowTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 42, 42, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 20, 20, 0.3)');
    grad.addColorStop(1, 'rgba(255, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  // Clean unused coupe geometry removed — SUV uses crisp modular body meshes
  // Initialize & dispose Web Audio procedural engine cleanly
  useEffect(() => {
    const audio = new VehicleAudio();
    audio.setMuted(audioMuted);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  // Sync procedural Web Audio city ambience & horn tuning whenever active city changes
  useEffect(() => {
    const city = getActiveCity();
    audioRef.current?.setCityAudioProfile(city.audio);
    const sp = city.spawn;
    resetPhysicsTo(physicsRef.current, sp.x, sp.z, sp.heading);
  }, [activeCityId]);

  // Attach spotlight target object cleanly inside car root
  useEffect(() => {
    const root = carRootRef.current;
    const spot = spotLightRef.current;
    if (!root || !spot) return;
    spotTargetObj.position.set(0, 0.2, -26);
    root.add(spotTargetObj);
    spot.target = spotTargetObj;
    return () => {
      root.remove(spotTargetObj);
    };
  }, [spotTargetObj]);

  useEffect(() => {
    return () => {
      roadGlowTex.dispose();
      brakeGlowTex.dispose();
      metalPbr.dispose();
      rallyBadgeTex.dispose();
      hornPlateTex.dispose();
    };
  }, [roadGlowTex, brakeGlowTex, metalPbr, rallyBadgeTex, hornPlateTex]);

  // Keyboard + first-interaction audio unlock listener
  useEffect(() => {
    const unlockAudio = () => audioRef.current?.unlock();

    const setKey = (code: string, down: boolean) => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          keys.current.forward = down;
          break;
        case 'KeyS':
        case 'ArrowDown':
          keys.current.backward = down;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          keys.current.left = down;
          break;
        case 'KeyD':
        case 'ArrowRight':
          keys.current.right = down;
          break;
        case 'Space':
          keys.current.handbrake = down;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          keys.current.boost = down;
          break;
        case 'KeyR':
          if (down) keys.current.resetPressed = true;
          break;
        case 'KeyH':
          if (down) keys.current.hornPressed = true;
          break;
        case 'KeyE':
          if (down) keys.current.interactPressed = true;
          break;
      }
    };

    const onDown = (e: KeyboardEvent) => {
      unlockAudio();
      if (!startedRef.current) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'KeyL' && !e.repeat) {
        onToggleLightsRef.current();
      }
      if (e.code === 'KeyG' && !e.repeat && !photoModeRef.current) {
        onToggleGarageRef.current();
      }
      if (e.code === 'KeyP' && !e.repeat) {
        onTogglePhotoRef.current();
      }
      if (e.code === 'KeyK' && !e.repeat) {
        onToggleSettingsRef.current();
      }
      if (e.code === 'KeyB' && !e.repeat) {
        onToggleRoadDebugRef.current();
      }
      if (e.code === 'KeyU' && !e.repeat && !photoModeRef.current) {
        onToggleHudRef.current();
      }
      if (e.code === 'KeyT' && !e.repeat && !photoModeRef.current) {
        onToggleTravelRef.current();
      }
      if (e.code === 'KeyV' && !e.repeat && !photoModeRef.current) {
        onToggleRallyHudRef.current();
      }
      if (e.code === 'Tab' && !e.repeat && !photoModeRef.current) {
        e.preventDefault();
        cycleCharacter();
      }
      if (e.code === 'Enter' && !e.repeat) {
        if (storyRuntime.phase === 'briefing') {
          beginStoryMission(physicsRef.current.x, physicsRef.current.z, physicsRef.current.heading);
          return;
        }
        if (storyRuntime.phase === 'failed') {
          retryStoryCheckpoint();
          return;
        }
      }
      if (e.code === 'Escape' && !e.repeat) {
        if (photoModeRef.current) {
          onTogglePhotoRef.current();
        } else {
          onToggleSettingsRef.current();
        }
      }
      if ((e.code === 'KeyH' || e.code === 'KeyE') && e.repeat) return;
      setKey(e.code, true);
    };
    const onUp = (e: KeyboardEvent) => setKey(e.code, false);

    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  // Pre-allocated scratch math objects (zero GC per frame)
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpMat = useMemo(() => new THREE.Matrix4(), []);
  const tmpUp = useMemo(() => new THREE.Vector3(), []);
  const tmpFwd = useMemo(() => new THREE.Vector3(), []);
  const tmpBack = useMemo(() => new THREE.Vector3(), []);
  const tmpRight = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = physicsRef.current;
    const k = keys.current;

    // Fast Travel teleport request, character/vehicle swap, or Story Checkpoint retry teleport
    if (teleportRequest && teleportRequest.id !== lastTeleportIdRef.current) {
      lastTeleportIdRef.current = teleportRequest.id;
      resetPhysicsTo(p, teleportRequest.x, teleportRequest.z, teleportRequest.heading);
    }
    if (characterRuntime.pendingTeleportVehicle) {
      const vt = characterRuntime.pendingTeleportVehicle;
      characterRuntime.pendingTeleportVehicle = null;
      resetPhysicsTo(p, vt.x, vt.z, vt.heading);
    }
    if (storyRuntime.pendingTeleport) {
      const tp = storyRuntime.pendingTeleport;
      storyRuntime.pendingTeleport = null;
      resetPhysicsTo(p, tp.x, tp.z, tp.heading);
      vehicleState.vehicleHealth = 100;
    }

    // Road recovery from R key or HUD Reset button
    const hudResetTriggered = resetSignal !== lastResetSignalRef.current;
    if (k.resetPressed || hudResetTriggered) {
      k.resetPressed = false;
      lastResetSignalRef.current = resetSignal;
      const nearest = findClosestRoadGlobal(p.x, p.z);
      resetPhysicsTo(p, nearest.x, nearest.z, Math.atan2(-nearest.tx, -nearest.tz));
      clearWantedLevel();
      vehicleState.vehicleHealth = 100;
      vehicleState.fuelPct = 82;
    }

    // Pause vehicle physics during title screen, Photo Mode, Briefing, on-foot mode, interior rooms, or GTA switch zoom!
    const paused =
      perfState.pauseWorld ||
      isStoryWorldPaused() ||
      !characterRuntime.inVehicle ||
      Boolean(characterRuntime.activeInterior) ||
      characterRuntime.switching;
    const activeInput =
      startedRef.current && !paused
        ? {
            forward: k.forward || touchInput.forward,
            backward: k.backward || touchInput.backward,
            left: k.left || touchInput.left,
            right: k.right || touchInput.right,
            handbrake: k.handbrake || touchInput.handbrake,
            boost: k.boost || touchInput.boost,
          }
        : { forward: false, backward: false, left: false, right: false, handbrake: false, boost: false };
    const step = paused
      ? {
          fwdX: -Math.sin(p.heading),
          fwdZ: -Math.cos(p.heading),
          rightX: Math.cos(p.heading),
          rightZ: -Math.sin(p.heading),
          didShiftUp: false,
          totalSpeed: Math.hypot(p.vx, p.vz),
          impactIntensity: 0,
        }
      : stepVehiclePhysics(p, activeInput, dt);

    // E key starts Story Mission briefing ("The Late Dabba") or nearby side mission beacon
    if (k.interactPressed && !paused) {
      k.interactPressed = false;
      if (storyRuntime.phase === 'idle' && storyRuntime.nearStartBeacon) {
        openStoryBriefing();
        audioRef.current?.playPickupChime();
      } else if (missionRuntime.nearbyMission && missionRuntime.status === 'idle' && !isStoryActive()) {
        startMission(missionRuntime.nearbyMission.id);
        audioRef.current?.playPickupChime();
      }
    }

    // Step Story Mission, side missions, free-roam ₹ pickups & road-graph police AI
    if (startedRef.current && !paused) {
      stepStoryMission(
        dt,
        p.x,
        p.z,
        p.heading,
        Math.round(step.totalSpeed * 3.6),
        vehicleState.vehicleHealth,
        {
          onCheckpoint: () => audioRef.current?.playPickupChime(),
          onAlert: () => audioRef.current?.playPoliceBlip(),
          onComplete: () => audioRef.current?.playMissionResult(true),
          onFail: () => audioRef.current?.playMissionResult(false),
        }
      );

      if (!isStoryActive()) {
        stepMissionSystem(dt, p.x, p.z, {
          onPickup: () => audioRef.current?.playPickupChime(),
          onCheckpoint: () => audioRef.current?.playPickupChime(),
          onComplete: () => audioRef.current?.playMissionResult(true),
          onFail: () => audioRef.current?.playMissionResult(false),
        });
      }

      stepWantedSystem(
        dt,
        p.x,
        p.z,
        p.heading,
        Math.round(step.totalSpeed * 3.6),
        p.isBoosting,
        step.impactIntensity,
        {
          onStarRaised: () => audioRef.current?.playPoliceBlip(),
          onEscaped: () => audioRef.current?.playMissionResult(true),
          onBusted: () => {
            if (isStoryActive()) {
              failStoryMission('busted');
              audioRef.current?.playMissionResult(false);
            } else {
              clearWantedLevel();
            }
          },
        }
      );
    }

    // Handle Indian car horn (H key or HUD button) -> audio + nudge nearby slower traffic left!
    const hudHornTriggered = hornSignal !== lastHornSignalRef.current;
    if (k.hornPressed || hudHornTriggered) {
      k.hornPressed = false;
      lastHornSignalRef.current = hornSignal;
      audioRef.current?.playHorn();
      triggerTrafficHornYield(p.x, p.z, step.fwdX, step.fwdZ);
    }

    // Handle punchy collision audio thud + camera impact shake + vehicle integrity dip!
    if (step.impactIntensity > 0) {
      vehicleState.impactShake = Math.max(vehicleState.impactShake, step.impactIntensity);
      const dmgMult = isStoryActive() ? 14 : 5.5;
      vehicleState.vehicleHealth = Math.max(isStoryActive() ? 0 : 12, vehicleState.vehicleHealth - step.impactIntensity * dmgMult);
      const nowMs = performance.now();
      if (nowMs - lastImpactAudioTimeRef.current > 130) {
        lastImpactAudioTimeRef.current = nowMs;
        audioRef.current?.playCollisionThud(step.impactIntensity);
      }
    }

    // Gentle fuel sip while driving (auto-refills gently when stationary at low tank so never stranded)
    if (!paused && step.totalSpeed > 3) {
      const rate = p.isBoosting ? 0.42 : 0.14;
      vehicleState.fuelPct = Math.max(18, vehicleState.fuelPct - rate * dt);
    }

    // Live Garage paint sync (instant 3D color swap on all painted SUV panels!)
    const paint = upgradeState.paintColor;
    if (paintBodyMatRef.current) paintBodyMatRef.current.color.set(paint);
    if (paintHoodMatRef.current) paintHoodMatRef.current.color.set(paint);
    if (paintFrameMatRef.current) paintFrameMatRef.current.color.set(paint);
    if (paintTailMatRef.current) paintTailMatRef.current.color.set(paint);
    if (paintDoorLMatRef.current) paintDoorLMatRef.current.color.set(paint);
    if (paintDoorRMatRef.current) paintDoorRMatRef.current.color.set(paint);

    // Resolve live headlights state (auto turns on at dusk/night, L toggles manually)
    const duskAuto = skyState.nightFactor > 0.28 || skyState.sunElevation < 0.14;
    const headlightsOn =
      headlightMode === 'on' ? true : headlightMode === 'off' ? false : duskAuto;

    // Sync shared mutable telemetry (read at 60 FPS by HUD, MiniMap, CameraRig, TireMarks, Particles)
    vehicleState.x = p.x;
    vehicleState.y = p.y;
    vehicleState.z = p.z;
    vehicleState.heading = p.heading;
    vehicleState.speed = p.vFwd;
    vehicleState.totalSpeed = step.totalSpeed;
    vehicleState.speedKmh = Math.round(step.totalSpeed * 3.6);
    vehicleState.steering = p.steerInput;
    vehicleState.lateralSlip = Math.abs(p.vLat);
    vehicleState.isDrifting = p.isDrifting;
    vehicleState.isBraking = p.isBraking;
    vehicleState.isReversing = p.vFwd < -0.5;
    vehicleState.isHardBraking = p.isHardBraking;
    vehicleState.isBoosting = p.isBoosting;
    vehicleState.boostFuel = p.boostFuel;
    vehicleState.rpmNorm = p.rpmNorm;
    vehicleState.gearNum = p.gearNum;
    vehicleState.gear =
      p.vFwd < -0.6
        ? 'R'
        : step.totalSpeed < 0.8
          ? 'N'
          : (String(p.gearNum) as '1' | '2' | '3' | '4' | '5');
    vehicleState.throttle = p.throttle;
    vehicleState.surface = p.surface;
    vehicleState.wheelSpin = p.wheelSpin;
    vehicleState.pitch = p.pitch;
    vehicleState.roll = p.roll;
    vehicleState.onRoad = p.onRoad;
    vehicleState.isBridge = p.isBridge;
    vehicleState.headlightsOn = headlightsOn;
    vehicleState.rearLeft.x = p.rearLeft.x;
    vehicleState.rearLeft.y = p.rearLeft.y;
    vehicleState.rearLeft.z = p.rearLeft.z;
    vehicleState.rearLeft.onGround = p.rearLeft.onGround;
    vehicleState.rearRight.x = p.rearRight.x;
    vehicleState.rearRight.y = p.rearRight.y;
    vehicleState.rearRight.z = p.rearRight.z;
    vehicleState.rearRight.onGround = p.rearRight.onGround;

    // Procedural Web Audio engine, screech, gravel brush, boost jet & shift chime
    audioRef.current?.update({
      rpmNorm: p.rpmNorm,
      speedNorm: clamp(step.totalSpeed / 65, 0, 1),
      throttle: p.throttle,
      lateralSlip: Math.abs(p.vLat),
      isDrifting: p.isDrifting,
      isHardBraking: p.isHardBraking,
      isBoosting: p.isBoosting,
      didShiftUp: step.didShiftUp,
      surface: p.surface,
    });

    // Align car root to terrain slope normal + heading
    if (carRootRef.current) {
      carRootRef.current.position.set(p.x, p.y, p.z);
      tmpFwd.set(step.fwdX, Math.sin(p.slopePitch), step.fwdZ).normalize();
      tmpRight.set(step.rightX, -Math.sin(p.slopeRoll), step.rightZ).normalize();
      tmpUp.crossVectors(tmpRight, tmpFwd).normalize();
      tmpRight.crossVectors(tmpFwd, tmpUp).normalize();
      tmpBack.copy(tmpFwd).negate();

      tmpMat.makeBasis(tmpRight, tmpUp, tmpBack);
      tmpQuat.setFromRotationMatrix(tmpMat);
      carRootRef.current.quaternion.slerp(tmpQuat, clamp(dt * 14, 0, 1));
    }

    if (chassisRef.current) {
      chassisRef.current.rotation.x = p.pitch;
      chassisRef.current.rotation.z = p.roll;
    }

    // Visual steering & wheel spin
    if (wheelFLPivotRef.current) wheelFLPivotRef.current.rotation.y = p.steerAngle * 0.92;
    if (wheelFRPivotRef.current) wheelFRPivotRef.current.rotation.y = p.steerAngle * 0.92;
    for (const wm of wheelMeshesRef.current) {
      if (wm) wm.rotation.x = p.wheelSpin;
    }

    // Reactive Headlights (twin volumetric beams + road projection decal + real spotLight!)
    const nightBoost = 0.55 + skyState.nightFactor * 0.45;
    const beamOpacity = headlightsOn ? 0.14 * nightBoost + (headlightMode === 'on' ? 0.04 : 0) : 0;
    if (headlightBeamLMatRef.current) headlightBeamLMatRef.current.opacity = beamOpacity;
    if (headlightBeamRMatRef.current) headlightBeamRMatRef.current.opacity = beamOpacity;
    if (headlightRoadGlowMatRef.current) {
      headlightRoadGlowMatRef.current.opacity = headlightsOn ? 0.24 + skyState.nightFactor * 0.42 : 0;
    }
    if (headlightLensMatRef.current) {
      headlightLensMatRef.current.color.set(headlightsOn ? '#fffef0' : '#cbd5e1');
    }
    if (spotLightRef.current) {
      spotLightRef.current.intensity = headlightsOn ? 22 + skyState.nightFactor * 68 : 0;
    }

    // Reactive Brake Lights, Reverse Glow & Tailglow bloom
    const brakeIntensity = p.isBraking ? 4.2 : headlightsOn ? 1.65 : 0.72;
    if (brakeLightMatRef.current) brakeLightMatRef.current.emissiveIntensity = brakeIntensity;
    if (brakeLightRMatRef.current) brakeLightRMatRef.current.emissiveIntensity = brakeIntensity;
    if (reverseLightMatRef.current) {
      reverseLightMatRef.current.color.set(p.vFwd < -0.5 ? '#ffffff' : '#334155');
    }
    if (brakeGlowMatRef.current) {
      brakeGlowMatRef.current.opacity = p.isBraking
        ? 0.62
        : headlightsOn
          ? 0.20
          : 0.0;
    }

    // Flickering Nitro Exhaust Flame Cones!
    const t = clock.elapsedTime;
    const showFlame = p.isBoosting;
    if (flameLRef.current && flameRRef.current) {
      flameLRef.current.visible = showFlame;
      flameRRef.current.visible = showFlame;
      if (showFlame) {
        const flicker = 0.85 + Math.sin(t * 48) * 0.2 + Math.cos(t * 73) * 0.15;
        flameLRef.current.scale.set(0.95, flicker * 1.45, 0.95);
        flameRRef.current.scale.set(0.95, (flicker * 1.05) * 1.45, 0.95);
      }
    }
    if (flameMatRef.current && showFlame) {
      flameMatRef.current.color.set(Math.sin(t * 60) > 0 ? '#fb923c' : '#fde047');
    }
    if (rallyFlagRef.current) {
      rallyFlagRef.current.rotation.y = Math.sin(t * (7.5 + step.totalSpeed * 0.35)) * 0.3;
    }
  });

  // Chunky off-road 4x4 wheel with deep tread, cross-drilled brake rotor disc & red caliper
  const renderWheel = (idx: number, isRight: boolean) => (
    <group>
      {/* Steel ventilated brake rotor disc inside wheel hub */}
      <mesh position={[isRight ? -0.04 : 0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 0.055, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.86} roughness={0.3} bumpMap={metalPbr.bumpMap} bumpScale={0.01} />
      </mesh>
      <mesh position={[isRight ? -0.02 : 0.02, 0.12, -0.14]}>
        <boxGeometry args={[0.18, 0.2, 0.2]} />
        <meshStandardMaterial color="#dc2626" metalness={0.42} roughness={0.32} />
      </mesh>
      <group
        ref={(el) => {
          wheelMeshesRef.current[idx] = el;
        }}
      >
        {/* Wide chunky off-road mud tire */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.46, 0.46, 0.38, 20]} />
          <meshStandardMaterial color="#181b20" roughness={0.92} />
        </mesh>
        {/* Matte-black alloy rim ring */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.29, 0.29, 0.395, 14]} />
          <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.32} />
        </mesh>
        {/* Machined 5-spoke silver star */}
        {[0, 1, 2, 3, 4].map((s) => (
          <mesh key={s} rotation={[(s / 5) * Math.PI * 2, 0, 0]}>
            <boxGeometry args={[0.41, 0.26, 0.065]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
          </mesh>
        ))}
      </group>
    </group>
  );

  return (
    <group ref={carRootRef} visible={inVehicleUi} position={[vehicleState.x, vehicleState.y, vehicleState.z]}>
      {/* Headlight road projection decal right ahead of the bumper */}
      <mesh position={[0, 0.08, -9.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[7.4, 15.5]} />
        <meshBasicMaterial
          ref={headlightRoadGlowMatRef}
          map={roadGlowTex}
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Real SpotLight illuminating roads at dusk/night */}
      <spotLight
        ref={spotLightRef}
        position={[0, 1.25, -2.1]}
        angle={0.48}
        penumbra={0.68}
        distance={58}
        decay={1.4}
        color="#fff2cc"
        intensity={0}
      />

      {/* Driven Vehicle Chassis — full custom Thar 4x4 when driving SUV, or swapped fleet model! */}
      <group ref={chassisRef}>
        {drivenKind !== 'suv' && (
          <VehicleModelByKind kind={drivenKind} color={drivenColor} />
        )}
        <group visible={drivenKind === 'suv'}>
        {/* High-clearance matte-black ladder frame & rocker sills */}
        <mesh position={[0, 0.56, 0]} castShadow>
          <boxGeometry args={[1.92, 0.24, 4.18]} />
          <meshStandardMaterial color="#181c22" roughness={0.78} metalness={0.2} />
        </mesh>

        {/* Main Pearlescent White lower tub — clearcoated MeshPhysicalMaterial */}
        <mesh position={[0, 0.94, 0.16]} castShadow receiveShadow>
          <boxGeometry args={[1.96, 0.68, 3.88]} />
          <meshPhysicalMaterial ref={paintBodyMatRef} color="#f8fafc" metalness={0.32} roughness={0.22} clearcoat={0.92} clearcoatRoughness={0.08} roughnessMap={metalPbr.roughnessMap} />
        </mesh>

        {/* Raised squared flat SUV hood with subtle power dome & clearcoat */}
        <mesh position={[0, 1.18, -1.24]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.44, 1.56]} />
          <meshPhysicalMaterial ref={paintHoodMatRef} color="#f8fafc" metalness={0.32} roughness={0.22} clearcoat={0.92} clearcoatRoughness={0.08} roughnessMap={metalPbr.roughnessMap} />
        </mesh>
        {/* Right A-pillar off-road air snorkel intake */}
        <group position={[1.03, 1.48, -0.68]}>
          <mesh position={[0, 0.36, 0.1]} rotation={[-0.18, 0, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.06, 0.88, 8]} />
            <meshStandardMaterial color="#181c22" roughness={0.72} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.82, 0.02]}>
            <boxGeometry args={[0.14, 0.12, 0.18]} />
            <meshStandardMaterial color="#111827" roughness={0.65} />
          </mesh>
        </group>
        {/* Black rubber hood latches */}
        {[-0.86, 0.86].map((lx) => (
          <mesh key={`latch-${lx}`} position={[lx, 1.26, -1.68]}>
            <boxGeometry args={[0.08, 0.12, 0.16]} />
            <meshStandardMaterial color="#111827" roughness={0.6} />
          </mesh>
        ))}

        {/* Matte-black front steel bull-bar bumper + winch fairlead + tow hooks */}
        <mesh position={[0, 0.68, -2.26]} castShadow>
          <boxGeometry args={[2.16, 0.34, 0.36]} />
          <meshStandardMaterial color="#1a1f26" roughness={0.68} metalness={0.42} bumpMap={metalPbr.bumpMap} bumpScale={0.015} />
        </mesh>
        <mesh position={[0, 0.72, -2.45]}>
          <boxGeometry args={[0.62, 0.14, 0.08]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} />
        </mesh>
        {[-0.45, 0.45].map((tx) => (
          <mesh key={`tow-${tx}`} position={[tx, 0.68, -2.47]}>
            <boxGeometry args={[0.14, 0.16, 0.12]} />
            <meshStandardMaterial color="#dc2626" roughness={0.4} />
          </mesh>
        ))}

        {/* Signature vertical 7-slot black jeep grille */}
        <mesh position={[0, 1.06, -2.04]}>
          <boxGeometry args={[1.38, 0.48, 0.08]} />
          <meshStandardMaterial color="#181c22" roughness={0.65} />
        </mesh>
        {[-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54].map((gx) => (
          <mesh key={`slot-${gx}`} position={[gx, 1.06, -2.09]}>
            <boxGeometry args={[0.09, 0.36, 0.06]} />
            <meshStandardMaterial color="#090c10" roughness={0.85} />
          </mesh>
        ))}

        {/* Matte-black chunky flared wheel-arch fenders, recessed wheel-well liners & rock-slider side steps */}
        {[
          [-1.08, -1.32],
          [1.08, -1.32],
          [-1.08, 1.24],
          [1.08, 1.24],
        ].map(([fx, fz], i) => (
          <group key={`fender-${i}`}>
            <mesh position={[fx, 0.96, fz]} castShadow receiveShadow>
              <boxGeometry args={[0.32, 0.22, 1.12]} />
              <meshStandardMaterial color="#1a1f26" roughness={0.74} metalness={0.2} />
            </mesh>
            <mesh position={[fx * 0.88, 0.78, fz]}>
              <boxGeometry args={[0.14, 0.28, 0.92]} />
              <meshStandardMaterial color="#0b0e13" roughness={0.92} />
            </mesh>
          </group>
        ))}
        {[-1.08, 1.08].map((sx) => (
          <mesh key={`step-${sx}`} position={[sx, 0.46, -0.02]}>
            <boxGeometry args={[0.24, 0.1, 1.62]} />
            <meshStandardMaterial color="#1f242c" roughness={0.65} />
          </mesh>
        ))}

        {/* White boxy side door panels + black door handles */}
        {[-1.01, 1.01].map((dx) => (
          <group key={`door-${dx}`}>
            <mesh position={[dx, 1.14, 0.04]} castShadow receiveShadow>
              <boxGeometry args={[0.08, 0.42, 1.38]} />
              <meshPhysicalMaterial
                ref={dx < 0 ? paintDoorLMatRef : paintDoorRMatRef}
                color="#f8fafc"
                metalness={0.32}
                roughness={0.22}
                clearcoat={0.92}
                clearcoatRoughness={0.08}
              />
            </mesh>
            <mesh position={[dx + (dx < 0 ? -0.05 : 0.05), 1.22, 0.42]}>
              <boxGeometry args={[0.06, 0.07, 0.22]} />
              <meshStandardMaterial color="#111827" roughness={0.5} />
            </mesh>
          </group>
        ))}

        {/* White rear tailgate door with spare-tire carrier bracket arms & CHMSL stop bar */}
        <mesh position={[0, 1.1, 2.08]} castShadow receiveShadow>
          <boxGeometry args={[1.92, 0.84, 0.14]} />
          <meshPhysicalMaterial ref={paintTailMatRef} color="#f8fafc" metalness={0.32} roughness={0.22} clearcoat={0.92} clearcoatRoughness={0.08} />
        </mesh>
        {/* Steel spare-wheel mounting bracket arms */}
        {[-0.28, 0.28].map((bx) => (
          <mesh key={`cararm-${bx}`} position={[bx, 1.24, 2.18]}>
            <boxGeometry args={[0.09, 0.22, 0.18]} />
            <meshStandardMaterial color="#1f2937" metalness={0.62} roughness={0.42} />
          </mesh>
        ))}
        {/* High-mount LED stop lamp above spare wheel */}
        <mesh position={[0, 1.82, 2.16]}>
          <boxGeometry args={[0.52, 0.08, 0.06]} />
          <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
        </mesh>

        {/* Matte-black rear steel bumper + exhaust tip with nitro flame */}
        <mesh position={[0, 0.66, 2.22]} castShadow>
          <boxGeometry args={[2.12, 0.28, 0.34]} />
          <meshStandardMaterial color="#1a1f26" roughness={0.74} />
        </mesh>
        {[-0.58, 0.58].map((ex, i) => (
          <group key={`ex-${ex}`} position={[ex, 0.46, 2.34]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.075, 0.075, 0.24, 10]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh
              ref={i === 0 ? flameLRef : flameRRef}
              position={[0, 0, 0.54]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.13, 1.05, 8]} />
              <meshBasicMaterial
                ref={i === 0 ? flameMatRef : undefined}
                color="#ff9929"
                transparent
                opacity={0.92}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}

        {/* Iconic Indian rear HORN OK PLEASE bumper plate */}
        <mesh position={[0, 0.67, 2.4]}>
          <planeGeometry args={[1.38, 0.32]} />
          <meshBasicMaterial map={hornPlateTex} />
        </mesh>

        {/* ICONIC REAR-MOUNTED FULL-SIZE SPARE TIRE with rally number badge (07)! */}
        <group position={[0, 1.26, 2.34]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.47, 0.47, 0.34, 22]} />
            <meshStandardMaterial color="#171a1f" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.27, 0.27, 0.36, 14]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.86} roughness={0.22} />
          </mesh>
          {[0, 1, 2, 3, 4].map((s) => (
            <mesh key={s} rotation={[0, (s / 5) * Math.PI * 2, 0]}>
              <boxGeometry args={[0.42, 0.38, 0.07]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
            </mesh>
          ))}
          <mesh position={[0, 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.31, 20]} />
            <meshBasicMaterial map={rallyBadgeTex} />
          </mesh>
        </group>

        {/* Small fluttering rally pennant flag mounted on rear roof-rack whip antenna */}
        <group position={[-0.84, 2.12, 1.88]}>
          <mesh position={[0, 0.56, 0]}>
            <cylinderGeometry args={[0.022, 0.028, 1.12, 6]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh ref={rallyFlagRef} position={[0.26, 0.98, 0]}>
            <boxGeometry args={[0.52, 0.28, 0.03]} />
            <meshBasicMaterial color="#f97316" />
          </mesh>
        </group>

        {/* Open-top cabin tub + rugged interior seats & dash */}
        <mesh position={[0, 1.02, 0.45]}>
          <boxGeometry args={[1.68, 0.22, 2.75]} />
          <meshStandardMaterial color="#1f242b" roughness={0.9} />
        </mesh>
        {/* Front & rear charcoal-tan 4x4 seats */}
        {[-0.44, 0.44].map((sx) => (
          <group key={`seat-${sx}`}>
            <mesh position={[sx, 1.38, 0.18]} rotation={[-0.14, 0, 0]} castShadow>
              <boxGeometry args={[0.52, 0.68, 0.22]} />
              <meshStandardMaterial color="#3c3732" roughness={0.85} />
            </mesh>
            <mesh position={[sx, 1.82, 0.25]}>
              <boxGeometry args={[0.28, 0.18, 0.16]} />
              <meshStandardMaterial color="#2a2623" roughness={0.85} />
            </mesh>
          </group>
        ))}
        {/* Rear bench seat */}
        <mesh position={[0, 1.36, 1.24]} castShadow>
          <boxGeometry args={[1.48, 0.56, 0.28]} />
          <meshStandardMaterial color="#3c3732" roughness={0.85} />
        </mesh>
        {/* Steering wheel (right-hand drive Indian spec!) & cluster */}
        <mesh position={[0.44, 1.48, -0.34]} rotation={[0.42, 0, 0]}>
          <torusGeometry args={[0.16, 0.028, 6, 16]} />
          <meshStandardMaterial color="#111827" roughness={0.45} />
        </mesh>
        <mesh position={[0.44, 1.38, -0.48]}>
          <boxGeometry args={[0.42, 0.12, 0.08]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>

        {/* Upright retro windshield frame + physical clearcoat reflective glass */}
        <mesh position={[0, 1.72, -0.52]} rotation={[-0.16, 0, 0]} castShadow>
          <boxGeometry args={[1.92, 0.78, 0.12]} />
          <meshPhysicalMaterial ref={paintFrameMatRef} color="#f8fafc" metalness={0.32} roughness={0.22} clearcoat={0.92} clearcoatRoughness={0.08} />
        </mesh>
        <mesh position={[0, 1.72, -0.52]} rotation={[-0.16, 0, 0]}>
          <boxGeometry args={[1.64, 0.58, 0.14]} />
          <meshPhysicalMaterial color="#102030" metalness={0.12} roughness={0.05} ior={1.52} reflectivity={0.95} clearcoat={1.0} clearcoatRoughness={0.04} transparent opacity={0.46} />
        </mesh>
        {/* Side wing mirrors */}
        {[-1.08, 1.08].map((mx) => (
          <mesh key={`mir-${mx}`} position={[mx, 1.46, -0.48]}>
            <boxGeometry args={[0.24, 0.18, 0.14]} />
            <meshStandardMaterial color="#181c22" roughness={0.6} />
          </mesh>
        ))}

        {/* MATTE-BLACK FULL ROLL-CAGE & TUBULAR ROOF RACK */}
        {/* Vertical C & B pillars */}
        {[-0.86, 0.86].map((rx) => (
          <group key={`cage-${rx}`}>
            <mesh position={[rx, 1.72, 0.65]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.88, 8]} />
              <meshStandardMaterial color="#181c22" metalness={0.45} roughness={0.45} />
            </mesh>
            <mesh position={[rx, 1.72, 1.88]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.88, 8]} />
              <meshStandardMaterial color="#181c22" metalness={0.45} roughness={0.45} />
            </mesh>
            {/* Horizontal top rail */}
            <mesh position={[rx, 2.12, 0.68]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 2.52, 8]} />
              <meshStandardMaterial color="#181c22" metalness={0.45} roughness={0.45} />
            </mesh>
          </group>
        ))}
        {/* Overhead roof-rack crossbars + auxiliary amber LED lightbar pods */}
        {[-0.45, 0.65, 1.32, 1.88].map((rz) => (
          <mesh key={`rack-${rz}`} position={[0, 2.12, rz]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.045, 0.045, 1.78, 8]} />
            <meshStandardMaterial color="#181c22" metalness={0.55} roughness={0.42} />
          </mesh>
        ))}
        {/* Auxiliary amber rally light pods along front roof rail */}
        {[-0.46, 0, 0.46].map((lx) => (
          <group key={`pod-${lx}`} position={[lx, 2.22, -0.45]}>
            <mesh>
              <boxGeometry args={[0.24, 0.14, 0.12]} />
              <meshStandardMaterial color="#111827" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, 0, -0.065]}>
              <planeGeometry args={[0.18, 0.09]} />
              <meshBasicMaterial color="#fbbf24" toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* Retro Twin Round LED Halo Headlights + Volumetric Cones (HDR un-tonemapped for selective bloom!) */}
        {[-0.64, 0.64].map((hx, i) => (
          <group key={`hl-${hx}`} position={[hx, 1.08, -2.09]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.19, 0.19, 0.08, 14]} />
              <meshBasicMaterial ref={i === 0 ? headlightLensMatRef : undefined} color="#fffef0" toneMapped={false} />
            </mesh>
            <mesh position={[0, -0.45, -7.2]} rotation={[Math.PI / 2 + 0.05, 0, 0]}>
              <coneGeometry args={[1.95, 14.5, 12, 1, true]} />
              <meshBasicMaterial
                ref={i === 0 ? headlightBeamLMatRef : headlightBeamRMatRef}
                color="#fff3c4"
                transparent
                opacity={0.04}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}

        {/* Classic boxy vertical LED Brake Lights & Reverse Glow */}
        {[-0.84, 0.84].map((tx, i) => (
          <group key={`tail-${tx}`} position={[tx, 1.08, 2.16]}>
            <mesh>
              <boxGeometry args={[0.24, 0.42, 0.08]} />
              <meshStandardMaterial
                ref={i === 0 ? brakeLightMatRef : brakeLightRMatRef}
                color="#ef4444"
                emissive="#ff1a1a"
                emissiveIntensity={0.85}
                roughness={0.2}
              />
            </mesh>
            <mesh position={[0, -0.14, 0.02]}>
              <boxGeometry args={[0.14, 0.12, 0.06]} />
              <meshBasicMaterial ref={i === 0 ? reverseLightMatRef : undefined} color="#334155" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 1.08, 2.26]}>
          <planeGeometry args={[2.6, 0.9]} />
          <meshBasicMaterial
            ref={brakeGlowMatRef}
            map={brakeGlowTex}
            transparent
            opacity={0.0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        </group>
      </group>

      {/* 4 Chunky Off-Road Wheels (Thar 4x4 only — swapped fleet models render their own detailed alloys!) */}
      <group visible={drivenKind === 'suv'}>
      <group ref={wheelFLPivotRef} position={[-1.08, 0.46, -1.32]}>
        {renderWheel(0, false)}
      </group>
      <group ref={wheelFRPivotRef} position={[1.08, 0.46, -1.32]}>
        {renderWheel(1, true)}
      </group>
      <group position={[-1.08, 0.46, 1.24]}>{renderWheel(2, false)}</group>
      <group position={[1.08, 0.46, 1.24]}>{renderWheel(3, true)}</group>
      </group>
    </group>
  );
}
