import * as THREE from 'three';

export interface PbrMapPair {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2d(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise2d(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2d(ix, iz);
  const b = hash2d(ix + 1, iz);
  const c = hash2d(ix, iz + 1);
  const d = hash2d(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise2d(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

// Multi-octave ridged multifractal noise for dramatic Himalayan peaks & Deccan cliffs
export function ridgedFbm2D(x: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise2d(x * freq, z * freq);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal *= signal * weight;
    weight = Math.min(1, Math.max(0.2, signal * 1.85));
    sum += signal * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.12;
  }
  return sum / Math.max(0.0001, norm);
}

function makeLinearTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Calibrated stucco plaster roughness & bump maps for Indian apartment walls
export function createStuccoPbrMaps(): PbrMapPair {
  const size = 256;
  const rCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  rCanvas.width = bCanvas.width = size;
  rCanvas.height = bCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = fbm2D((x / size) * 8, (y / size) * 8, 3);
      const grain = hash2d(x * 1.7, y * 1.9);
      const height = Math.max(0, Math.min(255, Math.round((n1 * 0.72 + grain * 0.28) * 255)));
      // Matte stucco roughness range ~0.78..0.96
      const rough = Math.max(0, Math.min(255, Math.round(198 + n1 * 48 - grain * 14)));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = height;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = makeLinearTex(rCanvas, 2, 2);
  const bumpMap = makeLinearTex(bCanvas, 2, 2);
  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

// Sun-bleached Indian asphalt PBR maps: subtle polished tire ruts vs coarse mineral grit
export function createAsphaltPbrMaps(): PbrMapPair {
  const size = 256;
  const rCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  rCanvas.width = bCanvas.width = size;
  rCanvas.height = bCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const u = x / size;
      // Subtle twin polished tire track bands down each carriageway tile
      const trackA = Math.exp(-Math.pow((u - 0.28) / 0.09, 2));
      const trackB = Math.exp(-Math.pow((u - 0.72) / 0.09, 2));
      const wear = Math.max(trackA, trackB);
      const patch = fbm2D(u * 10, (y / size) * 10, 3);
      const pebble = hash2d(x * 3.1, y * 2.7);
      const bump = Math.max(0, Math.min(255, Math.round((patch * 0.4 + pebble * 0.6) * 255)));
      // Tire tracks sheen slightly lower (~0.62), gritty shoulder rougher (~0.94)
      const rough = Math.max(150, Math.min(246, Math.round(232 - wear * 64 + (patch - 0.5) * 26 - pebble * 12)));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = makeLinearTex(rCanvas, 1, 1);
  const bumpMap = makeLinearTex(bCanvas, 1, 1);
  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

// Weathered concrete kerb & paver roughness/bump map
export function createKerbPbrMaps(): PbrMapPair {
  const size = 128;
  const rCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  rCanvas.width = bCanvas.width = size;
  rCanvas.height = bCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = fbm2D((x / size) * 12, (y / size) * 12, 3);
      const chip = hash2d(x * 2.3, y * 2.9);
      const bump = Math.round((n * 0.65 + chip * 0.35) * 255);
      const rough = Math.round(192 + n * 52);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = makeLinearTex(rCanvas, 4, 4);
  const bumpMap = makeLinearTex(bCanvas, 4, 4);
  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

// Brushed micro-grain metal map for roll cage, steel trim & painted body flake
export function createMetalPbrMaps(): PbrMapPair {
  const size = 128;
  const rCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  rCanvas.width = bCanvas.width = size;
  rCanvas.height = bCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const streak = smoothNoise2d((x / size) * 4, (y / size) * 42);
      const flake = hash2d(x, y);
      const bVal = Math.round((streak * 0.72 + flake * 0.28) * 255);
      const rVal = Math.round(72 + streak * 64 + flake * 18);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const roughnessMap = makeLinearTex(rCanvas, 2, 2);
  const bumpMap = makeLinearTex(bCanvas, 2, 2);
  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

// Seamless tileable animated ripple normal map for coastal water & Deccan lake
export function createWaterNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const heights = new Float32Array(size * size);

  // Tileable multi-directional sine harmonic wave field (exact periodic wrap across 0..2*PI!)
  const waves = [
    { kx: 2, ky: 1, a: 0.42, p: 0.3 },
    { kx: -1, ky: 3, a: 0.32, p: 1.4 },
    { kx: 4, ky: -3, a: 0.2, p: 2.1 },
    { kx: -5, ky: -4, a: 0.14, p: 0.7 },
    { kx: 7, ky: 6, a: 0.08, p: 3.8 },
    { kx: -9, ky: 7, a: 0.05, p: 5.1 },
  ];

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      let h = 0;
      for (const w of waves) {
        h += Math.sin(u * w.kx + v * w.ky + w.p) * w.a;
      }
      heights[y * size + x] = h;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const strength = 2.6;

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

  return makeLinearTex(canvas, 1, 1);
}
