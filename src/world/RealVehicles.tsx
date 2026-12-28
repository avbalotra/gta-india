import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { characterRuntime } from '../characters/CharacterSystem';
import type { VehicleClass } from '../characters/CharacterSystem';
import { getDrivableHeight } from './RoadGraph';

function DetailedWheel({ pos, radius = 0.36, width = 0.24 }: { pos: [number, number, number]; radius?: number; width?: number }) {
  return (
    <group position={pos}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[radius, radius, width, 16]} />
        <meshStandardMaterial color="#14171c" roughness={0.92} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.62, radius * 0.62, width + 0.02, 12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.86} roughness={0.22} />
      </mesh>
      <mesh position={[pos[0] > 0 ? -0.02 : 0.02, radius * 0.25, -0.08]}>
        <boxGeometry args={[0.1, 0.14, 0.14]} />
        <meshStandardMaterial color="#dc2626" roughness={0.35} />
      </mesh>
    </group>
  );
}

// 1. Executive Luxury Sedan (long wheelbase, chrome grille, sculpted greenhouse, alloys)
export function LuxurySedanModel({ color = '#1e293b' }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.58, 4.72]} />
        <meshPhysicalMaterial color={color} metalness={0.42} roughness={0.18} clearcoat={0.95} clearcoatRoughness={0.07} />
      </mesh>
      {/* Long sculpted hood & trunk deck */}
      <mesh position={[0, 0.82, -1.52]} castShadow>
        <boxGeometry args={[1.76, 0.18, 1.56]} />
        <meshPhysicalMaterial color={color} metalness={0.42} roughness={0.18} clearcoat={0.95} />
      </mesh>
      {/* Cabin greenhouse with curved-feel raked pillars */}
      <mesh position={[0, 1.12, 0.18]} castShadow>
        <boxGeometry args={[1.64, 0.58, 2.38]} />
        <meshPhysicalMaterial color="#0f1e2e" metalness={0.15} roughness={0.05} ior={1.5} clearcoat={1.0} transparent opacity={0.78} />
      </mesh>
      <mesh position={[0, 1.43, 0.18]} castShadow>
        <boxGeometry args={[1.56, 0.08, 2.02]} />
        <meshPhysicalMaterial color={color} metalness={0.42} roughness={0.18} clearcoat={0.95} />
      </mesh>
      {/* Interior seats & dashboard silhouette */}
      <mesh position={[0, 0.88, -0.35]}>
        <boxGeometry args={[1.4, 0.28, 0.36]} />
        <meshStandardMaterial color="#1f1b18" roughness={0.85} />
      </mesh>
      {[-0.4, 0.4].map((sx) => (
        <mesh key={sx} position={[sx, 1.0, 0.12]}>
          <boxGeometry args={[0.46, 0.46, 0.24]} />
          <meshStandardMaterial color="#3b2f26" roughness={0.85} />
        </mesh>
      ))}
      {/* Chrome grille & LED headlights */}
      <mesh position={[0, 0.58, -2.38]}>
        <boxGeometry args={[1.08, 0.26, 0.08]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.18} />
      </mesh>
      {[-0.7, 0.7].map((hx) => (
        <mesh key={`hl-${hx}`} position={[hx, 0.66, -2.38]}>
          <boxGeometry args={[0.38, 0.14, 0.08]} />
          <meshBasicMaterial color="#fffef0" toneMapped={false} />
        </mesh>
      ))}
      {[-0.7, 0.7].map((tx) => (
        <mesh key={`tl-${tx}`} position={[tx, 0.68, 2.38]}>
          <boxGeometry args={[0.46, 0.14, 0.06]} />
          <meshBasicMaterial color="#ff2b2b" toneMapped={false} />
        </mesh>
      ))}
      {/* Wing mirrors */}
      {[-1.04, 1.04].map((mx) => (
        <mesh key={mx} position={[mx, 0.92, -0.58]}>
          <boxGeometry args={[0.2, 0.12, 0.14]} />
          <meshStandardMaterial color={color} metalness={0.4} roughness={0.2} />
        </mesh>
      ))}
      <DetailedWheel pos={[-0.96, 0.36, -1.48]} />
      <DetailedWheel pos={[0.96, 0.36, -1.48]} />
      <DetailedWheel pos={[-0.96, 0.36, 1.48]} />
      <DetailedWheel pos={[0.96, 0.36, 1.48]} />
    </group>
  );
}

// 2. Modern City Hatchback
export function HatchbackModel({ color = '#0284c7' }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.76, 0.6, 3.72]} />
        <meshPhysicalMaterial color={color} metalness={0.34} roughness={0.2} clearcoat={0.92} clearcoatRoughness={0.08} />
      </mesh>
      <mesh position={[0, 1.12, 0.28]} castShadow>
        <boxGeometry args={[1.54, 0.56, 2.15]} />
        <meshPhysicalMaterial color="#102030" roughness={0.06} clearcoat={1.0} transparent opacity={0.76} />
      </mesh>
      <mesh position={[0, 1.42, 0.34]} castShadow>
        <boxGeometry args={[1.48, 0.08, 1.98]} />
        <meshPhysicalMaterial color={color} metalness={0.34} roughness={0.2} clearcoat={0.92} />
      </mesh>
      {/* Sport roof spoiler */}
      <mesh position={[0, 1.44, 1.38]}>
        <boxGeometry args={[1.38, 0.1, 0.28]} />
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </mesh>
      {/* Recessed grille */}
      <mesh position={[0, 0.52, -1.87]}>
        <boxGeometry args={[0.96, 0.24, 0.06]} />
        <meshStandardMaterial color="#181c22" roughness={0.7} />
      </mesh>
      {[-0.62, 0.62].map((hx) => (
        <mesh key={hx} position={[hx, 0.66, -1.88]}>
          <boxGeometry args={[0.32, 0.14, 0.06]} />
          <meshBasicMaterial color="#fffef0" toneMapped={false} />
        </mesh>
      ))}
      {[-0.62, 0.62].map((tx) => (
        <mesh key={tx} position={[tx, 0.72, 1.88]}>
          <boxGeometry args={[0.28, 0.22, 0.06]} />
          <meshBasicMaterial color="#ff2b2b" toneMapped={false} />
        </mesh>
      ))}
      <DetailedWheel pos={[-0.88, 0.33, -1.18]} radius={0.33} width={0.22} />
      <DetailedWheel pos={[0.88, 0.33, -1.18]} radius={0.33} width={0.22} />
      <DetailedWheel pos={[-0.88, 0.33, 1.18]} radius={0.33} width={0.22} />
      <DetailedWheel pos={[0.88, 0.33, 1.18]} radius={0.33} width={0.22} />
    </group>
  );
}

// 3. Sport Motorcycle / Streetfighter
export function SportbikeModel({ color = '#ea580c' }: { color?: string }) {
  return (
    <group>
      {/* Exposed tubular frame & fuel tank */}
      <mesh position={[0, 0.68, -0.05]} castShadow>
        <boxGeometry args={[0.34, 0.34, 1.1]} />
        <meshPhysicalMaterial color={color} metalness={0.38} roughness={0.18} clearcoat={0.95} />
      </mesh>
      <mesh position={[0, 0.48, 0.05]}>
        <boxGeometry args={[0.28, 0.28, 0.92]} />
        <meshStandardMaterial color="#1f2937" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* Sculpted front fairing & windscreen */}
      <mesh position={[0, 0.88, -0.58]} rotation={[-0.3, 0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.34, 0.48]} />
        <meshPhysicalMaterial color={color} clearcoat={0.95} roughness={0.2} />
      </mesh>
      <mesh position={[0, 1.08, -0.58]} rotation={[-0.45, 0, 0]}>
        <boxGeometry args={[0.36, 0.24, 0.06]} />
        <meshPhysicalMaterial color="#111827" roughness={0.05} transparent opacity={0.65} />
      </mesh>
      {/* Twin forks & handlebars */}
      <mesh position={[0, 0.98, -0.45]}>
        <boxGeometry args={[0.76, 0.06, 0.08]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Exhaust pipe */}
      <mesh position={[0.24, 0.42, 0.54]} rotation={[Math.PI / 2 - 0.15, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.075, 0.72, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </mesh>
      {/* Wide sport tires */}
      <mesh position={[0, 0.34, -0.82]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.34, 0.34, 0.15, 16]} />
        <meshStandardMaterial color="#14171c" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.34, 0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.34, 0.34, 0.2, 16]} />
        <meshStandardMaterial color="#14171c" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.88, -0.82]}>
        <boxGeometry args={[0.22, 0.14, 0.06]} />
        <meshBasicMaterial color="#fffef0" toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.82, 0.86]}>
        <boxGeometry args={[0.2, 0.1, 0.05]} />
        <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
      </mesh>
    </group>
  );
}

// 4. Classic Yellow-Green Auto-Rickshaw
export function DetailedAutoModel() {
  return (
    <group>
      <mesh position={[0, 0.58, 0.12]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.64, 2.6]} />
        <meshPhysicalMaterial color="#15803d" roughness={0.34} metalness={0.2} clearcoat={0.7} />
      </mesh>
      <mesh position={[0, 0.76, -1.16]} castShadow>
        <boxGeometry args={[1.08, 0.96, 0.44]} />
        <meshPhysicalMaterial color="#15803d" roughness={0.34} clearcoat={0.7} />
      </mesh>
      <mesh position={[0, 1.58, 0.16]} castShadow>
        <boxGeometry args={[1.38, 0.28, 2.42]} />
        <meshStandardMaterial color="#facc15" roughness={0.62} />
      </mesh>
      {[[-0.6, -0.8], [0.6, -0.8], [-0.6, 1.24], [0.6, 1.24]].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.15, pz]}>
          <boxGeometry args={[0.09, 0.72, 0.1]} />
          <meshStandardMaterial color="#1f2937" roughness={0.55} />
        </mesh>
      ))}
      <mesh position={[0, 1.26, -1.04]} rotation={[-0.2, 0, 0]}>
        <boxGeometry args={[1.02, 0.54, 0.06]} />
        <meshPhysicalMaterial color="#0f172a" roughness={0.08} transparent opacity={0.62} />
      </mesh>
      <mesh position={[0, 0.25, -1.18]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.18, 12]} />
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </mesh>
      <DetailedWheel pos={[-0.68, 0.25, 0.94]} radius={0.25} width={0.18} />
      <DetailedWheel pos={[0.68, 0.25, 0.94]} radius={0.25} width={0.18} />
      <mesh position={[0, 0.7, -1.4]}>
        <boxGeometry args={[0.28, 0.18, 0.06]} />
        <meshBasicMaterial color="#fffef0" toneMapped={false} />
      </mesh>
      {[-0.5, 0.5].map((tx) => (
        <mesh key={tx} position={[tx, 0.6, 1.44]}>
          <boxGeometry args={[0.22, 0.12, 0.06]} />
          <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// 5. Heavy Indian Highway Cargo Truck
export function DetailedTruckModel({ color = '#b91c1c' }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[2.18, 0.36, 7.2]} />
        <meshStandardMaterial color="#1e293b" roughness={0.72} />
      </mesh>
      <mesh position={[0, 1.75, -2.35]} castShadow receiveShadow>
        <boxGeometry args={[2.24, 2.08, 2.18]} />
        <meshPhysicalMaterial color={color} metalness={0.28} roughness={0.32} clearcoat={0.75} />
      </mesh>
      <mesh position={[0, 2.98, -2.55]} castShadow>
        <boxGeometry args={[2.3, 0.54, 1.78]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.48} />
      </mesh>
      <mesh position={[0, 2.05, -3.46]}>
        <boxGeometry args={[1.92, 0.82, 0.06]} />
        <meshPhysicalMaterial color="#0f172a" roughness={0.08} transparent opacity={0.75} />
      </mesh>
      <mesh position={[0, 2.15, 1.25]} castShadow receiveShadow>
        <boxGeometry args={[2.36, 2.8, 4.95]} />
        <meshStandardMaterial color="#0f3d7a" roughness={0.62} />
      </mesh>
      {[-1.1, 1.1].map((wx) =>
        [-2.35, 0.85, 2.35].map((wz) => (
          <DetailedWheel key={`${wx}_${wz}`} pos={[wx, 0.5, wz]} radius={0.5} width={0.34} />
        ))
      )}
      {[-0.78, 0.78].map((hx) => (
        <mesh key={hx} position={[hx, 0.98, -3.48]}>
          <boxGeometry args={[0.38, 0.2, 0.06]} />
          <meshBasicMaterial color="#fffef0" toneMapped={false} />
        </mesh>
      ))}
      {[-0.86, 0.86].map((tx) => (
        <mesh key={tx} position={[tx, 0.85, 3.74]}>
          <boxGeometry args={[0.36, 0.18, 0.06]} />
          <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// 6. Lightweight stand-in parked Thar SUV silhouette (used only when player exits SUV or switches to Aarav/Meera!)
export function ParkedSuvModel({ color = '#f8fafc' }: { color?: string }) {
  return (
    <group>
      <mesh position={[0, 0.9, 0.12]} castShadow receiveShadow>
        <boxGeometry args={[1.96, 0.72, 3.92]} />
        <meshPhysicalMaterial color={color} metalness={0.32} roughness={0.22} clearcoat={0.92} />
      </mesh>
      <mesh position={[0, 1.22, -1.24]} castShadow>
        <boxGeometry args={[1.76, 0.42, 1.56]} />
        <meshPhysicalMaterial color={color} metalness={0.32} roughness={0.22} clearcoat={0.92} />
      </mesh>
      <mesh position={[0, 1.72, -0.52]} rotation={[-0.16, 0, 0]}>
        <boxGeometry args={[1.88, 0.74, 0.12]} />
        <meshPhysicalMaterial color="#102030" roughness={0.08} transparent opacity={0.58} />
      </mesh>
      <mesh position={[0, 2.12, 0.68]}>
        <boxGeometry args={[1.76, 0.08, 2.48]} />
        <meshStandardMaterial color="#181c22" metalness={0.5} roughness={0.45} />
      </mesh>
      <group position={[0, 1.24, 2.28]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.46, 0.46, 0.34, 18]} />
          <meshStandardMaterial color="#181b20" roughness={0.92} />
        </mesh>
      </group>
      <DetailedWheel pos={[-1.08, 0.46, -1.32]} radius={0.46} width={0.36} />
      <DetailedWheel pos={[1.08, 0.46, -1.32]} radius={0.46} width={0.36} />
      <DetailedWheel pos={[-1.08, 0.46, 1.24]} radius={0.46} width={0.36} />
      <DetailedWheel pos={[1.08, 0.46, 1.24]} radius={0.46} width={0.36} />
    </group>
  );
}

export function VehicleModelByKind({ kind, color }: { kind: VehicleClass; color: string }) {
  switch (kind) {
    case 'sedan':
      return <LuxurySedanModel color={color} />;
    case 'hatchback':
      return <HatchbackModel color={color} />;
    case 'bike':
      return <SportbikeModel color={color} />;
    case 'auto':
      return <DetailedAutoModel />;
    case 'truck':
      return <DetailedTruckModel color={color} />;
    case 'suv':
    default:
      return <ParkedSuvModel color={color} />;
  }
}

// Renders all world-parked fleet vehicles (hides whichever one the player is currently driving!)
export function RealVehiclesFleet() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const snapshot = useMemo(() => characterRuntime.fleet.slice(), []);

  useEffect(() => {
    for (let i = 0; i < characterRuntime.fleet.length; i++) {
      const fv = characterRuntime.fleet[i];
      fv.y = getDrivableHeight(fv.x, fv.z).height;
    }
  }, []);

  useFrame(() => {
    for (let i = 0; i < characterRuntime.fleet.length; i++) {
      const fv = characterRuntime.fleet[i];
      const grp = refs.current[i];
      if (!grp) continue;
      const isPlayerDriving = characterRuntime.inVehicle && characterRuntime.activeVehicleId === fv.id;
      grp.visible = !isPlayerDriving;
      if (!isPlayerDriving) {
        grp.position.set(fv.x, fv.y, fv.z);
        grp.rotation.set(0, fv.heading, 0);
      }
    }
  });

  return (
    <group name="real-vehicles-fleet">
      {snapshot.map((fv, i) => (
        <group
          key={fv.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <VehicleModelByKind kind={fv.kind} color={fv.color} />
        </group>
      ))}
    </group>
  );
}
