import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveCity } from '../world/ActiveCity';
import { skyState, vehicleState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

const MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Depth-aware & noise-modulated valley mist band (fades smoothly on approach — zero hard clipping!)
const MIST_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uMistColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += noise2(p) * a;
      p = p * 2.05 + vec2(2.3, 5.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Soft radial mask around plane edge
    vec2 c = vUv * 2.0 - 1.0;
    float rad = length(c);
    float edgeFade = smoothstep(1.0, 0.25, rad);
    if (edgeFade <= 0.001) discard;

    vec2 np = vWorldPos.xz * 0.0018 + vec2(uTime * 0.012, -uTime * 0.007);
    float n = fbm(np);
    float wispy = smoothstep(0.28, 0.85, n);

    // Soft approach fade so camera drives/flies through mist with zero hard cut
    float camDist = length(cameraPosition - vWorldPos);
    float nearFade = smoothstep(110.0, 420.0, camDist);

    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float sunGlow = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0) * 0.42;
    vec3 col = mix(uMistColor, uSunColor, sunGlow);

    float alpha = edgeFade * wispy * nearFade * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Subtle golden-hour god-ray sunbeam cone fading cleanly along edges and ends
const SHAFT_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    float edge = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
    float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float a = edge * along * uIntensity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

interface VolumetricAtmosphereProps {
  quality: GraphicsQuality;
}

export function VolumetricAtmosphere({ quality }: VolumetricAtmosphereProps) {
  const { scene } = useThree();
  const shaftGroupRef = useRef<THREE.Group>(null);
  const city = getActiveCity();
  const tmpUp = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpSunDir = useMemo(() => new THREE.Vector3(), []);
  const moonShaftCol = useMemo(() => new THREE.Color('#9ec4f5'), []);

  const mistMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: MIST_VERT,
        fragmentShader: MIST_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.24 },
          uMistColor: { value: new THREE.Color('#dce8f0') },
          uSunColor: { value: new THREE.Color('#ffd39e') },
          uSunDir: { value: new THREE.Vector3(0.4, 0.4, 0.2) },
        },
      }),
    []
  );

  const shaftMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SHAFT_VERT,
        fragmentShader: SHAFT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uColor: { value: new THREE.Color('#ffd59a') },
          uIntensity: { value: 0.08 },
        },
      }),
    []
  );

  const shafts = useMemo(
    () => [
      { offset: [-160, 0, -280] as [number, number, number], rTop: 22, rBot: 118, h: 460 },
      { offset: [90, 0, -340] as [number, number, number], rTop: 28, rBot: 138, h: 500 },
      { offset: [250, 0, -180] as [number, number, number], rTop: 20, rBot: 108, h: 420 },
    ],
    []
  );

  const mistLayers = useMemo(
    () => [
      { y: 26, size: 2800 },
      { y: 74, size: 3200 },
    ],
    []
  );

  useEffect(() => {
    return () => {
      mistMat.dispose();
      shaftMat.dispose();
    };
  }, [mistMat, shaftMat]);

  useFrame((_, delta) => {
    if (quality === 'low') return;
    const dt = Math.min(delta, 0.05);
    const mu = mistMat.uniforms;
    mu.uTime.value += dt;

    tmpSunDir.set(skyState.sunDirX, Math.max(0.08, skyState.sunDirY), skyState.sunDirZ).normalize();
    mu.uSunDir.value.copy(tmpSunDir);

    // Stronger mist at dawn, golden dusk, and night haze around mountain valleys
    const golden = Math.max(0, 1 - Math.abs(skyState.sunElevation - 0.14) / 0.28) * (1 - skyState.nightFactor * 0.45);
    const tierScale = quality === 'high' ? 1.0 : 0.72;
    mu.uOpacity.value = (0.14 + golden * 0.19 + skyState.nightFactor * 0.08) * tierScale;

    if (scene.fog instanceof THREE.FogExp2) {
      mu.uMistColor.value.copy(scene.fog.color);
    }
    mu.uSunColor.value.setRGB(
      1.0,
      0.86 - golden * 0.22 - skyState.nightFactor * 0.1,
      0.66 - golden * 0.3 + skyState.nightFactor * 0.32
    );

    // Align subtle god-ray sunbeams to live directional sun/moon vector
    const sg = shaftGroupRef.current;
    if (sg) {
      sg.position.set(vehicleState.x, 12, vehicleState.z);
      const shaftStrength =
        (0.015 + golden * 0.085 + skyState.nightFactor * 0.028) *
        (quality === 'high' ? 1.0 : 0.65);
      shaftMat.uniforms.uIntensity.value = shaftStrength;
      shaftMat.uniforms.uColor.value.copy(
        skyState.nightFactor > 0.6 ? moonShaftCol : mu.uSunColor.value
      );
      sg.quaternion.setFromUnitVectors(tmpUp, tmpSunDir);
    }
  });

  if (quality === 'low') return null;

  return (
    <group name={`volumetric-atmosphere-${city.id}`}>
      {/* Noise-modulated volumetric valley mist sheets */}
      {mistLayers.map((ml, i) => (
        <mesh
          key={`mist-${i}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, ml.y, 0]}
          material={mistMat}
          renderOrder={3}
        >
          <planeGeometry args={[ml.size, ml.size, 1, 1]} />
        </mesh>
      ))}

      {/* Subtle golden-hour / moonlight volumetric god-ray cones */}
      <group ref={shaftGroupRef}>
        {shafts.map((sh, i) => (
          <mesh
            key={`shaft-${i}`}
            position={[sh.offset[0], sh.h * 0.42, sh.offset[2]]}
            material={shaftMat}
            renderOrder={4}
          >
            <cylinderGeometry args={[sh.rTop, sh.rBot, sh.h, 16, 1, true]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
