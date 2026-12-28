import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CityPack } from '../cities/CityPack';
type CityWaterDef = NonNullable<CityPack['terrain']['sea']>;
import { createWaterNormalMap } from './PbrTextures';
import { perfState, skyState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

const WATER_VERT = /* glsl */ `
  uniform mat4 uTextureMatrix;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectCoord;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflectCoord = uTextureMatrix * wp;
    vec4 mvPos = viewMatrix * wp;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

// Shoreline water shader combining:
// - Depth-based Beer-Lambert absorption tinting
// - Animated dual-layer tangent normal ripples
// - UV-distorted refraction over procedural submerged pebbles/stones
// - Fresnel grazing reflections blending throttled planar reflection RT + sky/sun sparkle
// - Soft animated shore foam edge + FogExp2 horizon matching
const WATER_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D uNormalMap;
  uniform sampler2D uReflectMap;
  uniform float uHasReflection;
  uniform float uTime;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightFactor;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectCoord;
  varying float vFogDepth;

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

  // Procedural submerged riverstones / pebbles viewed through refracted UVs
  vec3 submergedBed(vec2 p, float depthNorm) {
    vec2 cell = floor(p);
    vec2 gv = fract(p) - 0.5;
    float r = hash21(cell);
    vec2 offset = vec2(hash21(cell + 3.7) - 0.5, hash21(cell + 9.2) - 0.5) * 0.42;
    float d = length(gv - offset);
    float pebble = smoothstep(0.32 + r * 0.14, 0.12, d);
    vec3 sandBase = vec3(0.42, 0.39, 0.31);
    vec3 stoneTint = mix(vec3(0.28, 0.27, 0.25), vec3(0.55, 0.51, 0.44), r);
    // Faint moving sunlit caustics dancing on shallow stones!
    float caust = noise2(p * 0.9 + vec2(uTime * 0.22, -uTime * 0.18));
    float caustGlow = smoothstep(0.55, 0.85, caust) * (1.0 - depthNorm) * 0.28;
    return mix(sandBase, stoneTint, pebble * 0.72) + vec3(0.65, 0.78, 0.75) * caustGlow;
  }

  void main() {
    // Dual-layer animated scrolling ripple normals
    vec2 uv1 = vWorldPos.xz * 0.038 + vec2(uTime * 0.025, uTime * 0.018);
    vec2 uv2 = vWorldPos.xz * 0.062 - vec2(uTime * 0.032, -uTime * 0.022);
    vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
    vec3 ripple = normalize(vec3((n1.x + n2.x) * 0.48, 1.0, (n1.y + n2.y) * 0.48));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(ripple, viewDir), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.0);

    // Distance from plane edge drives shallow-to-deep shoreline depth profile
    vec2 edgeD = min(vUv, 1.0 - vUv);
    float shoreDist = min(edgeD.x, edgeD.y);
    float shoreNoise = noise2(vWorldPos.xz * 0.055) * 0.06;
    float depthNorm = clamp((shoreDist + shoreNoise) / 0.22, 0.0, 1.0);

    // Refracted submerged bed visible through clear shallow shoreline
    vec2 refractUv = vWorldPos.xz * 0.45 + ripple.xz * (0.45 + depthNorm * 0.9);
    vec3 bed = submergedBed(refractUv, depthNorm);
    vec3 absorb = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depthNorm));
    vec3 waterBody = mix(bed * mix(vec3(1.0), uShallowColor * 1.6, 0.42), absorb, 0.22 + depthNorm * 0.72);

    // Sky-gradient fallback reflection
    vec3 reflDir = reflect(-viewDir, ripple);
    vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(reflDir.y * 0.85, 0.0, 1.0));

    // Planar reflection sample perturbed gently by animated wave normals
    vec3 reflection = skyRefl;
    if (uHasReflection > 0.5 && vReflectCoord.w > 0.001) {
      vec2 rUv = vReflectCoord.xy / vReflectCoord.w + ripple.xz * 0.032;
      rUv = clamp(rUv, 0.002, 0.998);
      vec3 planar = texture2D(uReflectMap, rUv).rgb;
      reflection = mix(skyRefl, planar, 0.78);
    }

    // Crisp sun specular sparkle glints across wave crests
    vec3 sunD = normalize(uSunDir);
    vec3 halfVec = normalize(sunD + viewDir);
    float spec = pow(max(dot(ripple, halfVec), 0.0), 180.0) * (1.25 - uNightFactor * 0.8);
    float broadSpec = pow(max(dot(ripple, halfVec), 0.0), 18.0) * 0.2 * (1.0 - uNightFactor * 0.7);
    reflection += uSunColor * (spec + broadSpec);

    vec3 col = mix(waterBody, reflection, clamp(fresnel * 0.88 + 0.06, 0.0, 0.92));

    // Soft animated shoreline white foam band
    float foamWave = sin(shoreDist * 95.0 - uTime * 2.6 + noise2(vWorldPos.xz * 0.2) * 5.0) * 0.5 + 0.5;
    float foam = smoothstep(0.085, 0.005, shoreDist + shoreNoise * 0.45) * (0.42 + foamWave * 0.4);
    col = mix(col, mix(vec3(0.92, 0.96, 0.98), uSunColor, 0.14), foam * (1.0 - uNightFactor * 0.55));

    // Soft outer shoreline alpha blend into terrain bank
    float alpha = smoothstep(0.0, 0.022, shoreDist);

    // Match scene FogExp2 cleanly so distant sea dissolves into atmospheric horizon
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
  }
`;

interface ReflectiveWaterProps {
  water: CityWaterDef;
  quality: GraphicsQuality;
}

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1
);

let globalRenderingReflection = false;

export function ReflectiveWater({ water, quality }: ReflectiveWaterProps) {
  const { gl, scene, camera, size } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const frameCountRef = useRef(0);
  const reflectCam = useMemo(() => new THREE.PerspectiveCamera(), []);
  const tmpVec = useMemo(
    () => ({
      dir: new THREE.Vector3(),
      target: new THREE.Vector3(),
      dayZenith: new THREE.Color('#388cd4'),
      goldZenith: new THREE.Color('#2c3e75'),
      nightZenith: new THREE.Color('#081226'),
    }),
    []
  );
  const textureMatrix = useMemo(() => new THREE.Matrix4(), []);

  const normalMap = useMemo(() => createWaterNormalMap(), []);

  // Half-res planar reflection target (disposed cleanly on resize, quality change, or unmount!)
  const reflectRT = useMemo(() => {
    if (quality === 'low') return null;
    const scale = quality === 'high' ? 0.5 : 0.35;
    const w = Math.max(128, Math.floor(size.width * scale));
    const h = Math.max(128, Math.floor(size.height * scale));
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
  }, [quality, size.width, size.height]);

  const mat = useMemo(() => {
    const deep = new THREE.Color(water.color);
    const shallow = deep.clone().lerp(new THREE.Color('#38a3a5'), 0.52);
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uNormalMap: { value: normalMap },
        uReflectMap: { value: reflectRT?.texture ?? null },
        uTextureMatrix: { value: textureMatrix },
        uHasReflection: { value: reflectRT ? 1.0 : 0.0 },
        uTime: { value: 0 },
        uShallowColor: { value: shallow },
        uDeepColor: { value: deep.multiplyScalar(0.68) },
        uSkyHorizon: { value: new THREE.Color('#dce8f0') },
        uSkyZenith: { value: new THREE.Color('#3b93e0') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
        uSunColor: { value: new THREE.Color('#fff5db') },
        uFogColor: { value: new THREE.Color('#dce8f0') },
        uFogDensity: { value: 0.0018 },
        uNightFactor: { value: 0 },
      },
    });
  }, [water.color, normalMap, reflectRT, textureMatrix]);

  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  useEffect(() => {
    return () => {
      reflectRT?.dispose();
    };
  }, [reflectRT]);

  useEffect(() => {
    return () => {
      normalMap.dispose();
    };
  }, [normalMap]);

  const waterY = 0.28;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const u = mat.uniforms;
    u.uTime.value += dt;
    u.uSunDir.value.set(skyState.sunDirX, Math.max(0.06, skyState.sunDirY), skyState.sunDirZ).normalize();
    u.uNightFactor.value = skyState.nightFactor;

    const gold = Math.max(0, 1 - Math.abs(skyState.sunElevation - 0.14) / 0.27) * (1 - skyState.nightFactor * 0.5);
    u.uSunColor.value.setRGB(1.0, 0.94 - gold * 0.28, 0.84 - gold * 0.44);
    if (scene.fog instanceof THREE.FogExp2) {
      u.uFogColor.value.copy(scene.fog.color);
      u.uFogDensity.value = scene.fog.density;
      u.uSkyHorizon.value.copy(scene.fog.color);
    }
    u.uSkyZenith.value
      .copy(tmpVec.dayZenith)
      .lerp(tmpVec.goldZenith, gold * 0.85)
      .lerp(tmpVec.nightZenith, skyState.nightFactor);

    const mesh = meshRef.current;
    const canReflect =
      Boolean(reflectRT) &&
      perfState.planarReflectionActive &&
      quality !== 'low' &&
      !globalRenderingReflection &&
      camera instanceof THREE.PerspectiveCamera;

    u.uHasReflection.value = canReflect ? 1.0 : 0.0;

    if (!canReflect || !mesh || !reflectRT) return;

    // Throttle reflection rendering: every 2nd frame on High, every 4th on Medium
    frameCountRef.current++;
    const interval = quality === 'high' ? 2 : 4;
    if (frameCountRef.current % interval !== 0) return;

    // Skip updating reflection if camera is far from water body (saves GPU!)
    const distToWater = Math.hypot(camera.position.x - water.x, camera.position.z - water.z);
    if (distToWater > water.width * 0.5 + water.length * 0.5 + 480) return;

    globalRenderingReflection = true;
    const prevTarget = gl.getRenderTarget();
    const prevShadowAuto = gl.shadowMap.autoUpdate;

    try {
      reflectCam.fov = camera.fov;
      reflectCam.aspect = camera.aspect;
      reflectCam.near = camera.near;
      reflectCam.far = camera.far;
      reflectCam.updateProjectionMatrix();

      // Mirror camera vertically across horizontal water plane y = waterY
      reflectCam.position.set(camera.position.x, 2 * waterY - camera.position.y, camera.position.z);
      tmpVec.dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      tmpVec.target.copy(camera.position).addScaledVector(tmpVec.dir, 100);
      tmpVec.target.y = 2 * waterY - tmpVec.target.y;
      reflectCam.up.set(0, 1, 0);
      reflectCam.lookAt(tmpVec.target);
      reflectCam.updateMatrixWorld(true);

      textureMatrix.copy(BIAS_MATRIX);
      textureMatrix.multiply(reflectCam.projectionMatrix);
      textureMatrix.multiply(reflectCam.matrixWorldInverse);

      mesh.visible = false;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(reflectRT);
      gl.clear();
      gl.render(scene, reflectCam);
    } finally {
      mesh.visible = true;
      gl.shadowMap.autoUpdate = prevShadowAuto;
      gl.setRenderTarget(prevTarget);
      globalRenderingReflection = false;
    }
  });

  return (
    <mesh
      ref={meshRef}
      name="reflective-water"
      rotation={[-Math.PI / 2, 0, water.rotationY]}
      position={[water.x, waterY, water.z]}
      material={mat}
      renderOrder={2}
    >
      <planeGeometry args={[water.width, water.length, 1, 1]} />
    </mesh>
  );
}
