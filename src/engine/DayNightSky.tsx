import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveCity } from '../world/ActiveCity';
import { perfState, skyState, vehicleState } from '../state/worldState';
import type { TimePreset } from '../state/worldState';

const SHADOW_HALF = 42; // 84x84 world-unit frustum (~0.041m/texel @ 2048px) for crisp contact grounding
const SHADOW_DIST = 110;

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vWorldDir;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunTint;
  uniform float uNightFactor;
  uniform float uGoldenFactor;
  uniform float uTime;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
    float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 uv) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += noise2(uv) * a;
      uv = uv * 2.07 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -1.0, 1.0);

    // Sky vertical gradient
    float gradPow = pow(clamp(h, 0.0, 1.0), 0.52);
    vec3 col = mix(uHorizonColor, uZenithColor, gradPow);

    // Lower hemisphere blend below horizon
    if (h < 0.0) {
      col = mix(uHorizonColor, uGroundColor, clamp(-h * 4.5, 0.0, 1.0));
    }

    // Warm Mie glow around the sun horizon direction during golden hour / dawn
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunGlow = pow(sunDot, 5.0) * (0.35 + uGoldenFactor * 0.65) * (1.0 - uNightFactor * 0.85);
    col += uSunTint * sunGlow * 0.55;

    // Crisp sun disk + halo
    float sunHalo = pow(sunDot, 90.0) * 0.9 * (1.0 - uNightFactor);
    float sunDisk = smoothstep(0.9985, 0.9994, sunDot) * 2.6 * (1.0 - uNightFactor);
    col += uSunTint * (sunHalo + sunDisk);

    // Moon disk & soft halo at night
    float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonHalo = pow(moonDot, 120.0) * 0.35 * uNightFactor;
    float moonDisk = smoothstep(0.9986, 0.9993, moonDot) * 1.45 * uNightFactor;
    col += vec3(0.84, 0.91, 1.0) * (moonHalo + moonDisk);

    // Procedural drifting stylized clouds
    if (h > 0.04) {
      vec2 cuv = dir.xz / (h + 0.18) * 1.45 + vec2(uTime * 0.012, uTime * 0.005);
      float c = fbmClouds(cuv);
      float cloudMask = smoothstep(0.50, 0.78, c) * smoothstep(0.04, 0.28, h);
      vec3 cloudDay = mix(vec3(0.98, 0.99, 1.0), uSunTint * 1.08, uGoldenFactor * 0.75 + pow(sunDot, 3.0) * 0.35);
      vec3 cloudNight = vec3(0.11, 0.16, 0.26);
      vec3 cloudCol = mix(cloudDay, cloudNight, uNightFactor);
      col = mix(col, cloudCol, cloudMask * 0.55);
    }

    // Subtle crisp twinkling stars at twilight & night
    if (h > 0.06 && uNightFactor > 0.15) {
      vec3 cell = floor(dir * 260.0);
      float starRand = hash3(cell);
      if (starRand > 0.9945) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + starRand * 100.0);
        float starFade = smoothstep(0.06, 0.35, h) * smoothstep(0.15, 0.78, uNightFactor);
        col += vec3(0.92, 0.95, 1.0) * twinkle * starFade * 1.3;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

interface DayNightSkyProps {
  preset: TimePreset;
  quality: 'low' | 'medium' | 'high';
}

export function DayNightSky({ preset, quality }: DayNightSkyProps) {
  const { scene } = useThree();
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.FogExp2>(null);

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(-0.94, 0.18, 0.28) },
      uMoonDir: { value: new THREE.Vector3(0.94, -0.18, -0.28) },
      uZenithColor: { value: new THREE.Color('#27477a') },
      uHorizonColor: { value: new THREE.Color('#f4a261') },
      uGroundColor: { value: new THREE.Color('#2b2025') },
      uSunTint: { value: new THREE.Color('#ffaf61') },
      uNightFactor: { value: 0.25 },
      uGoldenFactor: { value: 0.9 },
      uTime: { value: 0 },
    }),
    []
  );

  // Reusable Color & Vector instances so useFrame produces zero GC allocations
  const tmp = useMemo(
    () => ({
      zenith: new THREE.Color(),
      horizon: new THREE.Color(),
      ground: new THREE.Color(),
      sunTint: new THREE.Color(),
      sunLightCol: new THREE.Color(),
      hemiSky: new THREE.Color(),
      hemiGround: new THREE.Color(),
      lightFwd: new THREE.Vector3(),
      lightRight: new THREE.Vector3(),
      lightUp: new THREE.Vector3(),
      worldUp: new THREE.Vector3(0, 1, 0),
      altUp: new THREE.Vector3(0, 0, 1),
      playerPos: new THREE.Vector3(),
      snappedTarget: new THREE.Vector3(),
      dayZenith: new THREE.Color('#3b93e0'),
      goldZenith: new THREE.Color('#2f3d73'),
      nightZenith: new THREE.Color('#071022'),
      dayHorizon: new THREE.Color('#d2ebfc'),
      goldHorizon: new THREE.Color('#f59a5d'),
      nightHorizon: new THREE.Color('#14233d'),
      daySun: new THREE.Color('#fff5db'),
      goldSun: new THREE.Color('#ff9d4a'),
      nightMoon: new THREE.Color('#8ab6f2'),
      dayGround: new THREE.Color('#a49476'),
      goldGround: new THREE.Color('#5c4132'),
      nightGround: new THREE.Color('#0b1322'),
      nightHemiSky: new THREE.Color('#27406b'),
    }),
    []
  );

  const shadowMapRes = quality === 'high' ? 2048 : 1024;
  const activeShadowResRef = useRef(shadowMapRes);

  // Rebuild directional shadow render target cleanly when graphics quality changes
  useEffect(() => {
    const light = sunLightRef.current;
    if (!light) return;
    activeShadowResRef.current = shadowMapRes;
    light.shadow.mapSize.set(shadowMapRes, shadowMapRes);
    light.shadow.camera.left = -SHADOW_HALF;
    light.shadow.camera.right = SHADOW_HALF;
    light.shadow.camera.top = SHADOW_HALF;
    light.shadow.camera.bottom = -SHADOW_HALF;
    light.shadow.camera.near = 10;
    light.shadow.camera.far = SHADOW_DIST * 2;
    light.shadow.camera.updateProjectionMatrix();
    if (light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
    light.shadow.needsUpdate = true;
  }, [shadowMapRes]);

  const lastCityWeatherRef = useRef('');

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);

    const city = getActiveCity();
    const weather = city.weather;
    if (lastCityWeatherRef.current !== city.id) {
      lastCityWeatherRef.current = city.id;
      tmp.dayZenith.set(weather.dayZenith);
      tmp.dayHorizon.set(weather.dayHorizon);
      tmp.dayGround.set(weather.dayGround);
      tmp.daySun.set(weather.daySun);
    }

    // Smoothly shift time-of-day toward active city's preset target or continuously cycle
    if (preset === 'auto') {
      skyState.timeOfDay = (skyState.timeOfDay + dt * 0.28) % 24;
    } else {
      const target =
        preset === 'dawn'
          ? 6.45
          : preset === 'day'
            ? weather.defaultTimeOfDay
            : preset === 'golden'
              ? 17.65
              : 22.1;
      let diff = target - skyState.timeOfDay;
      if (diff > 12) diff -= 24;
      if (diff < -12) diff += 24;
      skyState.timeOfDay = (skyState.timeOfDay + diff * Math.min(1, dt * 3.2) + 24) % 24;
    }

    // Solar arc driven strictly by active CityPack weather parameters
    const angle = ((skyState.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunX = Math.cos(angle) * weather.sunXScale;
    const sunY = Math.sin(angle);
    const sunZ = weather.sunZ;
    const len = Math.hypot(sunX, sunY, sunZ) || 1;
    const sdx = sunX / len;
    const sdy = sunY / len;
    const sdz = sunZ / len;

    skyState.sunElevation = sdy;
    skyState.sunDirX = sdx;
    skyState.sunDirY = sdy;
    skyState.sunDirZ = sdz;

    // Night factor: 0 when sun well above horizon, 1 when sun well below
    const nightFactor = THREE.MathUtils.clamp(1 - THREE.MathUtils.smoothstep(sdy, -0.22, 0.14), 0, 1);
    skyState.nightFactor = nightFactor;
    const goldenFactor = Math.max(0, 1 - Math.abs(sdy - 0.13) / 0.27) * (1 - nightFactor * 0.5);

    // Blend sky palette
    tmp.zenith
      .copy(tmp.dayZenith)
      .lerp(tmp.goldZenith, goldenFactor * 0.85)
      .lerp(tmp.nightZenith, nightFactor);
    tmp.horizon
      .copy(tmp.dayHorizon)
      .lerp(tmp.goldHorizon, goldenFactor * 0.94)
      .lerp(tmp.nightHorizon, nightFactor);
    tmp.sunTint
      .copy(tmp.daySun)
      .lerp(tmp.goldSun, goldenFactor * 0.92)
      .lerp(tmp.nightMoon, nightFactor);
    tmp.ground
      .copy(tmp.dayGround)
      .lerp(tmp.goldGround, goldenFactor * 0.8)
      .lerp(tmp.nightGround, nightFactor);

    // Update sky dome anchored around camera
    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }
    if (skyMatRef.current) {
      const u = skyMatRef.current.uniforms;
      u.uSunDir.value.set(sdx, sdy, sdz);
      u.uMoonDir.value.set(-sdx, Math.abs(sdy) * 0.65 + 0.35, -sdz).normalize();
      u.uZenithColor.value.copy(tmp.zenith);
      u.uHorizonColor.value.copy(tmp.horizon);
      u.uGroundColor.value.copy(tmp.ground);
      u.uSunTint.value.copy(tmp.sunTint);
      u.uNightFactor.value = nightFactor;
      u.uGoldenFactor.value = goldenFactor;
      u.uTime.value += dt;
    }

    // Update directional sun/moon light fitted tightly around the player & snapped in light space
    // to exact integer texel multiples so shadows stay crisp with zero shimmer while driving!
    if (sunLightRef.current) {
      // Honor dynamic auto-downgrade shadow map resolution from PerformanceGuard
      const desiredRes = Math.min(shadowMapRes, perfState.shadowMapRes || shadowMapRes);
      if (desiredRes !== activeShadowResRef.current) {
        activeShadowResRef.current = desiredRes;
        sunLightRef.current.shadow.mapSize.set(desiredRes, desiredRes);
        if (sunLightRef.current.shadow.map) {
          sunLightRef.current.shadow.map.dispose();
          sunLightRef.current.shadow.map = null;
        }
        sunLightRef.current.shadow.needsUpdate = true;
      }

      const isNight = nightFactor > 0.62;
      const lx = isNight ? -sdx : sdx;
      const ly = isNight ? Math.max(0.45, Math.abs(sdy)) : Math.max(0.18, sdy);
      const lz = isNight ? -sdz : sdz;

      // Match Three.js Object3D.lookAt basis: +Z = lightFwd (target -> light), +X = worldUp x +Z, +Y = +Z x +X
      tmp.lightFwd.set(lx, ly, lz).normalize();
      const upRef = Math.abs(tmp.lightFwd.y) > 0.99 ? tmp.altUp : tmp.worldUp;
      tmp.lightRight.crossVectors(upRef, tmp.lightFwd).normalize();
      tmp.lightUp.crossVectors(tmp.lightFwd, tmp.lightRight).normalize();

      const texelSize = (SHADOW_HALF * 2) / activeShadowResRef.current;
      tmp.playerPos.set(vehicleState.x, vehicleState.y, vehicleState.z);
      const u = Math.round(tmp.playerPos.dot(tmp.lightRight) / texelSize) * texelSize;
      const v = Math.round(tmp.playerPos.dot(tmp.lightUp) / texelSize) * texelSize;
      const w = Math.round(tmp.playerPos.dot(tmp.lightFwd) / texelSize) * texelSize;

      tmp.snappedTarget
        .set(0, 0, 0)
        .addScaledVector(tmp.lightRight, u)
        .addScaledVector(tmp.lightUp, v)
        .addScaledVector(tmp.lightFwd, w);

      sunLightRef.current.target.position.copy(tmp.snappedTarget);
      sunLightRef.current.position
        .copy(tmp.snappedTarget)
        .addScaledVector(tmp.lightFwd, SHADOW_DIST);
      sunLightRef.current.target.updateMatrixWorld();

      tmp.sunLightCol
        .copy(tmp.daySun)
        .lerp(tmp.goldSun, goldenFactor * 0.85)
        .lerp(tmp.nightMoon, nightFactor);
      sunLightRef.current.color.copy(tmp.sunLightCol);
      sunLightRef.current.intensity = THREE.MathUtils.lerp(
        2.7 - goldenFactor * 0.25,
        0.78,
        nightFactor
      );
    }

    // Hemisphere sky/ground ambient bounce (warm-balanced fill so shaded facades never crush flat grey)
    if (hemiLightRef.current) {
      tmp.hemiSky.copy(tmp.dayHorizon).lerp(tmp.goldHorizon, goldenFactor * 0.6).lerp(tmp.nightHemiSky, nightFactor);
      tmp.hemiGround.copy(tmp.ground);
      hemiLightRef.current.color.copy(tmp.hemiSky);
      hemiLightRef.current.groundColor.copy(tmp.hemiGround);
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(1.42, 0.5, nightFactor);
    }

    // Matching exponential fog & background from active CityPack weather
    if (fogRef.current) {
      fogRef.current.color.copy(tmp.horizon);
      fogRef.current.density = weather.fogDensity + nightFactor * 0.00038 + goldenFactor * 0.00024;
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(tmp.horizon);
    }
  });

  return (
    <>
      <color attach="background" args={['#dce8f0']} />
      <fogExp2 ref={fogRef} attach="fog" args={['#dce8f0', 0.00185]} />

      {/* Dynamic atmospheric sky dome with sun, moon, drifting clouds & stars */}
      <mesh ref={skyMeshRef} frustumCulled={false}>
        <sphereGeometry args={[3200, 32, 24]} />
        <shaderMaterial
          ref={skyMatRef}
          vertexShader={SKY_VERTEX_SHADER}
          fragmentShader={SKY_FRAGMENT_SHADER}
          uniforms={uniforms}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Sun / Moon directional key light with tight light-space-snapped soft PCF shadows */}
      <directionalLight
        ref={sunLightRef}
        castShadow={quality !== 'low'}
        intensity={2.35}
        shadow-mapSize={[shadowMapRes, shadowMapRes]}
        shadow-camera-left={-SHADOW_HALF}
        shadow-camera-right={SHADOW_HALF}
        shadow-camera-top={SHADOW_HALF}
        shadow-camera-bottom={-SHADOW_HALF}
        shadow-camera-near={10}
        shadow-camera-far={SHADOW_DIST * 2}
        shadow-bias={-0.00025}
        shadow-normalBias={0.03}
        shadow-radius={2.5}
      />

      {/* Ambient hemisphere bounce light */}
      <hemisphereLight ref={hemiLightRef} args={['#ffd4a8', '#4f3e34', 0.85]} />
    </>
  );
}
