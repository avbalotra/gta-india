import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  initTrafficSystem,
  stepTrafficSystem,
  trafficVehicles,
} from './TrafficSystem';
import type { TrafficVehicle } from './TrafficSystem';
import { perfState, skyState, vehicleState } from '../state/worldState';

// Procedural vibrant Indian highway truck side graphic (stylized folk bands & "HORN OK" vibe!)
function createTruckBoxTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f3d7a';
  ctx.fillRect(0, 0, 256, 128);
  // Decorative saffron, emerald, & marigold stripes
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 12, 256, 16);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 32, 256, 12);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(0, 88, 256, 14);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 106, 256, 12);

  // Subtle geometric diamond motifs
  ctx.fillStyle = '#fef3c7';
  for (let x = 20; x < 250; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 54);
    ctx.lineTo(x + 12, 66);
    ctx.lineTo(x, 78);
    ctx.lineTo(x - 12, 66);
    ctx.closePath();
    ctx.fill();
  }

  // Stylized bold text hint
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ALL INDIA PERMIT', 128, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Stylized Iconic Auto-Rickshaw (Yellow canopy, green steel lower body, 3 wheels!)
function AutoRickshawMesh({
  headMat,
  tailMat,
}: {
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
}) {
  return (
    <group>
      {/* Green lower steel body tub */}
      <mesh position={[0, 0.56, 0.1]} castShadow receiveShadow>
        <boxGeometry args={[1.38, 0.62, 2.55]} />
        <meshStandardMaterial color="#15803d" roughness={0.5} metalness={0.18} />
      </mesh>
      {/* Iconic rounded front cowling */}
      <mesh position={[0, 0.72, -1.16]} castShadow>
        <boxGeometry args={[1.05, 0.92, 0.42]} />
        <meshStandardMaterial color="#15803d" roughness={0.5} metalness={0.15} />
      </mesh>
      {/* Iconic yellow canvas canopy roof */}
      <mesh position={[0, 1.56, 0.18]} castShadow>
        <boxGeometry args={[1.36, 0.28, 2.38]} />
        <meshStandardMaterial color="#facc15" roughness={0.68} />
      </mesh>
      {/* Side canopy pillars */}
      {[
        [-0.6, -0.78],
        [0.6, -0.78],
        [-0.6, 1.24],
        [0.6, 1.24],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.15, pz]}>
          <boxGeometry args={[0.1, 0.68, 0.12]} />
          <meshStandardMaterial color="#1f2937" roughness={0.6} />
        </mesh>
      ))}
      {/* Tinted windshield */}
      <mesh position={[0, 1.24, -1.04]} rotation={[-0.22, 0, 0]}>
        <boxGeometry args={[1.0, 0.52, 0.06]} />
        <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.8} transparent opacity={0.78} />
      </mesh>
      {/* Rear seat silhouette */}
      <mesh position={[0, 0.95, 0.85]}>
        <boxGeometry args={[1.18, 0.35, 0.55]} />
        <meshStandardMaterial color="#1c1917" roughness={0.9} />
      </mesh>
      {/* 3 Wheels (single front + twin rear) */}
      <mesh position={[0, 0.24, -1.16]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.24, 0.24, 0.16, 10]} />
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </mesh>
      {[-0.66, 0.66].map((wx) => (
        <mesh key={wx} position={[wx, 0.24, 0.92]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.24, 0.24, 0.18, 10]} />
          <meshStandardMaterial color="#111827" roughness={0.9} />
        </mesh>
      ))}
      {/* Single bright front headlight */}
      <mesh position={[0, 0.68, -1.39]} material={headMat}>
        <boxGeometry args={[0.26, 0.16, 0.06]} />
      </mesh>
      {/* Rear crimson taillights */}
      {[-0.5, 0.5].map((tx) => (
        <mesh key={tx} position={[tx, 0.58, 1.39]} material={tailMat}>
          <boxGeometry args={[0.22, 0.12, 0.06]} />
        </mesh>
      ))}
    </group>
  );
}

// Colorful stylized Indian Highway Cargo Truck
function IndianTruckMesh({
  cabColor,
  bodyColor,
  boxTex,
  headMat,
  tailMat,
}: {
  cabColor: string;
  bodyColor: string;
  boxTex: THREE.CanvasTexture;
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
}) {
  return (
    <group>
      {/* Chassis frame */}
      <mesh position={[0, 0.55, 0.0]} castShadow>
        <boxGeometry args={[2.1, 0.34, 7.2]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} />
      </mesh>
      {/* Bright painted cab */}
      <mesh position={[0, 1.72, -2.35]} castShadow receiveShadow>
        <boxGeometry args={[2.22, 2.05, 2.15]} />
        <meshStandardMaterial color={cabColor} roughness={0.38} metalness={0.35} />
      </mesh>
      {/* Decorative Indian crown forehead visor above windshield */}
      <mesh position={[0, 2.95, -2.55]} castShadow>
        <boxGeometry args={[2.28, 0.52, 1.72]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.5} />
      </mesh>
      {/* Cab windshield */}
      <mesh position={[0, 2.02, -3.44]}>
        <boxGeometry args={[1.88, 0.78, 0.06]} />
        <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.85} />
      </mesh>
      {/* Decorated cargo body */}
      <mesh position={[0, 2.12, 1.25]} castShadow receiveShadow>
        <boxGeometry args={[2.32, 2.75, 4.9]} />
        <meshStandardMaterial map={boxTex} color={bodyColor} roughness={0.62} />
      </mesh>
      {/* Tarp arch roof */}
      <mesh position={[0, 3.6, 1.25]} castShadow>
        <boxGeometry args={[2.2, 0.24, 4.78]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.82} />
      </mesh>
      {/* 6 sturdy truck wheels */}
      {[
        [-1.08, -2.35],
        [1.08, -2.35],
        [-1.08, 0.85],
        [1.08, 0.85],
        [-1.08, 2.35],
        [1.08, 2.35],
      ].map(([wx, wz], idx) => (
        <mesh key={idx} position={[wx, 0.5, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.5, 0.5, 0.34, 12]} />
          <meshStandardMaterial color="#111827" roughness={0.92} />
        </mesh>
      ))}
      {/* Twin front headlights */}
      {[-0.78, 0.78].map((hx) => (
        <mesh key={hx} position={[hx, 0.98, -3.46]} material={headMat}>
          <boxGeometry args={[0.38, 0.2, 0.06]} />
        </mesh>
      ))}
      {/* Rear brake/taillights */}
      {[-0.86, 0.86].map((tx) => (
        <mesh key={tx} position={[tx, 0.85, 3.72]} material={tailMat}>
          <boxGeometry args={[0.36, 0.18, 0.06]} />
        </mesh>
      ))}
    </group>
  );
}

// Nimble Commuter Motorcycle with stylized rider silhouette
function MotorcycleMesh({
  color,
  headMat,
  tailMat,
}: {
  color: string;
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
}) {
  return (
    <group>
      {/* Twin wheels */}
      <mesh position={[0, 0.32, -0.78]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.12, 10]} />
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.32, 0.72]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.14, 10]} />
        <meshStandardMaterial color="#111827" roughness={0.9} />
      </mesh>
      {/* Slim chassis & fuel tank */}
      <mesh position={[0, 0.62, -0.05]} castShadow>
        <boxGeometry args={[0.32, 0.34, 1.32]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.5} />
      </mesh>
      {/* Handlebars */}
      <mesh position={[0, 0.94, -0.56]}>
        <boxGeometry args={[0.74, 0.06, 0.08]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Stylized rider torso + helmet */}
      <mesh position={[0, 1.18, 0.08]} rotation={[-0.22, 0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.62, 0.28]} />
        <meshStandardMaterial color="#334155" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.62, -0.02]} castShadow>
        <sphereGeometry args={[0.18, 8, 8]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.3} />
      </mesh>
      {/* Headlight & Taillight */}
      <mesh position={[0, 0.86, -0.76]} material={headMat}>
        <boxGeometry args={[0.18, 0.14, 0.06]} />
      </mesh>
      <mesh position={[0, 0.74, 0.72]} material={tailMat}>
        <boxGeometry args={[0.16, 0.1, 0.05]} />
      </mesh>
    </group>
  );
}

export function TrafficVehicles() {
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const bodyMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const roofMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  // Shared lights materials & procedural truck cargo texture (zero duplicate GPU allocations!)
  const shared = useMemo(() => {
    initTrafficSystem(vehicleState.x, vehicleState.z);
    const boxTex = createTruckBoxTexture();
    const headMat = new THREE.MeshBasicMaterial({ color: '#fff8d1' });
    const tailMat = new THREE.MeshBasicMaterial({ color: '#aa1e1e' });
    const brakeTailMat = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });
    const snapshot: TrafficVehicle[] = trafficVehicles.slice();
    return { boxTex, headMat, tailMat, brakeTailMat, snapshot };
  }, []);

  useEffect(() => {
    return () => {
      shared.boxTex.dispose();
      shared.headMat.dispose();
      shared.tailMat.dispose();
      shared.brakeTailMat.dispose();
    };
  }, [shared]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!perfState.pauseWorld) {
      stepTrafficSystem(dt, vehicleState.x, vehicleState.z, vehicleState.heading);
    }

    // Sync traffic headlights/taillights brightness automatically at dusk/night!
    const dusk = Math.max(0, Math.min(1, (0.20 - skyState.sunElevation) / 0.25 + skyState.nightFactor * 0.55));
    const headVal = 0.45 + dusk * 0.55;
    shared.headMat.color.setRGB(headVal, headVal * 0.96, headVal * 0.78);
    shared.tailMat.color.setRGB(0.45 + dusk * 0.35, 0.08, 0.08);
    shared.brakeTailMat.color.setRGB(1.0, 0.16, 0.14);

    // Update all pooled vehicle transforms & visibility directly (zero React re-renders!)
    for (let i = 0; i < trafficVehicles.length; i++) {
      const grp = groupRefs.current[i];
      if (!grp) continue;
      const v = trafficVehicles[i];
      grp.visible = v.active;
      if (!v.active) continue;
      grp.position.set(v.x, v.y, v.z);
      grp.rotation.set(v.pitch, v.heading, 0, 'YXZ');

      // Toggle live brake-light intensity on cars & sync recycled pool paint color
      const bMat = bodyMatRefs.current[i];
      if (bMat && v.kind === 'car') {
        bMat.color.set(v.color);
      }
      const rMat = roofMatRefs.current[i];
      if (rMat && v.kind === 'car') {
        rMat.color.set(v.secondaryColor);
      }
      const tailMesh = grp.getObjectByName('tail-lights') as THREE.Group | undefined;
      if (tailMesh) {
        const mat = v.braking ? shared.brakeTailMat : shared.tailMat;
        for (const child of tailMesh.children) {
          if (child instanceof THREE.Mesh) child.material = mat;
        }
      }
    }
  });

  return (
    <group name="pune-ai-traffic-pool">
      {shared.snapshot.map((v, i) => (
        <group
          key={v.id}
          ref={(el) => {
            groupRefs.current[i] = el;
          }}
          visible={v.active}
          position={[v.x, v.y, v.z]}
          rotation={[v.pitch, v.heading, 0, 'YXZ']}
        >
          {v.kind === 'auto' && (
            <AutoRickshawMesh headMat={shared.headMat} tailMat={shared.tailMat} />
          )}
          {v.kind === 'truck' && (
            <IndianTruckMesh
              cabColor={v.color}
              bodyColor={v.secondaryColor}
              boxTex={shared.boxTex}
              headMat={shared.headMat}
              tailMat={shared.tailMat}
            />
          )}
          {v.kind === 'car' && (
            <group>
              <mesh position={[0, 0.58, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.82, 0.68, 4.1]} />
                <meshStandardMaterial
                  ref={(el) => {
                    bodyMatRefs.current[i] = el;
                  }}
                  color={v.color}
                  roughness={0.28}
                  metalness={0.55}
                />
              </mesh>
              <mesh position={[0, 1.12, 0.18]} castShadow>
                <boxGeometry args={[1.56, 0.52, 2.15]} />
                <meshStandardMaterial color="#0f172a" roughness={0.14} metalness={0.85} />
              </mesh>
              <mesh position={[0, 1.4, 0.2]}>
                <boxGeometry args={[1.5, 0.08, 1.98]} />
                <meshStandardMaterial
                  ref={(el) => {
                    roofMatRefs.current[i] = el;
                  }}
                  color={v.secondaryColor}
                  roughness={0.28}
                  metalness={0.55}
                />
              </mesh>
              {[
                [-0.88, -1.25],
                [0.88, -1.25],
                [-0.88, 1.25],
                [0.88, 1.25],
              ].map(([wx, wz], idx) => (
                <mesh key={idx} position={[wx, 0.34, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
                  <cylinderGeometry args={[0.34, 0.34, 0.24, 12]} />
                  <meshStandardMaterial color="#111827" roughness={0.9} />
                </mesh>
              ))}
              {[-0.6, 0.6].map((hx) => (
                <mesh key={hx} position={[hx, 0.64, -2.07]} material={shared.headMat}>
                  <boxGeometry args={[0.36, 0.14, 0.06]} />
                </mesh>
              ))}
              <group name="tail-lights">
                {[-0.62, 0.62].map((tx) => (
                  <mesh key={tx} position={[tx, 0.68, 2.07]} material={shared.tailMat}>
                    <boxGeometry args={[0.38, 0.13, 0.06]} />
                  </mesh>
                ))}
              </group>
            </group>
          )}
          {v.kind === 'bike' && (
            <MotorcycleMesh color={v.color} headMat={shared.headMat} tailMat={shared.tailMat} />
          )}
        </group>
      ))}
    </group>
  );
}
