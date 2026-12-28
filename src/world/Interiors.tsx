import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  INTERIOR_ENTRANCES,
  characterRuntime,
  notifyCharacterState,
  triggerActionToast,
} from '../characters/CharacterSystem';
import type { InteriorId } from '../characters/CharacterSystem';
import { getDrivableHeight } from './RoadGraph';
import { vehicleState } from '../state/worldState';
import { LuxurySedanModel } from './RealVehicles';

interface InteriorsProps {
  onOpenGarage: () => void;
  onSpendCash: (amount: number) => boolean;
}

// 4 Seamless Enterable Furnished Interior Spaces + Exterior Doorway Trigger Rings
// Rooms sit cleanly underground (y = -80) so players enjoy crisp lighting & zero Z-fighting!
export function Interiors({ onOpenGarage, onSpendCash }: InteriorsProps) {
  const { camera } = useThree();
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const displayCarRef = useRef<THREE.Group>(null);
  const savedCamera = useRef<{ x: number; y: number; z: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat) return;

      // Already inside an interior -> Exit door / Interact with station
      if (characterRuntime.activeInterior) {
        const id: InteriorId = characterRuntime.activeInterior;
        if (e.shiftKey || !characterRuntime.nearInteriorAction) {
          // Leave interior back to exact doorway curb
          const ent = INTERIOR_ENTRANCES.find((en) => en.id === id)!;
          characterRuntime.activeInterior = null;
          characterRuntime.nearInteriorAction = false;
          const ch = characterRuntime.characters[characterRuntime.activeId];
          ch.x = ent.x;
          ch.z = ent.z;
          ch.y = getDrivableHeight(ent.x, ent.z).height;
          ch.heading = ent.exitHeading;
          if (savedCamera.current) {
            camera.position.set(savedCamera.current.x, savedCamera.current.y, savedCamera.current.z);
          }
          notifyCharacterState();
        }
        return;
      }

      // Outside near an entrance doorway -> Enter interior seamlessly!
      if (characterRuntime.nearInteriorId) {
        const ent = INTERIOR_ENTRANCES.find((en) => en.id === characterRuntime.nearInteriorId);
        if (!ent) return;
        savedCamera.current = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
        characterRuntime.activeInterior = ent.id;
        characterRuntime.nearInteriorAction = true;
        triggerActionToast(`Entered ${ent.title} · [E] Exit`);
        notifyCharacterState();
      }
    };

    const onAction = (e: KeyboardEvent) => {
      if (e.code !== 'Enter' || e.repeat || !characterRuntime.activeInterior) return;
      const id = characterRuntime.activeInterior;
      if (id === 'hotel') {
        vehicleState.vehicleHealth = 100;
        triggerActionToast('Rested at Grand Deccan Hotel · 100% Health & Progress Saved');
      } else if (id === 'mart') {
        if (onSpendCash(150)) {
          vehicleState.boostFuel = 1;
          triggerActionToast('Energy Drink Purchased · Boost Refilled!');
        } else {
          triggerActionToast('Not enough cash (₹150 needed)');
        }
      } else if (id === 'chai') {
        if (onSpendCash(50)) {
          vehicleState.vehicleHealth = 100;
          vehicleState.boostFuel = 1;
          triggerActionToast('Hot Masala Chai! Health & Stamina Restored');
        } else {
          triggerActionToast('Not enough cash (₹50 needed)');
        }
      } else if (id === 'showroom') {
        onOpenGarage();
        triggerActionToast('Apex Auto Studio · Paint & Boost Unlocked');
      }
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onAction);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onAction);
    };
  }, [camera, onOpenGarage, onSpendCash]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // Rotate glowing doorway trigger rings gently
    for (let i = 0; i < INTERIOR_ENTRANCES.length; i++) {
      const m = ringRefs.current[i];
      if (!m) continue;
      m.rotation.z = t * 1.4 + i;
      const sc = 1 + Math.sin(t * 3.0 + i) * 0.08;
      m.scale.set(sc, sc, 1);
    }

    // Rotate showroom display car
    if (displayCarRef.current) {
      displayCarRef.current.rotation.y = t * 0.45;
    }

    // Lock camera gracefully inside active furnished room!
    if (characterRuntime.activeInterior) {
      const ent = INTERIOR_ENTRANCES.find((en) => en.id === characterRuntime.activeInterior);
      if (ent) {
        const [ox, oy, oz] = ent.roomOrigin;
        camera.position.set(ox + Math.sin(t * 0.16) * 1.4, oy + 3.4, oz + 8.2);
        camera.lookAt(ox, oy + 1.5, oz - 2.2);
      }
    }
  });

  return (
    <group name="enterable-interiors">
      {/* Exterior Glowing Doorway Trigger Rings */}
      {INTERIOR_ENTRANCES.map((ent, i) => {
        const y = getDrivableHeight(ent.x, ent.z).height + 0.18;
        return (
          <group key={ent.id} position={[ent.x, y, ent.z]}>
            <mesh
              ref={(el) => {
                ringRefs.current[i] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[1.65, 2.05, 24]} />
              <meshBasicMaterial color={ent.accentColor} transparent opacity={0.85} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh position={[0, 1.35, 0]}>
              <octahedronGeometry args={[0.38, 0]} />
              <meshBasicMaterial color={ent.accentColor} toneMapped={false} />
            </mesh>
          </group>
        );
      })}

      {/* 1. Grand Deccan Hotel Lobby Room */}
      <group position={[0, -80, 0]}>
        <pointLight position={[0, 6.2, 0]} intensity={45} color="#ffd9a0" distance={26} />
        <ambientLight intensity={0.45} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <planeGeometry args={[20, 18]} />
          <meshStandardMaterial color="#e8dfd2" roughness={0.2} metalness={0.18} />
        </mesh>
        <mesh position={[0, 3.8, -9]}>
          <boxGeometry args={[20, 7.6, 0.5]} />
          <meshStandardMaterial color="#2c241e" roughness={0.78} />
        </mesh>
        <mesh position={[-10, 3.8, 0]}>
          <boxGeometry args={[0.5, 7.6, 18]} />
          <meshStandardMaterial color="#d8cec0" roughness={0.8} />
        </mesh>
        <mesh position={[10, 3.8, 0]}>
          <boxGeometry args={[0.5, 7.6, 18]} />
          <meshStandardMaterial color="#d8cec0" roughness={0.8} />
        </mesh>
        {/* Reception desk + NPC clerk + sofas + warm chandeliers */}
        <mesh position={[0, 0.72, -3.5]}>
          <boxGeometry args={[6.4, 1.44, 1.6]} />
          <meshStandardMaterial color="#5b3a22" roughness={0.42} />
        </mesh>
        <mesh position={[0, 1.85, -4.7]}>
          <boxGeometry args={[0.5, 1.1, 0.35]} />
          <meshStandardMaterial color="#0f766e" roughness={0.7} />
        </mesh>
        <mesh position={[-5.2, 0.55, 2.2]}>
          <boxGeometry args={[3.4, 1.1, 1.4]} />
          <meshStandardMaterial color="#7c2d12" roughness={0.85} />
        </mesh>
        <mesh position={[5.2, 0.55, 2.2]}>
          <boxGeometry args={[3.4, 1.1, 1.4]} />
          <meshStandardMaterial color="#7c2d12" roughness={0.85} />
        </mesh>
        {[-3.2, 3.2].map((cx) => (
          <mesh key={cx} position={[cx, 6.2, -1]}>
            <octahedronGeometry args={[0.75, 1]} />
            <meshBasicMaterial color="#ffe4a3" toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* 2. General Store / Deccan Mart */}
      <group position={[42, -80, 0]}>
        <pointLight position={[0, 5.5, 0]} intensity={36} color="#e0f2fe" distance={22} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[18, 16]} />
          <meshStandardMaterial color="#d8dee4" roughness={0.45} />
        </mesh>
        <mesh position={[0, 3.2, -8]}>
          <boxGeometry args={[18, 6.4, 0.5]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.82} />
        </mesh>
        {/* Stocked shelves */}
        {[-4.2, -1.4, 1.4, 4.2].map((sx, idx) => (
          <group key={sx} position={[sx, 1.35, -3.2]}>
            <mesh>
              <boxGeometry args={[1.1, 2.7, 5.6]} />
              <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>
            <mesh position={[0.58, 0.4, 0]}>
              <boxGeometry args={[0.12, 1.6, 5.0]} />
              <meshStandardMaterial color={idx % 2 === 0 ? '#f59e0b' : '#38bdf8'} roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 3. Roadside Chai Cafe Interior */}
      <group position={[84, -80, 0]}>
        <pointLight position={[0, 4.8, 0]} intensity={42} color="#ffd08a" distance={20} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[16, 14]} />
          <meshStandardMaterial color="#785337" roughness={0.78} />
        </mesh>
        <mesh position={[0, 2.8, -7]}>
          <boxGeometry args={[16, 5.6, 0.5]} />
          <meshStandardMaterial color="#a8552f" roughness={0.88} />
        </mesh>
        {/* Chai counter & steaming kettle */}
        <mesh position={[0, 0.65, -3.4]}>
          <boxGeometry args={[5.4, 1.3, 1.2]} />
          <meshStandardMaterial color="#451a03" roughness={0.68} />
        </mesh>
        <mesh position={[-1.0, 1.5, -3.4]}>
          <cylinderGeometry args={[0.25, 0.3, 0.48, 10]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
        </mesh>
        {/* Warm wood cafe tables */}
        {[-3.4, 3.4].map((tx) => (
          <mesh key={tx} position={[tx, 0.55, 1.5]}>
            <cylinderGeometry args={[0.95, 0.95, 0.14, 12]} />
            <meshStandardMaterial color="#92400e" roughness={0.72} />
          </mesh>
        ))}
        {[-3, 0, 3].map((bx) => (
          <mesh key={bx} position={[bx, 4.4, -1.5]}>
            <sphereGeometry args={[0.26, 8, 8]} />
            <meshBasicMaterial color="#fde047" toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* 4. Apex Auto Showroom / Garage */}
      <group position={[126, -80, 0]}>
        <pointLight position={[0, 6.2, 1]} intensity={55} color="#f8fafc" distance={26} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[22, 18]} />
          <meshStandardMaterial color="#181c24" roughness={0.18} metalness={0.35} />
        </mesh>
        <mesh position={[0, 3.6, -9]}>
          <boxGeometry args={[22, 7.2, 0.5]} />
          <meshStandardMaterial color="#0f172a" roughness={0.55} />
        </mesh>
        {/* Rotating illuminated turntable + luxury display sedan */}
        <mesh position={[0, 0.12, -1]}>
          <cylinderGeometry args={[4.4, 4.6, 0.24, 32]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.22} />
        </mesh>
        <group ref={displayCarRef} position={[0, 0.24, -1]}>
          <LuxurySedanModel color="#e11d48" />
        </group>
      </group>
    </group>
  );
}
