import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  WORLD_BOUNDS,
  createCoastDistanceTexture,
  getTerrainColor,
} from './Biomes';
import {
  INDIA_GATE_CENTER,
  buildMarineDrivePromenade,
  buildMergedEdgesGeometry,
  buildMergedJunctionsGeometry,
  buildMergedKerbsGeometry,
  buildMergedMarkingsGeometry,
  createCleanAsphaltTexture,
  getTerrainHeight,
} from './RoadGraph';
import { skyState } from '../state/worldState';

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  uniform float uTime;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Gentle long-period ocean swell
    float swell = sin(wp.x * 0.022 + uTime * 0.7) * 0.14
                + cos(wp.z * 0.018 - uTime * 0.55) * 0.11;
    wp.y += swell;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  uniform float uTime;
  uniform sampler2D uCoastTex;
  uniform vec4 uCoastBounds; // minX, maxX, minZ, maxZ
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightFactor;

  // Crisp analytic multi-wave normal perturbation for shimmering ocean ripples
  vec3 getWaveNormal(vec2 p, float t) {
    float dx = 0.0;
    float dz = 0.0;

    float w1 = dot(p, vec2(0.085, 0.052)) + t * 1.15;
    dx += cos(w1) * 0.085 * 0.24;
    dz += cos(w1) * 0.052 * 0.24;

    float w2 = dot(p, vec2(-0.062, 0.115)) - t * 0.92;
    dx += cos(w2) * -0.062 * 0.20;
    dz += cos(w2) * 0.115 * 0.20;

    float w3 = dot(p, vec2(0.21, -0.17)) + t * 1.85;
    dx += cos(w3) * 0.21 * 0.09;
    dz += cos(w3) * -0.17 * 0.09;

    float w4 = dot(p, vec2(-0.34, -0.28)) - t * 2.25;
    dx += cos(w4) * -0.34 * 0.05;
    dz += cos(w4) * -0.28 * 0.05;

    return normalize(vec3(-dx, 1.0, -dz));
  }

  void main() {
    vec2 uv = vec2(
      (vWorldPos.x - uCoastBounds.x) / (uCoastBounds.y - uCoastBounds.x),
      (vWorldPos.z - uCoastBounds.z) / (uCoastBounds.w - uCoastBounds.z)
    );

    float inBounds = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    float rawDist = texture2D(uCoastTex, clamp(uv, 0.0, 1.0)).r;
    // Signed distance mapped [-90, +90] -> [0, 1] (0.5 = shoreline)
    float signedDist = mix(-90.0, (rawDist * 180.0 - 90.0), inBounds);

    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 V = viewVec / max(camDist, 0.001);
    vec3 N = getWaveNormal(vWorldPos.xz, uTime);

    // Soften high-frequency ripple detail gently with distance to prevent aliasing shimmer
    float detailFade = exp(-camDist * 0.0009);
    N = normalize(mix(vec3(0.0, 1.0, 0.0), N, 0.35 + 0.65 * detailFade));

    // Fresnel reflection blending deep water with sky dome color
    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - cosTheta, 3.6);
    fresnel = clamp(0.08 + 0.88 * fresnel, 0.0, 1.0);

    // Shallow turquoise lagoon near coastline -> rich deep sapphire sea offshore
    float shallowMask = smoothstep(-58.0, -4.0, signedDist);
    vec3 deepDay = vec3(0.03, 0.21, 0.36);
    vec3 shallowDay = vec3(0.10, 0.56, 0.58);
    vec3 deepNight = vec3(0.015, 0.045, 0.10);
    vec3 shallowNight = vec3(0.03, 0.13, 0.17);

    vec3 baseWater = mix(
      mix(deepDay, shallowDay, shallowMask),
      mix(deepNight, shallowNight, shallowMask),
      uNightFactor
    );

    // Sky reflection tint
    vec3 reflectDir = reflect(-V, N);
    float skyElev = clamp(reflectDir.y, 0.0, 1.0);
    vec3 skyReflect = mix(uSkyHorizon, uSkyZenith, pow(skyElev, 0.6));
    vec3 color = mix(baseWater, skyReflect, fresnel * 0.72);

    // Crisp sun/moon sparkle specular path across waves
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float specBroad = pow(max(dot(N, H), 0.0), 48.0) * 0.35;
    float specSharp = pow(max(dot(N, H), 0.0), 320.0) * 1.45;
    color += uSunColor * (specBroad + specSharp) * smoothstep(-0.08, 0.15, L.y + 0.1);

    // Animated shoreline surf foam gently lapping India's coast!
    float wavePhase = sin(signedDist * 1.15 - uTime * 2.1 + sin(vWorldPos.x * 0.08) * 1.5);
    float foamBand = smoothstep(-14.0, -1.2, signedDist) * smoothstep(2.6, -0.8, signedDist);
    float foamCrest = smoothstep(0.25, 0.85, wavePhase) * foamBand;
    float shoreEdge = smoothstep(-3.0, 0.4, signedDist) * 0.7;
    float foam = clamp(foamCrest * 0.75 + shoreEdge, 0.0, 0.92);
    vec3 foamColor = mix(vec3(0.95, 0.97, 0.99), vec3(0.35, 0.44, 0.56), uNightFactor * 0.85);
    color = mix(color, foamColor, foam * (0.65 + 0.35 * (1.0 - uNightFactor)));

    // Subtle exponential atmospheric horizon fog matching scene fog
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function IndiaMap() {
  const oceanMatRef = useRef<THREE.ShaderMaterial>(null);

  // Build stylized India terrain with deterministic road-flattening + vertex colors
  const terrainGeo = useMemo(() => {
    const { terrainSize, terrainSegments } = WORLD_BOUNDS;
    const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegments, terrainSegments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);
    }

    geo.computeVertexNormals();

    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i);
      getTerrainColor(x, y, z, ny, tmp);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, []);

  const coastData = useMemo(() => createCoastDistanceTexture(), []);

  // Build single-source-of-truth merged non-overlapping road graph geometries (5 draw calls total!)
  const roadAssets = useMemo(() => {
    const asphaltTex = createCleanAsphaltTexture();
    const edgesGeo = buildMergedEdgesGeometry();
    const junctionsGeo = buildMergedJunctionsGeometry();
    const kerbsGeo = buildMergedKerbsGeometry();
    const markingsGeo = buildMergedMarkingsGeometry();
    const promenadeGeo = buildMarineDrivePromenade();
    return { asphaltTex, edgesGeo, junctionsGeo, kerbsGeo, markingsGeo, promenadeGeo };
  }, []);

  const oceanUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCoastTex: { value: coastData.texture },
      uCoastBounds: {
        value: new THREE.Vector4(
          coastData.bounds.minX,
          coastData.bounds.maxX,
          coastData.bounds.minZ,
          coastData.bounds.maxZ
        ),
      },
      uSunDir: { value: new THREE.Vector3(-0.94, 0.18, 0.28) },
      uSunColor: { value: new THREE.Color('#ffba7a') },
      uSkyZenith: { value: new THREE.Color('#274378') },
      uSkyHorizon: { value: new THREE.Color('#f4a261') },
      uFogColor: { value: new THREE.Color('#e8a378') },
      uFogDensity: { value: 0.00085 },
      uNightFactor: { value: 0.25 },
    }),
    [coastData]
  );

  // Pre-allocated color palette so useFrame produces zero GC allocations
  const waterColors = useMemo(
    () => ({
      zenith: new THREE.Color(),
      horizon: new THREE.Color(),
      sunCol: new THREE.Color(),
      zDay: new THREE.Color('#2b6cb0'),
      zGold: new THREE.Color('#3b4278'),
      zNight: new THREE.Color('#091326'),
      hDay: new THREE.Color('#b8dff8'),
      hGold: new THREE.Color('#f59a5c'),
      hNight: new THREE.Color('#13223b'),
      sDay: new THREE.Color('#fff6dc'),
      sGold: new THREE.Color('#ff9d52'),
      sNight: new THREE.Color('#9ec5ff'),
    }),
    []
  );

  useFrame((_, delta) => {
    const mat = oceanMatRef.current;
    if (!mat) return;
    mat.uniforms.uTime.value += Math.min(delta, 0.05);

    const n = skyState.nightFactor;
    const elev = skyState.sunElevation;
    const golden = Math.max(0, 1 - Math.abs(elev - 0.14) / 0.24) * (1 - n * 0.7);

    mat.uniforms.uSunDir.value.set(skyState.sunDirX, skyState.sunDirY, skyState.sunDirZ).normalize();
    mat.uniforms.uNightFactor.value = n;

    // Sky colors echoed smoothly in water reflections (zero allocations)
    waterColors.zenith.copy(waterColors.zDay).lerp(waterColors.zGold, golden * 0.7).lerp(waterColors.zNight, n);
    waterColors.horizon.copy(waterColors.hDay).lerp(waterColors.hGold, golden * 0.92).lerp(waterColors.hNight, n);
    waterColors.sunCol.copy(waterColors.sDay).lerp(waterColors.sGold, golden * 0.9).lerp(waterColors.sNight, n);

    mat.uniforms.uSkyZenith.value.copy(waterColors.zenith);
    mat.uniforms.uSkyHorizon.value.copy(waterColors.horizon);
    mat.uniforms.uFogColor.value.copy(waterColors.horizon);
    mat.uniforms.uSunColor.value.copy(waterColors.sunCol);
    mat.uniforms.uFogDensity.value = 0.00072 + n * 0.00028 + golden * 0.00018;
  });

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      coastData.texture.dispose();
      roadAssets.edgesGeo.dispose();
      roadAssets.junctionsGeo.dispose();
      roadAssets.kerbsGeo.dispose();
      roadAssets.markingsGeo.dispose();
      roadAssets.promenadeGeo.dispose();
      roadAssets.asphaltTex.dispose();
    };
  }, [terrainGeo, coastData, roadAssets]);

  return (
    <group name="india-world">
      {/* Main stylized terrain mesh */}
      <mesh geometry={terrainGeo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.92}
          metalness={0.02}
          flatShading={false}
        />
      </mesh>

      {/* Animated coastal ocean plane + delta river surface at y = 0 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[WORLD_BOUNDS.oceanSize, WORLD_BOUNDS.oceanSize, 96, 96]} />
        <shaderMaterial
          ref={oceanMatRef}
          vertexShader={WATER_VERTEX_SHADER}
          fragmentShader={WATER_FRAGMENT_SHADER}
          uniforms={oceanUniforms}
        />
      </mesh>

      {/* 1. Trimmed Road Edge Carriageways (never overlap junctions!) */}
      <mesh geometry={roadAssets.edgesGeo} receiveShadow>
        <meshStandardMaterial
          map={roadAssets.asphaltTex}
          roughness={0.84}
          metalness={0.04}
        />
      </mesh>

      {/* 2. Separate Junction Slab Meshes (exact seam match at ports, zero overlap/flickering!) */}
      <mesh geometry={roadAssets.junctionsGeo} receiveShadow>
        <meshStandardMaterial
          map={roadAssets.asphaltTex}
          roughness={0.84}
          metalness={0.04}
        />
      </mesh>

      {/* 3. Raised Sun-Bleached Concrete Kerbs (ONLY on outer edge sides & exterior fillets!) */}
      <mesh geometry={roadAssets.kerbsGeo} receiveShadow castShadow>
        <meshStandardMaterial color="#c4b69e" roughness={0.86} metalness={0.03} />
      </mesh>

      {/* 4. Non-Overlapping Markings (edge stripes, dashed lane dividers, stop bars, crosswalks) */}
      <mesh geometry={roadAssets.markingsGeo} receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.68}
          metalness={0.04}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* Mumbai Marine Drive coastal promenade & seawall */}
      <mesh geometry={roadAssets.promenadeGeo} receiveShadow castShadow>
        <meshStandardMaterial color="#c9c4bb" roughness={0.86} metalness={0.05} />
      </mesh>

      {/* India Gate central ceremonial sandstone plaza (Delhi NCR) */}
      <mesh
        position={[INDIA_GATE_CENTER.x, INDIA_GATE_CENTER.y + 0.14, INDIA_GATE_CENTER.z]}
        receiveShadow
      >
        <cylinderGeometry args={[22.8, 23.4, 0.36, 48]} />
        <meshStandardMaterial color="#d29770" roughness={0.88} metalness={0.04} />
      </mesh>
      {/* Inner cream marble walkway ring */}
      <mesh
        position={[INDIA_GATE_CENTER.x, INDIA_GATE_CENTER.y + 0.34, INDIA_GATE_CENTER.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <ringGeometry args={[12.5, 21.8, 48]} />
        <meshStandardMaterial color="#ead7c0" roughness={0.82} />
      </mesh>
      {/* Red sandstone boulevard median lawn strips flanking Kartavya Path */}
      {[-11.8, 11.8].map((ox) => (
        <mesh key={ox} position={[ox, INDIA_GATE_CENTER.y + 0.08, -138]} receiveShadow>
          <boxGeometry args={[6.4, 0.2, 134]} />
          <meshStandardMaterial color="#3c6e3b" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}
