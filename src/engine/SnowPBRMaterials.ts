import * as THREE from 'three';
import { fbm2D, ridgedFbm2D } from '../world/PbrTextures';

export interface SnowMapBundle {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface SnowSssUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSssStrength: { value: number };
  uRutAoStrength: { value: number };
  uWindAmp: { value: number };
}

function heightFieldToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTex(canvas: HTMLCanvasElement, srgb: boolean, rx = 1, ry = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Multi-octave fBM/ridged powder snow bank maps (never flat white paper!)
export function createSnowPowderMaps(repeatX = 6, repeatY = 6): SnowMapBundle {
  const size = 256;
  const heights = new Float32Array(size * size);
  const cCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  cCanvas.width = rCanvas.width = aoCanvas.width = size;
  cCanvas.height = rCanvas.height = aoCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aoCtx = aoCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const drift = fbm2D(u * 5.0 + 1.3, v * 3.0 + 2.7, 4);
      const ridge = ridgedFbm2D(u * 6.0 - 1.1, v * 6.0 + 0.9, 4);
      const micro = fbm2D(u * 28.0, v * 28.0, 2);
      const h = drift * 0.56 + ridge * 0.34 + micro * 0.1;
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      // Subtle cool-blue drift troughs vs creamy warm snow crests
      const rCol = Math.round(218 + h * 34);
      const gCol = Math.round(226 + h * 26);
      const bCol = Math.round(238 + h * 15);
      cImg.data[idx] = Math.min(255, rCol);
      cImg.data[idx + 1] = Math.min(255, gCol);
      cImg.data[idx + 2] = Math.min(255, bCol);
      cImg.data[idx + 3] = 255;

      // Matte powder snow (~0.84..0.96) with faint sparkling micro-ice glints
      const rough = Math.round(205 + (1 - ridge) * 38 - (micro > 0.72 ? 54 : 0));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(125, Math.min(248, rough));
      rImg.data[idx + 3] = 255;

      // Soft drift crease ambient occlusion
      const ao = Math.round(195 + h * 58);
      aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = Math.max(165, Math.min(255, ao));
      aoImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const nCanvas = heightFieldToNormalCanvas(heights, size, 3.8);
  const colorMap = makeTex(cCanvas, true, repeatX, repeatY);
  const normalMap = makeTex(nCanvas, false, repeatX, repeatY);
  const roughnessMap = makeTex(rCanvas, false, repeatX, repeatY);
  const aoMap = makeTex(aoCanvas, false, repeatX, repeatY);

  return {
    colorMap,
    normalMap,
    roughnessMap,
    aoMap,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

// Tire-rutted Gulmarg rally road: twin compacted slush/asphalt tracks carved inside snowy shoulders!
export function createSnowRutRoadMaps(repeatY = 14): SnowMapBundle {
  const size = 256;
  const heights = new Float32Array(size * size);
  const cCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  cCanvas.width = rCanvas.width = aoCanvas.width = size;
  cCanvas.height = rCanvas.height = aoCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aoCtx = aoCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm2D(u * 8.0, v * 12.0, 3);
      const grain = fbm2D(u * 32.0, v * 32.0, 2);

      // Two rally-lane wheel-track pairs across road width (left & right lanes)
      const rut =
        Math.exp(-Math.pow((u - 0.22) / 0.055, 2)) +
        Math.exp(-Math.pow((u - 0.36) / 0.055, 2)) +
        Math.exp(-Math.pow((u - 0.64) / 0.055, 2)) +
        Math.exp(-Math.pow((u - 0.78) / 0.055, 2));
      const rutMask = Math.min(1, rut * (0.78 + n * 0.35));

      // Raised snow berms hugging outer shoulders
      const edgeDist = Math.min(u, 1 - u);
      const snowBank = Math.max(0, 1 - edgeDist / 0.14);

      const h = snowBank * 0.65 - rutMask * 0.55 + n * 0.24 + grain * 0.08;
      heights[y * size + x] = h;

      // Color: bright cool snow powder -> compacted dark wet asphalt/slush inside tracks
      const snowR = 224 + n * 24;
      const snowG = 230 + n * 20;
      const snowB = 240 + n * 12;
      const slushR = 54 + grain * 26;
      const slushG = 58 + grain * 26;
      const slushB = 66 + grain * 28;
      const trackMix = Math.min(1, rutMask * 0.92 + (1 - snowBank) * 0.18);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(snowR * (1 - trackMix) + slushR * trackMix);
      cImg.data[idx + 1] = Math.round(snowG * (1 - trackMix) + slushG * trackMix);
      cImg.data[idx + 2] = Math.round(snowB * (1 - trackMix) + slushB * trackMix);
      cImg.data[idx + 3] = 255;

      // Roughness: slicker icy/wet tire ruts (~0.36) vs matte snow powder (~0.92)
      const rough = Math.round(234 * (1 - rutMask) + 92 * rutMask + (grain - 0.5) * 18);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(70, Math.min(248, rough));
      rImg.data[idx + 3] = 255;

      // AO darkening inside tire ruts for deep low-angle light relief!
      const ao = Math.round(248 - rutMask * 95 - (1 - n) * 22);
      aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = Math.max(120, Math.min(255, ao));
      aoImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const nCanvas = heightFieldToNormalCanvas(heights, size, 5.2);
  const colorMap = makeTex(cCanvas, true, 1, repeatY);
  const normalMap = makeTex(nCanvas, false, 1, repeatY);
  const roughnessMap = makeTex(rCanvas, false, 1, repeatY);
  const aoMap = makeTex(aoCanvas, false, 1, repeatY);

  return {
    colorMap,
    normalMap,
    roughnessMap,
    aoMap,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

// Soft contact Ambient Occlusion darkening disc used under cabins, deodar trees & convoy bumpers
export function createContactAoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(18, 28, 44, 0.62)');
  g.addColorStop(0.55, 'rgba(24, 38, 56, 0.28)');
  g.addColorStop(1, 'rgba(24, 38, 56, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Authentic Kashmiri green/white highway sign: GULMARG · 2650 m
export function createGulmargSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f5c3b';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 58px "Space Grotesk", sans-serif';
  ctx.fillText('GULMARG', 256, 68);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 28px "Space Grotesk", sans-serif';
  ctx.fillText('ALT. 2650 M  ·  BARAMULLA', 256, 118);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px "Noto Sans Devanagari", sans-serif';
  ctx.fillText('गुलमर्ग  ·  SNOW CHAINS ADVISED', 256, 155);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Iconic Indian rear bumper plate: HORN OK PLEASE
export function createHornOkPleaseTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 112, 512, 16);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 18, 500, 92);

  // Decorative marigold dots on corners
  ctx.fillStyle = '#fef08a';
  for (const cx of [32, 480]) {
    ctx.beginPath();
    ctx.arc(cx, 64, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 44px "Space Grotesk", sans-serif';
  ctx.fillText('HORN  OK  PLEASE', 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Circular rally spare-tire number badge (e.g., 07, 12, 19, 24)
export function createRallyBadgeTexture(num: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KASHMIR RALLY', 128, 62);

  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 104px "Space Grotesk", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, 128, 144);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Warm Kashmiri deodar timber plank wall texture for roadside cabins
export function createCabinWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#6c482e';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    const shade = 82 + Math.floor(Math.sin(y * 0.7) * 18);
    ctx.fillStyle = `rgb(${shade + 22}, ${shade - 4}, ${shade - 28})`;
    ctx.fillRect(0, y, 256, 22);
    ctx.fillStyle = '#382214';
    ctx.fillRect(0, y + 22, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Safe WebGL2 onBeforeCompile hook adding backlit SSS translucency on snow crests / pine needles
// plus optional subtle wind sway (unique customProgramCacheKey, InstancedMesh-safe world pos!)
export function attachSnowSssAndAoHook(
  mat: THREE.MeshStandardMaterial,
  uniforms: SnowSssUniforms,
  cacheKey: string,
  enableWind = false
) {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uSssStrength = uniforms.uSssStrength;
    shader.uniforms.uRutAoStrength = uniforms.uRutAoStrength;
    shader.uniforms.uWindAmp = uniforms.uWindAmp;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindAmp;
        varying vec3 vSnowWp;`
      )
      .replace(
        '#include <begin_vertex>',
        enableWind
          ? `#include <begin_vertex>
            #ifdef USE_INSTANCING
              float _wpPhase = instanceMatrix[3].x * 0.16 + instanceMatrix[3].z * 0.14;
            #else
              float _wpPhase = 0.0;
            #endif
            float _wf = max(0.0, position.y + 0.5);
            transformed.x += sin(uTime * 1.35 + _wpPhase) * uWindAmp * _wf;
            transformed.z += cos(uTime * 1.08 + _wpPhase * 1.3) * uWindAmp * 0.65 * _wf;`
          : `#include <begin_vertex>`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 _swp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _swp = instanceMatrix * _swp;
        #endif
        vSnowWp = (modelMatrix * _swp).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSssStrength;
        uniform float uRutAoStrength;
        varying vec3 vSnowWp;`
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 _sv = normalize(cameraPosition - vSnowWp);
        float _sBack = pow(clamp(dot(-_sv, normalize(uSunDir)), 0.0, 1.0), 2.5);
        // Subtle blue-white ambient trough darkening when snow sits near ground level
        float _aoFactor = mix(1.0, smoothstep(-0.2, 1.4, vSnowWp.y), uRutAoStrength);
        outgoingLight = outgoingLight * _aoFactor + diffuseColor.rgb * uSunColor * _sBack * uSssStrength;
        #include <opaque_fragment>`
      );
  };
}
