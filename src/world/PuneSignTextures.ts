import * as THREE from 'three';
import type { ShopSignSpec } from '../cities/CityPack';

export type { ShopSignSpec };

function configureTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

export function createShopSignTexture(spec: ShopSignSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, 512, 144);

  // Subtle painted frame & weather wear
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 128);

  // Devanagari Marathi title (authentic Pune signboard hierarchy)
  ctx.fillStyle = spec.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  ctx.fillText(spec.mr, 256, 48);

  ctx.font = 'bold 28px "Space Grotesk", sans-serif';
  ctx.fillText(spec.en, 256, 92);

  ctx.fillStyle = spec.accent;
  ctx.font = '600 15px "Space Grotesk", sans-serif';
  ctx.fillText(spec.sub, 256, 121);

  return configureTex(canvas);
}

export function createChaiSignTexture(titleMr: string, titleEn: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 384, 112);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 372, 100);

  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 38px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  ctx.fillText(titleMr, 192, 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px "Space Grotesk", sans-serif';
  ctx.fillText(titleEn, 192, 82);

  return configureTex(canvas);
}

export function createSocietyPlateTexture(mr: string, en: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f5f0e6';
  ctx.fillRect(0, 0, 384, 96);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 372, 84);

  ctx.fillStyle = '#1e293b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 32px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  ctx.fillText(mr, 192, 34);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 17px "Space Grotesk", sans-serif';
  ctx.fillText(en, 192, 68);

  return configureTex(canvas);
}

export function createBusStopBoardTexture(headerLocal: string, routeEn: string, bgColor = '#0c4a6e'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 112, 512, 16);

  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 32px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  ctx.fillText(headerLocal, 256, 48);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px "Space Grotesk", sans-serif';
  ctx.fillText(routeEn, 256, 86);

  return configureTex(canvas);
}

export function createStreetNameSignTexture(localText: string, enText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f6b3e';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif';
  ctx.fillText(localText, 256, 44);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 21px "Space Grotesk", sans-serif';
  ctx.fillText(enText, 256, 88);

  return configureTex(canvas);
}

export function createSpeedBreakerSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(128, 22);
  ctx.lineTo(234, 218);
  ctx.lineTo(22, 218);
  ctx.closePath();
  ctx.stroke();

  // Iconic double-bump pictogram
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.moveTo(64, 186);
  ctx.quadraticCurveTo(96, 122, 128, 186);
  ctx.quadraticCurveTo(160, 122, 192, 186);
  ctx.closePath();
  ctx.fill();

  return configureTex(canvas);
}

export function createSpeedBreakerStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1a1a1c';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#f5c518';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 28, 64);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 28, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = configureTex(canvas, 3, 1);
  return tex;
}

export function createShutterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b95a0';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = '#5c6672';
    ctx.fillRect(0, y, 128, 2);
    ctx.fillStyle = '#a4aeb8';
    ctx.fillRect(0, y + 2, 128, 2);
  }
  return configureTex(canvas);
}

export function createWeatheredPlasterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // White base multiplied by per-instance / per-material Pune facade tint
  ctx.fillStyle = '#f4f2ec';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle monsoon vertical damp streaks & plinth dust
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256;
    const w = 4 + Math.random() * 14;
    const h = 30 + Math.random() * 120;
    const g = ctx.createLinearGradient(x, 0, x, h);
    g.addColorStop(0, 'rgba(92, 82, 68, 0.14)');
    g.addColorStop(1, 'rgba(92, 82, 68, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, h);
  }
  const bottom = ctx.createLinearGradient(0, 190, 0, 256);
  bottom.addColorStop(0, 'rgba(84, 72, 58, 0)');
  bottom.addColorStop(1, 'rgba(84, 72, 58, 0.22)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 190, 256, 66);

  return configureTex(canvas);
}

export function createAwningStripeTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const w = 128 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w, 64);
  }
  return configureTex(canvas);
}
