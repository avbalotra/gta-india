import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { characterRuntime } from '../characters/CharacterSystem';
import { getActiveCity } from '../world/ActiveCity';
import { clamp, lerp } from '../world/Biomes';
import { getTerrainHeight } from '../world/RoadNetwork';
import { perfState, vehicleState } from '../state/worldState';
import type { TeleportRequest } from '../state/worldState';

interface CameraRigProps {
  teleportRequest: TeleportRequest | null;
  started: boolean;
  photoMode: boolean;
  photoFov: number;
  quality: 'low' | 'medium' | 'high';
}

export function CameraRig({ teleportRequest, started, photoMode, photoFov, quality }: CameraRigProps) {
  const { camera, gl, scene } = useThree();

  const orbit = useRef({
    yawOffset: 0,
    pitchOffset: 0.22,
    distance: 10.6,
    steerLook: 0,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    lastOrbitTime: 0,
    initialized: false,
    lastTeleportId: -1,
  });

  const lookTarget = useRef(new THREE.Vector3(vehicleState.x, vehicleState.y + 1.4, vehicleState.z));
  const desiredPos = useRef(new THREE.Vector3());
  const desiredLook = useRef(new THREE.Vector3());

  // Mouse-drag orbit + wheel zoom on the WebGL canvas
  useEffect(() => {
    const dom = gl.domElement;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      orbit.current.isDragging = true;
      orbit.current.lastX = e.clientX;
      orbit.current.lastY = e.clientY;
    };

    const onMove = (e: PointerEvent) => {
      if (!orbit.current.isDragging) return;
      const dx = e.clientX - orbit.current.lastX;
      const dy = e.clientY - orbit.current.lastY;
      orbit.current.lastX = e.clientX;
      orbit.current.lastY = e.clientY;
      orbit.current.yawOffset -= dx * 0.0055;
      orbit.current.pitchOffset = clamp(orbit.current.pitchOffset + dy * 0.004, 0.08, 0.92);
      orbit.current.lastOrbitTime = performance.now();
    };

    const onUp = () => {
      orbit.current.isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      orbit.current.distance = clamp(orbit.current.distance + e.deltaY * 0.012, 7.2, 22);
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const o = orbit.current;

    // Live cinematic view sweeping down the active city's showcase street on the Title Screen
    if (!started) {
      const look = getActiveCity().spawn.titleLookAt;
      const t = clock.elapsedTime * 0.2;
      camera.position.set(
        vehicleState.x + Math.sin(t) * 6.5,
        vehicleState.y + 4.8 + Math.sin(t * 0.9) * 0.8,
        vehicleState.z + 18 + Math.cos(t) * 4.0
      );
      camera.lookAt(look[0], vehicleState.y + look[1], look[2]);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = 50;
        camera.updateProjectionMatrix();
      }
      o.initialized = false;
      return;
    }

    // Yield camera ownership during GTA character switch zoom, on-foot mode & enterable interiors
    if (characterRuntime.switching || characterRuntime.activeInterior || !characterRuntime.inVehicle) {
      o.initialized = false;
      return;
    }

    // Smoothly return orbit back behind the car after the player stops dragging (never in Photo Mode!)
    const sinceDrag = (performance.now() - o.lastOrbitTime) / 1000;
    if (!photoMode && !o.isDragging && sinceDrag > 1.35) {
      const returnSpeed = vehicleState.totalSpeed > 3 ? 2.4 : 1.1;
      o.yawOffset = lerp(o.yawOffset, 0, clamp(dt * returnSpeed, 0, 1));
      o.pitchOffset = lerp(o.pitchOffset, 0.24, clamp(dt * 1.5, 0, 1));
    }

    const yaw = vehicleState.heading + o.yawOffset;
    const speedNorm = clamp(vehicleState.totalSpeed / 52.8, 0, 1);
    const dist = o.distance + speedNorm * 1.6 + (vehicleState.isBoosting ? 0.45 : 0);
    const height = Math.sin(o.pitchOffset) * dist + 1.55;
    const horiz = Math.cos(o.pitchOffset) * dist;

    // Camera position behind vehicle heading
    let cx = vehicleState.x + Math.sin(yaw) * horiz;
    let cz = vehicleState.z + Math.cos(yaw) * horiz;
    let cy = vehicleState.y + height;

    // Prevent camera from dipping below hills, dunes, or cliffs
    const groundAtCam = Math.max(0.5, getTerrainHeight(cx, cz));
    if (cy < groundAtCam + 2.2) {
      cy = groundAtCam + 2.2;
    }

    // Decay collision impact shake smoothly
    vehicleState.impactShake = Math.max(0, vehicleState.impactShake - dt * 3.8);

    // Subtle high-speed, Nitro Boost & collision impact micro-shake tied to clamped speed curve
    const shakeStrength =
      (Math.max(0, speedNorm - 0.65) * 0.042 + (vehicleState.isBoosting ? 0.038 : 0)) *
        (o.isDragging ? 0.35 : 1) +
      vehicleState.impactShake * 0.34;
    if (shakeStrength > 0.001) {
      const t = clock.elapsedTime;
      cx += Math.sin(t * 47.3) * shakeStrength;
      cy += Math.cos(t * 53.7) * shakeStrength * 0.7;
    }

    desiredPos.current.set(cx, cy, cz);

    // Slight look-ahead offset into the direction of steering + forward speed
    const targetSteerLook = vehicleState.steering * speedNorm * 2.15;
    o.steerLook = lerp(o.steerLook, targetSteerLook, clamp(dt * 4.5, 0, 1));

    const fwdX = -Math.sin(vehicleState.heading);
    const fwdZ = -Math.cos(vehicleState.heading);
    const leftX = -Math.cos(vehicleState.heading); // steerInput +1 = left
    const leftZ = Math.sin(vehicleState.heading);

    const lookDist = 3.6 + speedNorm * 3.1;
    const lookX = vehicleState.x + fwdX * lookDist + leftX * o.steerLook;
    const lookZ = vehicleState.z + fwdZ * lookDist + leftZ * o.steerLook;
    const lookY = vehicleState.y + 2.05;

    // Instant snap on mount or Fast Travel teleport
    const didTeleport = teleportRequest && teleportRequest.id !== o.lastTeleportId;
    if (!o.initialized || didTeleport) {
      o.initialized = true;
      if (teleportRequest) o.lastTeleportId = teleportRequest.id;
      o.yawOffset = 0;
      o.pitchOffset = 0.22;
      o.steerLook = 0;
      camera.position.copy(desiredPos.current);
      lookTarget.current.set(lookX, lookY, lookZ);
    } else {
      desiredLook.current.set(lookX, lookY, lookZ);
      camera.position.lerp(desiredPos.current, clamp(dt * 7.8, 0, 1));
      lookTarget.current.lerp(desiredLook.current, clamp(dt * 11.0, 0, 1));
    }

    camera.lookAt(lookTarget.current);

    // Dynamic speed + Nitro Boost FOV kick (or manual Photo Mode FOV slider!)
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = photoMode
        ? photoFov
        : 52 + speedNorm * 9.5 + (vehicleState.isBoosting ? 4.2 : 0);
      camera.fov = lerp(camera.fov, targetFov, clamp(dt * 6.0, 0, 1));
      camera.updateProjectionMatrix();
    }

    // Crisp on-demand PNG capture fallback when PostProcessing is off (Low quality)
    if (perfState.captureRequested && quality === 'low') {
      perfState.captureRequested = false;
      gl.render(scene, camera);
      try {
        const url = gl.domElement.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `india-roam-${Date.now()}.png`;
        link.click();
      } catch {
        // Ignore tainted canvas errors
      }
    }
  });

  return null;
}
