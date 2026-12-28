import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveCity } from '../world/ActiveCity';
import { getDrivableHeight } from '../world/RoadNetwork';
import { MISSIONS, cashPickups, missionRuntime } from './MissionSystem';
import { STORY_MISSION, isStoryActive, storyRuntime } from './StoryMission';
import { wantedRuntime } from './WantedSystem';
import { skyState, vehicleState } from '../state/worldState';

// Renders:
// 1. Idle Mission Beacons (vertical light pillars + rotating horizontal rings)
// 2. Active Mission Checkpoint Ring (tall pulsing emerald/gold archway + beacon)
// 3. 16 Floating Cash & Stunt Pickup Rings (auto-hides during respawn cooldown)
// 4. Pursuing Police Interceptor SUVs with alternating red/blue flashing roof sirens
export function MissionMarkers() {
  const idleBeaconRefs = useRef<(THREE.Group | null)[]>([]);
  const idleRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const cpGroupRef = useRef<THREE.Group>(null);
  const cpRingRef = useRef<THREE.Mesh>(null);
  const cpBeamMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pickupRefs = useRef<(THREE.Group | null)[]>([]);
  const policeRefs = useRef<(THREE.Group | null)[]>([]);
  const sirenRedMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const sirenBlueMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const losRingMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const policeHeadMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const policeTailMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const storyBeaconRef = useRef<THREE.Group>(null);
  const storyBeaconRingRef = useRef<THREE.Mesh>(null);
  const storyDiamondRef = useRef<THREE.Mesh>(null);
  const arrowRef = useRef<THREE.Group>(null);
  const arrowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const city = getActiveCity();
  const storyDef = city.story ?? null;
  const storyBeaconY = useMemo(
    () =>
      storyDef
        ? getDrivableHeight(storyDef.startBeacon.x, storyDef.startBeacon.z).height
        : 0,
    [city.id, storyDef]
  );

  const beaconPositions = useMemo(
    () =>
      MISSIONS.map((m) => ({
        ...m,
        y: getDrivableHeight(m.startX, m.startZ).height,
      })),
    []
  );

  const shared = useMemo(() => {
    // Low grounded ring skirts & floating chevron/diamond markers (replaces blinding 36m white light column!)
    const lowSkirtGeo = new THREE.CylinderGeometry(4.6, 4.9, 1.85, 24, 1, true);
    const cpSkirtGeo = new THREE.CylinderGeometry(6.6, 6.8, 5.2, 28, 1, true);
    const groundRingGeo = new THREE.TorusGeometry(4.8, 0.24, 8, 28);
    groundRingGeo.rotateX(Math.PI / 2);
    const cpRingGeo = new THREE.TorusGeometry(6.8, 0.4, 10, 32);
    const diamondGeo = new THREE.OctahedronGeometry(0.75, 0);
    const pickupGeo = new THREE.TorusGeometry(1.15, 0.26, 8, 18);
    const pickupCoreGeo = new THREE.OctahedronGeometry(0.42, 0);
    return { lowSkirtGeo, cpSkirtGeo, groundRingGeo, cpRingGeo, diamondGeo, pickupGeo, pickupCoreGeo };
  }, []);

  useEffect(() => {
    return () => {
      shared.lowSkirtGeo.dispose();
      shared.cpSkirtGeo.dispose();
      shared.groundRingGeo.dispose();
      shared.cpRingGeo.dispose();
      shared.diamondGeo.dispose();
      shared.pickupGeo.dispose();
      shared.pickupCoreGeo.dispose();
    };
  }, [shared]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const activeId = missionRuntime.activeMission?.id ?? null;

    // 1) Idle side mission beacons (hidden while story mission is active!)
    const storyRunning = isStoryActive() || storyRuntime.phase === 'briefing';
    for (let i = 0; i < beaconPositions.length; i++) {
      const grp = idleBeaconRefs.current[i];
      const ring = idleRingRefs.current[i];
      if (!grp) continue;
      const show = activeId === null && !storyRunning && storyRuntime.phase === 'idle';
      grp.visible = show;
      if (show && ring) {
        ring.rotation.y = t * 1.1 + i;
        const pulse = 1 + Math.sin(t * 3.2 + i) * 0.08;
        ring.scale.set(pulse, 1, pulse);
      }
    }

    // 1b) Main Story Mission Start Beacon (only shown when active CityPack defines a story)
    if (storyBeaconRef.current) {
      const showStory = Boolean(storyDef) && storyRuntime.phase === 'idle';
      storyBeaconRef.current.visible = showStory;
      if (showStory && storyBeaconRingRef.current) {
        storyBeaconRingRef.current.rotation.y = t * 1.4;
        const sc = 1 + Math.sin(t * 3.8) * 0.08;
        storyBeaconRingRef.current.scale.set(sc, 1, sc);
      }
      if (showStory && storyDiamondRef.current) {
        storyDiamondRef.current.rotation.y = t * 1.8;
        storyDiamondRef.current.position.y = 2.85 + Math.sin(t * 3.2) * 0.35;
      }
    }

    // 2) Active checkpoint beacon (Story Mission takes priority over side missions)
    const cpGrp = cpGroupRef.current;
    if (cpGrp) {
      const storyWp =
        isStoryActive() && storyRuntime.phase !== 'chase'
          ? STORY_MISSION.waypoints[storyRuntime.wpIndex]
          : null;
      const active = missionRuntime.activeMission;
      const cp = storyWp ?? (active ? active.checkpoints[missionRuntime.checkpointIndex] : null);
      const beamColor = storyWp ? storyWp.color : active?.color ?? '#34d399';
      if (cp) {
        cpGrp.visible = true;
        const cy = getDrivableHeight(cp.x, cp.z).height;
        cpGrp.position.set(cp.x, cy, cp.z);
        if (cpRingRef.current) {
          cpRingRef.current.rotation.y = t * 1.8;
          cpRingRef.current.position.y = 4.2 + Math.sin(t * 3.0) * 0.6;
          const sc = 0.92 + Math.sin(t * 5.0) * 0.08;
          cpRingRef.current.scale.setScalar(sc);
        }
        if (cpBeamMatRef.current) {
          cpBeamMatRef.current.color.set(beamColor);
          cpBeamMatRef.current.opacity = 0.14 + Math.sin(t * 4.0) * 0.04;
        }
      } else {
        cpGrp.visible = false;
      }
    }

    // 2b) Floating 3D directional waypoint chevron hovering above the player SUV
    if (arrowRef.current) {
      const target = storyRuntime.arrowTarget;
      if (isStoryActive() && target) {
        arrowRef.current.visible = true;
        arrowRef.current.position.set(
          vehicleState.x,
          vehicleState.y + 3.55 + Math.sin(t * 4.0) * 0.16,
          vehicleState.z
        );
        arrowRef.current.rotation.y = Math.atan2(
          target.x - vehicleState.x,
          target.z - vehicleState.z
        );
        if (arrowMatRef.current) arrowMatRef.current.color.set(target.color);
      } else {
        arrowRef.current.visible = false;
      }
    }

    // 3) Free-roam floating cash token rings
    for (let i = 0; i < cashPickups.length; i++) {
      const grp = pickupRefs.current[i];
      if (!grp) continue;
      const pk = cashPickups[i];
      const available = pk.respawnTimer <= 0;
      grp.visible = available;
      if (available) {
        grp.position.set(pk.x, pk.y + Math.sin(t * 2.8 + i) * 0.42, pk.z);
        grp.rotation.y = t * 2.1 + i * 0.6;
      }
    }

    // 4) Police Interceptors + flashing red/blue siren bars
    const dusk = Math.max(0, Math.min(1, (0.20 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
    const flash = Math.sin(t * 16.0) > 0;
    if (policeHeadMatRef.current) {
      const hv = 0.5 + dusk * 0.5;
      policeHeadMatRef.current.color.setRGB(hv, hv * 0.96, hv * 0.85);
    }
    if (policeTailMatRef.current) {
      policeTailMatRef.current.color.setRGB(0.65 + dusk * 0.35, 0.08, 0.08);
    }

    for (let i = 0; i < wantedRuntime.policeUnits.length; i++) {
      const u = wantedRuntime.policeUnits[i];
      const grp = policeRefs.current[i];
      if (!grp) continue;
      grp.visible = u.active;
      if (u.active) {
        grp.position.set(u.x, u.y, u.z);
        grp.rotation.set(u.pitch, u.heading, 0, 'YXZ');
        const red = sirenRedMats.current[i];
        const blue = sirenBlueMats.current[i];
        if (red) red.color.set(flash ? '#ff2a2a' : '#450a0a');
        if (blue) blue.color.set(!flash ? '#3b82f6' : '#0c1f4a');
        const losMat = losRingMats.current[i];
        if (losMat) {
          losMat.color.set(u.inSight ? '#ef4444' : '#38bdf8');
          losMat.opacity = u.inSight ? 0.55 : 0.28;
        }
      }
    }
  });

  return (
    <group name="gameplay-markers">
      {/* 1. Idle Mission Start Beacons */}
      {beaconPositions.map((m, i) => (
        <group
          key={m.id}
          ref={(el) => {
            idleBeaconRefs.current[i] = el;
          }}
          position={[m.startX, m.y, m.startZ]}
        >
          <mesh geometry={shared.lowSkirtGeo} position={[0, 0.95, 0]}>
            <meshBasicMaterial
              color={m.color}
              transparent
              opacity={0.14}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => {
              idleRingRefs.current[i] = el;
            }}
            geometry={shared.groundRingGeo}
            position={[0, 0.35, 0]}
          >
            <meshBasicMaterial color={m.color} transparent opacity={0.85} />
          </mesh>
        </group>
      ))}

      {/* 1b. Main Story Mission Start Beacon — grounded golden ring + floating diamond (no blinding white column!) */}
      {storyDef && (
      <group
        ref={storyBeaconRef}
        position={[storyDef.startBeacon.x, storyBeaconY, storyDef.startBeacon.z]}
      >
        <mesh geometry={shared.lowSkirtGeo} position={[0, 0.95, 0]}>
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={0.16}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh ref={storyBeaconRingRef} geometry={shared.groundRingGeo} position={[0, 0.35, 0]}>
          <meshBasicMaterial color="#f59e0b" />
        </mesh>
        <mesh ref={storyDiamondRef} geometry={shared.diamondGeo} position={[0, 2.85, 0]}>
          <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.6} roughness={0.25} metalness={0.5} />
        </mesh>
      </group>
      )}

      {/* 2b. Floating 3D directional waypoint chevron hovering above the SUV */}
      <group ref={arrowRef} visible={false}>
        <mesh position={[0, 0, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.48, 1.35, 6]} />
          <meshBasicMaterial ref={arrowMatRef} color="#f59e0b" />
        </mesh>
        <mesh position={[0, 0, -0.45]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.9, 6]} />
          <meshBasicMaterial color="#fef9c3" />
        </mesh>
      </group>

      {/* 2. Active Mission Checkpoint Arch Ring */}
      <group ref={cpGroupRef} visible={false}>
        <mesh geometry={shared.cpSkirtGeo} position={[0, 2.6, 0]}>
          <meshBasicMaterial
            ref={cpBeamMatRef}
            color="#34d399"
            transparent
            opacity={0.14}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh ref={cpRingRef} geometry={shared.cpRingGeo} position={[0, 4.5, 0]}>
          <meshBasicMaterial color="#fde047" />
        </mesh>
      </group>

      {/* 3. Free-Roam Floating ₹ Token Rings */}
      {cashPickups.map((pk, i) => (
        <group
          key={pk.id}
          ref={(el) => {
            pickupRefs.current[i] = el;
          }}
          position={[pk.x, pk.y, pk.z]}
        >
          <mesh geometry={shared.pickupGeo}>
            <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.2} emissive="#ca8a04" emissiveIntensity={0.45} />
          </mesh>
          <mesh geometry={shared.pickupCoreGeo}>
            <meshBasicMaterial color="#fef9c3" />
          </mesh>
        </group>
      ))}

      {/* 4. Police Interceptor Chasers (up to 2 active units) */}
      {wantedRuntime.policeUnits.map((u, i) => (
        <group
          key={u.id}
          ref={(el) => {
            policeRefs.current[i] = el;
          }}
          visible={false}
        >
          {/* Crisp white & navy Indian Police Interceptor body */}
          <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.95, 0.78, 4.4]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.4} />
          </mesh>
          {/* Navy lower stripe & hood trim */}
          <mesh position={[0, 0.56, 0]}>
            <boxGeometry args={[1.99, 0.28, 4.44]} />
            <meshStandardMaterial color="#0f2952" roughness={0.35} metalness={0.3} />
          </mesh>
          {/* Cabin greenhouse */}
          <mesh position={[0, 1.28, 0.2]} castShadow>
            <boxGeometry args={[1.68, 0.58, 2.3]} />
            <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.85} />
          </mesh>
          {/* White roof cap */}
          <mesh position={[0, 1.6, 0.2]}>
            <boxGeometry args={[1.62, 0.08, 2.15]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
          {/* Flashing Red & Blue Siren Lightbar (un-tonemapped for selective bloom at dusk/night) */}
          <mesh position={[-0.4, 1.78, 0.05]}>
            <boxGeometry args={[0.68, 0.22, 0.34]} />
            <meshBasicMaterial
              ref={(el) => {
                sirenRedMats.current[i] = el;
              }}
              color="#ff2a2a"
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.4, 1.78, 0.05]}>
            <boxGeometry args={[0.68, 0.22, 0.34]} />
            <meshBasicMaterial
              ref={(el) => {
                sirenBlueMats.current[i] = el;
              }}
              color="#3b82f6"
              toneMapped={false}
            />
          </mesh>
          {/* 4 Wheels */}
          {[
            [-0.95, -1.35],
            [0.95, -1.35],
            [-0.95, 1.35],
            [0.95, 1.35],
          ].map(([wx, wz], wi) => (
            <mesh key={wi} position={[wx, 0.36, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.36, 0.36, 0.26, 12]} />
              <meshStandardMaterial color="#111827" roughness={0.9} />
            </mesh>
          ))}
          {/* Headlights & Taillights */}
          {[-0.65, 0.65].map((hx) => (
            <mesh key={hx} position={[hx, 0.72, -2.22]}>
              <boxGeometry args={[0.38, 0.14, 0.06]} />
              <meshBasicMaterial ref={hx < 0 ? policeHeadMatRef : undefined} color="#fffef0" />
            </mesh>
          ))}
          {[-0.66, 0.66].map((tx) => (
            <mesh key={tx} position={[tx, 0.74, 2.22]}>
              <boxGeometry args={[0.4, 0.14, 0.06]} />
              <meshBasicMaterial ref={tx < 0 ? policeTailMatRef : undefined} color="#ff2a2a" />
            </mesh>
          ))}
          {/* Ground LOS alert ring under each patrol car (red = spotted, blue = searching) */}
          <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.5, 3.05, 24]} />
            <meshBasicMaterial
              ref={(el) => {
                losRingMats.current[i] = el;
              }}
              color="#ef4444"
              transparent
              opacity={0.45}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
