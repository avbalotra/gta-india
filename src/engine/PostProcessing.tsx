import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  PIPELINE_GRADE_PRESETS,
  POST_PIPELINE_DEFAULTS,
  createHdriSkyEnvironment,
  createSpeedMotionBlurShader,
} from './PostPipeline';
import { perfState, skyState, vehicleState } from '../state/worldState';
import type { ColorGradePreset, GraphicsQuality } from '../state/worldState';

// Linear HDR color grading shader run BEFORE OutputPass (ACES Filmic + sRGB)
const COLOR_GRADING_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uShadowTint: { value: new THREE.Vector3(0.96, 0.99, 1.04) },
    uHighlightTint: { value: new THREE.Vector3(1.04, 1.0, 0.94) },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.07 },
    uVignette: { value: 0.14 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = max(tex.rgb, vec3(0.0));

      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.28, 0.92, lum);
      col *= mix(uShadowTint, uHighlightTint, hiMask);

      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      float lum2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(lum2), col, uSaturation));

      vec2 vc = vUv * 2.0 - 1.0;
      float vig = 1.0 - smoothstep(0.65, 1.48, dot(vc, vc)) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

interface PostProcessingProps {
  quality: GraphicsQuality;
  colorGrade: ColorGradePreset;
}

export function PostProcessing({ quality, colorGrade }: PostProcessingProps) {
  const { gl, scene, camera, size } = useThree();

  // Procedural dusk-to-golden Gulmarg equirectangular HDRI driving PMREM PBR environment reflections
  const hdriEnv = useMemo(() => {
    if (quality === 'low') return null;
    try {
      return createHdriSkyEnvironment(gl, quality);
    } catch {
      return null;
    }
  }, [gl, quality]);

  useEffect(() => {
    const prevEnv = scene.environment;
    if (hdriEnv) {
      scene.environment = hdriEnv.envRT.texture;
      scene.environmentIntensity = quality === 'high' ? 0.65 : 0.45;
    }
    return () => {
      scene.environment = prevEnv;
      hdriEnv?.dispose();
    };
  }, [scene, hdriEnv, quality]);

  const pipeline = useMemo(() => {
    if (quality === 'low') return null;

    const w = Math.max(1, size.width);
    const h = Math.max(1, size.height);
    const bloomScale = quality === 'high' ? 0.65 : 0.45;

    let rt: THREE.WebGLRenderTarget;
    try {
      rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        samples: quality === 'high' ? 4 : 0,
      });
    } catch {
      rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
      });
    }

    const composer = new EffectComposer(gl, rt);
    composer.setSize(w, h);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.5 : 1.25));

    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * bloomScale)), Math.max(1, Math.floor(h * bloomScale))),
      0.22,
      POST_PIPELINE_DEFAULTS.bloomRadius,
      POST_PIPELINE_DEFAULTS.bloomThreshold
    );
    const motionBlurPass = new ShaderPass(createSpeedMotionBlurShader());
    motionBlurPass.uniforms.uSamples.value = quality === 'high' ? 10.0 : 5.0;
    const gradePass = new ShaderPass(COLOR_GRADING_SHADER);
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(motionBlurPass);
    composer.addPass(gradePass);
    composer.addPass(outputPass);

    return { composer, rt, renderPass, bloomPass, motionBlurPass, gradePass, outputPass };
  }, [gl, scene, camera, quality, size.width, size.height]);

  useEffect(() => {
    return () => {
      if (!pipeline) return;
      pipeline.bloomPass.dispose();
      pipeline.motionBlurPass.dispose();
      pipeline.gradePass.dispose();
      pipeline.outputPass.dispose();
      pipeline.composer.dispose();
      pipeline.rt.dispose();
    };
  }, [pipeline]);

  const tmpTargets = useMemo(() => ({ shadow: new THREE.Vector3(), highlight: new THREE.Vector3() }), []);

  // Priority 1 hands rendering over to EffectComposer when active (falls back to native R3F on Low)
  useFrame((_, delta) => {
    if (!pipeline || quality === 'low') return;

    const dt = Math.min(delta, 0.05);
    const bloomOn = perfState.bloomActive;
    pipeline.bloomPass.enabled = bloomOn;
    pipeline.bloomPass.strength = bloomOn ? 0.18 + skyState.nightFactor * 0.16 : 0;

    // Speed-gated directional/radial motion blur (subtle < 90 km/h, stronger on boost / downhill!)
    const blurOn = perfState.motionBlurEnabled && perfState.motionBlurActive;
    pipeline.motionBlurPass.enabled = blurOn;
    if (blurOn) {
      const kmh = vehicleState.speedKmh;
      const tSpd = THREE.MathUtils.clamp(
        (kmh - POST_PIPELINE_DEFAULTS.motionBlurStartKmh) /
          (POST_PIPELINE_DEFAULTS.motionBlurMaxKmh - POST_PIPELINE_DEFAULTS.motionBlurStartKmh),
        0,
        1
      );
      const boostBump = vehicleState.isBoosting ? 0.022 : 0;
      const targetStr = tSpd * tSpd * 0.036 + boostBump;
      const curr = pipeline.motionBlurPass.uniforms.uStrength.value as number;
      pipeline.motionBlurPass.uniforms.uStrength.value = THREE.MathUtils.lerp(curr, targetStr, Math.min(1, dt * 8.0));
    }

    const target = PIPELINE_GRADE_PRESETS[colorGrade] ?? PIPELINE_GRADE_PRESETS.default;
    const u = pipeline.gradePass.uniforms;
    const k = Math.min(1, dt * 5.0);
    tmpTargets.shadow.set(target.shadow[0], target.shadow[1], target.shadow[2]);
    tmpTargets.highlight.set(target.highlight[0], target.highlight[1], target.highlight[2]);
    u.uShadowTint.value.lerp(tmpTargets.shadow, k);
    u.uHighlightTint.value.lerp(tmpTargets.highlight, k);
    u.uContrast.value = THREE.MathUtils.lerp(u.uContrast.value, target.contrast, k);
    u.uSaturation.value = THREE.MathUtils.lerp(u.uSaturation.value, target.sat, k);
    u.uVignette.value = THREE.MathUtils.lerp(u.uVignette.value, target.vig, k);

    pipeline.composer.render();

    if (perfState.captureRequested) {
      perfState.captureRequested = false;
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
  }, quality === 'low' ? 0 : 1);

  return null;
}
