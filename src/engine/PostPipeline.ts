import * as THREE from 'three';
import type { ColorGradePreset, GraphicsQuality } from '../state/worldState';

export interface PipelineGradeConfig {
  shadow: [number, number, number];
  highlight: [number, number, number];
  contrast: number;
  sat: number;
  vig: number;
}

export const PIPELINE_GRADE_PRESETS: Record<ColorGradePreset, PipelineGradeConfig> = {
  default: {
    shadow: [0.96, 0.99, 1.04],
    highlight: [1.03, 1.0, 0.95],
    contrast: 1.04,
    sat: 1.06,
    vig: 0.12,
  },
  golden_rp: {
    shadow: [0.92, 0.96, 1.08],
    highlight: [1.1, 1.01, 0.87],
    contrast: 1.08,
    sat: 1.14,
    vig: 0.2,
  },
  himalayan_crisp: {
    shadow: [0.91, 0.98, 1.1],
    highlight: [1.02, 1.04, 1.06],
    contrast: 1.1,
    sat: 1.02,
    vig: 0.15,
  },
  // Kashmir Film: cool alpine indigo shadows + warm amber cabin/dusk highlights + subtle cinema contrast
  kashmir_film: {
    shadow: [0.87, 0.95, 1.12],
    highlight: [1.11, 1.02, 0.9],
    contrast: 1.12,
    sat: 1.1,
    vig: 0.22,
  },
};

// Procedural equirectangular dusk-to-golden Gulmarg HDRI sky processed via PMREMGenerator
// Drives PBR specular/clearcoat reflections on the Thar 4x4, glass & wet tire ruts with zero external assets!
export function createHdriSkyEnvironment(
  renderer: THREE.WebGLRenderer,
  quality: GraphicsQuality
): { envRT: THREE.WebGLRenderTarget; dispose: () => void } {
  const width = quality === 'high' ? 128 : 64;
  const height = quality === 'high' ? 64 : 32;
  const data = new Float32Array(width * height * 4);

  const sunDir = new THREE.Vector3(-0.62, 0.22, -0.75).normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const phi = (1 - v) * Math.PI; // 0 = zenith, PI = nadir
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2;
      dir.set(sinP * Math.cos(theta), cosP, sinP * Math.sin(theta));

      let r = 0, g = 0, b = 0;
      if (cosP >= 0) {
        // Cool indigo twilight zenith blending into crisp steel blue and golden-apricot Gulmarg horizon
        const t = Math.pow(cosP, 0.52);
        const horizR = 1.05, horizG = 0.72, horizB = 0.56;
        const zenR = 0.14, zenG = 0.28, zenB = 0.58;
        r = horizR * (1 - t) + zenR * t;
        g = horizG * (1 - t) + zenG * t;
        b = horizB * (1 - t) + zenB * t;

        // Bright golden-hour solar disk & Mie scatter glow for sharp clearcoat highlights
        const sDot = Math.max(0, dir.dot(sunDir));
        const halo = Math.pow(sDot, 8.0) * 1.15;
        const disk = Math.pow(sDot, 96.0) * 4.5;
        r += (halo + disk) * 1.25;
        g += (halo + disk) * 0.88;
        b += (halo + disk) * 0.55;
      } else {
        // Soft cool-white snowfield ground bounce reflection
        const gt = Math.min(1, -cosP * 2.5);
        r = 0.58 * (1 - gt) + 0.42 * gt;
        g = 0.62 * (1 - gt) + 0.49 * gt;
        b = 0.72 * (1 - gt) + 0.64 * gt;
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  let equirect: THREE.DataTexture;
  try {
    equirect = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  } catch {
    const u8 = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i++) u8[i] = Math.min(255, Math.max(0, Math.round(data[i] * 255)));
    equirect = new THREE.DataTexture(u8, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  }
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.LinearSRGBColorSpace;
  equirect.magFilter = THREE.LinearFilter;
  equirect.minFilter = THREE.LinearFilter;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);

  // Source texture & generator no longer needed once PMREM cubemap is baked
  equirect.dispose();
  pmrem.dispose();

  return {
    envRT,
    dispose: () => {
      envRT.dispose();
    },
  };
}

// Speed-gated directional/radial motion blur ShaderPass (subtle < 90 km/h, strong on boost / downhill!)
export function createSpeedMotionBlurShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uStrength: { value: 0.0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.44) },
      uSamples: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D tDiffuse;
      uniform float uStrength;
      uniform vec2 uCenter;
      uniform float uSamples;
      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        if (uStrength < 0.001) {
          gl_FragColor = base;
          return;
        }
        vec2 dir = vUv - uCenter;
        float dist = length(dir);
        // Keep central vehicle/horizon crisp; streak peripheries for GTA rally velocity feel!
        float edgeMask = smoothstep(0.16, 0.72, dist);
        vec2 stepUv = dir * uStrength * edgeMask;

        vec3 accum = base.rgb;
        float total = 1.0;
        for (int i = 1; i <= 10; i++) {
          float fi = float(i);
          if (fi > uSamples) break;
          float f = fi / uSamples;
          float w = 1.0 - f * 0.45;
          accum += texture2D(tDiffuse, clamp(vUv - stepUv * f, 0.002, 0.998)).rgb * w;
          total += w;
        }
        gl_FragColor = vec4(accum / total, base.a);
      }
    `,
  };
}

export const POST_PIPELINE_DEFAULTS = {
  bloomThreshold: 0.95,
  bloomRadius: 0.32,
  motionBlurStartKmh: 90,
  motionBlurMaxKmh: 190,
  autoDowngradeFps: 35,
  shadowHalfFrustum: 42,
} as const;
