import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getDrivableHeight } from '../world/RoadGraph';
import {
  CHARACTER_ORDER,
  CHARACTER_PROFILES,
  INTERIOR_ENTRANCES,
  REAL_VEHICLE_SPECS,
  characterRuntime,
  completeSwitchCharacter,
  notifyCharacterState,
} from './CharacterSystem';
import type { CharacterId, CharacterProfile } from './CharacterSystem';
import { perfState, vehicleState } from '../state/worldState';

interface ArticulatedRefs {
  root: THREE.Group | null;
  torso: THREE.Group | null;
  armL: THREE.Group | null;
  armR: THREE.Group | null;
  legL: THREE.Group | null;
  legR: THREE.Group | null;
}

// Multi-part articulated stylized human protagonist (distinct outfits, sunglasses/backpack/blazer, zero sliding capsules!)
function ArticulatedCharacterMesh({
  profile,
  bind,
}: {
  profile: CharacterProfile;
  bind: (key: keyof ArticulatedRefs, el: THREE.Group | null) => void;
}) {
  return (
    <group ref={(el) => bind('root', el)}>
      {/* Articulated Legs */}
      <group ref={(el) => bind('legL', el)} position={[-0.14, 0.88, 0]}>
        <mesh position={[0, -0.4, 0]} castShadow>
          <boxGeometry args={[0.18, 0.8, 0.2]} />
          <meshStandardMaterial color={profile.pantsColor} roughness={0.86} />
        </mesh>
        <mesh position={[0, -0.82, -0.05]}>
          <boxGeometry args={[0.2, 0.12, 0.32]} />
          <meshStandardMaterial color={profile.shoeColor} roughness={0.55} />
        </mesh>
      </group>
      <group ref={(el) => bind('legR', el)} position={[0.14, 0.88, 0]}>
        <mesh position={[0, -0.4, 0]} castShadow>
          <boxGeometry args={[0.18, 0.8, 0.2]} />
          <meshStandardMaterial color={profile.pantsColor} roughness={0.86} />
        </mesh>
        <mesh position={[0, -0.82, -0.05]}>
          <boxGeometry args={[0.2, 0.12, 0.32]} />
          <meshStandardMaterial color={profile.shoeColor} roughness={0.55} />
        </mesh>
      </group>

      {/* Torso + Accessories */}
      <group ref={(el) => bind('torso', el)} position={[0, 1.24, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.48, 0.68, 0.28]} />
          <meshStandardMaterial color={profile.topColor} roughness={profile.hasBlazer ? 0.55 : 0.78} />
        </mesh>
        {/* Hoodie backpack (Aarav) */}
        {profile.hasBackpack && (
          <mesh position={[0, 0.04, 0.22]} castShadow>
            <boxGeometry args={[0.34, 0.46, 0.18]} />
            <meshStandardMaterial color="#1e293b" roughness={0.75} />
          </mesh>
        )}
        {/* Smart blazer lapels (Meera) */}
        {profile.hasBlazer && (
          <mesh position={[0, 0.08, -0.15]}>
            <boxGeometry args={[0.18, 0.42, 0.04]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        )}

        {/* Head & Hair */}
        <mesh position={[0, 0.54, 0]} castShadow>
          <boxGeometry args={[0.3, 0.32, 0.3]} />
          <meshStandardMaterial color={profile.skinColor} roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.69, 0.02]}>
          <boxGeometry args={[0.32, 0.1, 0.32]} />
          <meshStandardMaterial color={profile.hairColor} roughness={0.85} />
        </mesh>
        {/* Sunglasses (Kabir) */}
        {profile.hasSunglasses && (
          <mesh position={[0, 0.56, -0.16]}>
            <boxGeometry args={[0.26, 0.075, 0.04]} />
            <meshStandardMaterial color="#0b0f17" metalness={0.8} roughness={0.18} />
          </mesh>
        )}

        {/* Articulated Arms */}
        <group ref={(el) => bind('armL', el)} position={[-0.32, 0.24, 0]}>
          <mesh position={[0, -0.28, 0]} castShadow>
            <boxGeometry args={[0.14, 0.56, 0.16]} />
            <meshStandardMaterial color={profile.topColor} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.6, 0]}>
            <boxGeometry args={[0.12, 0.12, 0.12]} />
            <meshStandardMaterial color={profile.skinColor} roughness={0.72} />
          </mesh>
        </group>
        <group ref={(el) => bind('armR', el)} position={[0.32, 0.24, 0]}>
          <mesh position={[0, -0.28, 0]} castShadow>
            <boxGeometry args={[0.14, 0.56, 0.16]} />
            <meshStandardMaterial color={profile.topColor} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.6, 0]}>
            <boxGeometry args={[0.12, 0.12, 0.12]} />
            <meshStandardMaterial color={profile.skinColor} roughness={0.72} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

interface CharacterControllerProps {
  started: boolean;
  photoMode: boolean;
}

export function CharacterController({ started, photoMode }: CharacterControllerProps) {
  const { camera } = useThree();
  const rigRefs = useRef<Record<CharacterId, ArticulatedRefs>>({
    kabir: { root: null, torso: null, armL: null, armR: null, legL: null, legR: null },
    aarav: { root: null, torso: null, armL: null, armR: null, legL: null, legR: null },
    meera: { root: null, torso: null, armL: null, armR: null, legL: null, legR: null },
  });

  const keys = useRef({ w: false, s: false, a: false, d: false, shift: false });
  const switchedMidRef = useRef(false);
  const footOrbitYaw = useRef(0);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (!started || photoMode) return;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.current.w = true;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.current.s = true;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.current.a = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.current.d = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.current.shift = true;

      // F -> Enter / Exit nearest vehicle cleanly
      if (e.code === 'KeyF' && !e.repeat && !characterRuntime.activeInterior && !characterRuntime.switching) {
        const ch = characterRuntime.characters[characterRuntime.activeId];
        if (characterRuntime.inVehicle) {
          // Exit active vehicle to left door curb
          const spec = REAL_VEHICLE_SPECS[characterRuntime.activeVehicleKind];
          const rx = Math.cos(vehicleState.heading);
          const rz = -Math.sin(vehicleState.heading);
          if (characterRuntime.activeVehicleId) {
            const fv = characterRuntime.fleet.find((v) => v.id === characterRuntime.activeVehicleId);
            if (fv) {
              fv.x = vehicleState.x;
              fv.y = vehicleState.y;
              fv.z = vehicleState.z;
              fv.heading = vehicleState.heading;
            }
          }
          ch.x = vehicleState.x + rx * spec.doorOffsetX;
          ch.z = vehicleState.z + rz * spec.doorOffsetX;
          ch.y = getDrivableHeight(ch.x, ch.z, vehicleState.y).height;
          ch.heading = vehicleState.heading;
          ch.inVehicle = false;
          characterRuntime.inVehicle = false;
          notifyCharacterState();
        } else if (characterRuntime.nearVehicleId) {
          // Enter nearest parked fleet vehicle!
          const fv = characterRuntime.fleet.find((v) => v.id === characterRuntime.nearVehicleId);
          if (fv) {
            ch.inVehicle = true;
            ch.vehicleId = fv.id;
            characterRuntime.inVehicle = true;
            characterRuntime.activeVehicleId = fv.id;
            characterRuntime.activeVehicleKind = fv.kind;
            characterRuntime.pendingTeleportVehicle = {
              x: fv.x,
              z: fv.z,
              heading: fv.heading,
              kind: fv.kind,
              id: fv.id,
            };
            notifyCharacterState();
          }
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.current.w = false;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.current.s = false;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.current.a = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.current.d = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.current.shift = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [started, photoMode]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const activeCh = characterRuntime.characters[characterRuntime.activeId];

    // Decay action toast timer
    if (characterRuntime.actionToast) {
      characterRuntime.actionToast.timer -= dt;
      if (characterRuntime.actionToast.timer <= 0) {
        characterRuntime.actionToast = null;
        notifyCharacterState();
      }
    }

    // 1. GTA V/VI Aerial Switch Camera Transition (zoom out -> pan -> zoom in!)
    if (characterRuntime.switching) {
      characterRuntime.switchTimer += dt;
      const p = Math.min(1, characterRuntime.switchTimer / characterRuntime.switchDuration);
      const ease = p * p * (3 - 2 * p);
      if (p >= 0.5 && !switchedMidRef.current) {
        switchedMidRef.current = true;
        completeSwitchCharacter();
      }
      const arc = Math.sin(p * Math.PI);
      const cx = THREE.MathUtils.lerp(characterRuntime.switchFrom.x, characterRuntime.switchTo.x, ease);
      const cz = THREE.MathUtils.lerp(characterRuntime.switchFrom.z, characterRuntime.switchTo.z, ease);
      const cy = THREE.MathUtils.lerp(characterRuntime.switchFrom.y, characterRuntime.switchTo.y, ease) + 12 + arc * 145;
      camera.position.set(cx, cy, cz + 14 + arc * 42);
      camera.lookAt(cx, cy - 16 - arc * 120, cz);
      if (p >= 1) {
        characterRuntime.switching = false;
        switchedMidRef.current = false;
        notifyCharacterState();
      }
      return;
    }

    // 2. Sync active player position when driving a vehicle
    if (characterRuntime.inVehicle && !characterRuntime.activeInterior) {
      activeCh.x = vehicleState.x;
      activeCh.y = vehicleState.y;
      activeCh.z = vehicleState.z;
      activeCh.heading = vehicleState.heading;
      activeCh.movingSpeed = 0;
      if (characterRuntime.activeVehicleId) {
        const fv = characterRuntime.fleet.find((v) => v.id === characterRuntime.activeVehicleId);
        if (fv) {
          fv.x = vehicleState.x;
          fv.y = vehicleState.y;
          fv.z = vehicleState.z;
          fv.heading = vehicleState.heading;
        }
      }
    }

    // 3. On-foot movement & smooth articulated third-person camera
    if (!characterRuntime.inVehicle && !characterRuntime.activeInterior && started && !perfState.pauseWorld) {
      const k = keys.current;
      const fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0);
      const turn = (k.a ? 1 : 0) - (k.d ? 1 : 0);
      if (turn !== 0) footOrbitYaw.current += turn * dt * 2.4;
      const speed = fwd !== 0 ? (k.shift ? 8.2 : 4.2) : 0;
      activeCh.movingSpeed = speed;
      if (speed > 0) {
        const moveHeading = footOrbitYaw.current + (fwd < 0 ? Math.PI : 0);
        activeCh.heading = moveHeading;
        activeCh.x += -Math.sin(moveHeading) * speed * dt;
        activeCh.z += -Math.cos(moveHeading) * speed * dt;
        activeCh.y = getDrivableHeight(activeCh.x, activeCh.z, activeCh.y).height;
        vehicleState.x = activeCh.x;
        vehicleState.y = activeCh.y;
        vehicleState.z = activeCh.z;
        vehicleState.heading = footOrbitYaw.current;
        vehicleState.speedKmh = Math.round(speed * 3.6);
      }
      // Smooth third-person follow camera behind protagonist on foot
      const camX = activeCh.x + Math.sin(footOrbitYaw.current) * 6.4;
      const camZ = activeCh.z + Math.cos(footOrbitYaw.current) * 6.4;
      const camY = activeCh.y + 3.0;
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 8));
      camera.lookAt(activeCh.x, activeCh.y + 1.4, activeCh.z);
    }

    // 4. Proximity check for nearest enterable vehicle [F] & interior doorway [E]
    if (!characterRuntime.activeInterior) {
      let bestV: string | null = null;
      let bestVLabel: string | null = null;
      let bestVD = 6.5;
      if (!characterRuntime.inVehicle) {
        for (const fv of characterRuntime.fleet) {
          const d = Math.hypot(fv.x - activeCh.x, fv.z - activeCh.z);
          if (d < bestVD) {
            bestVD = d;
            bestV = fv.id;
            bestVLabel = fv.name;
          }
        }
      }
      let bestI: typeof characterRuntime.nearInteriorId = null;
      let bestILabel: string | null = null;
      let bestID = 9.0;
      for (const ent of INTERIOR_ENTRANCES) {
        const d = Math.hypot(ent.x - activeCh.x, ent.z - activeCh.z);
        if (d < bestID) {
          bestID = d;
          bestI = ent.id;
          bestILabel = ent.title;
        }
      }
      if (bestV !== characterRuntime.nearVehicleId || bestI !== characterRuntime.nearInteriorId) {
        characterRuntime.nearVehicleId = bestV;
        characterRuntime.nearVehicleLabel = bestVLabel;
        characterRuntime.nearInteriorId = bestI;
        characterRuntime.nearInteriorLabel = bestILabel;
        notifyCharacterState();
      }
    }

    // 5. Update articulated limb animations for all 3 protagonists!
    for (const id of CHARACTER_ORDER) {
      const ch = characterRuntime.characters[id];
      const rig = rigRefs.current[id];
      if (!rig.root) continue;

      const isActive = id === characterRuntime.activeId;
      // Hide character when driving an enclosed vehicle (keep visible when standing idle or on foot!)
      const visible = !ch.inVehicle && !characterRuntime.activeInterior;
      rig.root.visible = visible;
      if (!visible) continue;

      rig.root.position.set(ch.x, ch.y, ch.z);
      rig.root.rotation.set(0, ch.heading, 0);

      const freq = ch.movingSpeed > 6 ? 13.5 : 8.5;
      const amp = ch.movingSpeed > 0.2 ? (ch.movingSpeed > 6 ? 0.72 : 0.48) : 0.0;
      const swing = Math.sin(t * freq) * amp;
      const idleBreath = Math.sin(t * 2.2 + (id === 'aarav' ? 1 : id === 'meera' ? 2 : 0)) * 0.025;

      if (rig.legL) rig.legL.rotation.x = swing;
      if (rig.legR) rig.legR.rotation.x = -swing;
      if (rig.armL) rig.armL.rotation.x = -swing * 0.85;
      if (rig.armR) rig.armR.rotation.x = swing * 0.85;
      if (rig.torso) rig.torso.position.y = 1.24 + (amp > 0 ? Math.abs(Math.sin(t * freq)) * 0.05 : idleBreath) + (isActive ? 0 : 0);
    }
  });

  return (
    <group name="protagonists">
      {CHARACTER_ORDER.map((id) => (
        <ArticulatedCharacterMesh
          key={id}
          profile={CHARACTER_PROFILES[id]}
          bind={(key, el) => {
            rigRefs.current[id][key] = el;
          }}
        />
      ))}
    </group>
  );
}
