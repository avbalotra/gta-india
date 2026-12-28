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

// Rich procedural Indian apartment facade texture for distant & secondary blocks
// White-neutral plaster base so InstancedMesh per-instance colors tint each block naturally!
export function createDistantFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base weathered plaster
  ctx.fillStyle = '#ece9e1';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal concrete slab bands & stucco grain
  for (let i = 0; i < 1800; i++) {
    const shade = 200 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade - 3}, ${shade - 8}, 0.25)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 2);
  }

  // Rooftop parapet coping band & drip shadow
  ctx.fillStyle = '#c8c2b8';
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillStyle = 'rgba(42, 38, 34, 0.32)';
  ctx.fillRect(0, 22, 512, 9);

  // 4 upper residential stories + 1 ground commercial/plinth level
  const floors = 4;
  const cols = 4;
  const padX = 24;
  const colW = (512 - padX * 2) / cols;
  const topY = 44;
  const floorH = 92;

  for (let fl = 0; fl < floors; fl++) {
    const fy = topY + fl * floorH;
    // Subtle floor slab band
    ctx.fillStyle = 'rgba(255, 252, 246, 0.35)';
    ctx.fillRect(0, fy + floorH - 12, 512, 5);
    ctx.fillStyle = 'rgba(62, 54, 46, 0.16)';
    ctx.fillRect(0, fy + floorH - 7, 512, 4);

    for (let c = 0; c < cols; c++) {
      const wx = padX + c * colW + 16;
      const wy = fy + 18;
      const ww = colW - 32;
      const wh = 44;

      // Projecting concrete chajja sunshade shadow above window
      ctx.fillStyle = 'rgba(35, 32, 28, 0.35)';
      ctx.fillRect(wx - 7, wy - 7, ww + 14, 11);
      ctx.fillStyle = '#d4cec3';
      ctx.fillRect(wx - 8, wy - 10, ww + 16, 6);

      // Recessed dark window pane with faint sky reflection & mullions
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      wg.addColorStop(0, '#1e3346');
      wg.addColorStop(0.55, '#2b475e');
      wg.addColorStop(1, '#182635');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);

      // Faint diagonal window reflection glint
      ctx.fillStyle = 'rgba(195, 224, 245, 0.14)';
      ctx.beginPath();
      ctx.moveTo(wx + 6, wy + 2);
      ctx.lineTo(wx + 24, wy + 2);
      ctx.lineTo(wx + 10, wy + wh - 2);
      ctx.lineTo(wx + 2, wy + wh - 2);
      ctx.closePath();
      ctx.fill();

      // Window frame & center mullion
      ctx.strokeStyle = '#d8d2c7';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.beginPath();
      ctx.moveTo(wx + ww * 0.5, wy);
      ctx.lineTo(wx + ww * 0.5, wy + wh);
      ctx.stroke();

      // Alternate balconies with iron grille railings
      if ((c + fl) % 2 === 0) {
        const bx = wx - 10;
        const bw = ww + 20;
        const by = wy + wh - 2;
        ctx.fillStyle = 'rgba(40, 36, 32, 0.25)';
        ctx.fillRect(bx, by + 16, bw, 6);
        ctx.fillStyle = '#cfc9be';
        ctx.fillRect(bx, by + 12, bw, 6);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 2, by - 4, bw - 4, 16);
        for (let rx = bx + 10; rx < bx + bw - 6; rx += 9) {
          ctx.beginPath();
          ctx.moveTo(rx, by - 4);
          ctx.lineTo(rx, by + 12);
          ctx.stroke();
        }
      }

      // Small outdoor AC condenser unit beside selected windows
      if ((c * 3 + fl) % 3 === 1) {
        const ax = wx + ww + 3;
        const ay = wy + wh - 18;
        ctx.fillStyle = 'rgba(30, 30, 30, 0.24)';
        ctx.fillRect(ax + 1, ay + 2, 16, 14);
        ctx.fillStyle = '#d8dee4';
        ctx.fillRect(ax, ay, 15, 13);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(ax + 5, ay + 6.5, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Ground-floor rolling shop shutters & awning edge
  const gy = 418;
  ctx.fillStyle = 'rgba(36, 32, 28, 0.28)';
  ctx.fillRect(0, gy - 6, 512, 8);
  for (let c = 0; c < cols; c++) {
    const sx = padX + c * colW + 10;
    const sw = colW - 20;
    ctx.fillStyle = '#7c8691';
    ctx.fillRect(sx, gy + 4, sw, 82);
    for (let y = gy + 10; y < gy + 84; y += 7) {
      ctx.fillStyle = '#535c66';
      ctx.fillRect(sx, y, sw, 2);
    }
  }

  // Monsoon damp vertical streaks & warm earth plinth grime
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * 512;
    const w = 3 + Math.random() * 14;
    const h = 40 + Math.random() * 180;
    const g = ctx.createLinearGradient(x, 0, x, h);
    g.addColorStop(0, 'rgba(72, 64, 52, 0.16)');
    g.addColorStop(1, 'rgba(72, 64, 52, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, h);
  }
  const grime = ctx.createLinearGradient(0, 415, 0, 512);
  grime.addColorStop(0, 'rgba(74, 62, 48, 0)');
  grime.addColorStop(1, 'rgba(66, 54, 40, 0.34)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 415, 512, 97);

  return configureTex(canvas);
}

// Alpha-tested organic neem/mango/gulmohar leaf cluster sprite (white-biased so instance colors tint richly!)
export function createLeafClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Subtle branching twig core inside the sprig
  ctx.strokeStyle = 'rgba(130, 120, 102, 0.85)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const cx = 128;
  const cy = 132;

  const drawLeaf = (x: number, y: number, ang: number, rx: number, ry: number, lum: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    // Crisp pointed oval leaf silhouette
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(0, -ry * 1.15, rx, 0);
    ctx.quadraticCurveTo(0, ry * 1.15, -rx, 0);
    ctx.closePath();

    const r = Math.min(255, Math.round(218 * lum));
    const g = Math.min(255, Math.round(232 * lum));
    const b = Math.min(255, Math.round(208 * lum));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 1)`;
    ctx.fill();

    // Subtle mid-vein highlight for leafy depth under ACES tone mapping
    ctx.strokeStyle = `rgba(${Math.min(255, r + 24)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 16)}, 0.55)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.72, 0);
    ctx.lineTo(rx * 0.65, 0);
    ctx.stroke();
    ctx.restore();
  };

  // Inner darker foliage body (keeps canopy plush with zero see-through holes in center)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (i % 3) * 0.25;
    const rad = 18 + (i % 4) * 14;
    const lx = cx + Math.cos(a) * rad;
    const ly = cy + Math.sin(a) * rad * 0.92;
    drawLeaf(lx, ly, a + (i % 2 === 0 ? 0.35 : -0.3), 26 + (i % 3) * 4, 15 + (i % 2) * 3, 0.72 + (i % 3) * 0.08);
  }

  // Mid layer twigs
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.15;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 62);
    ctx.stroke();
  }

  // Outer airy organic leaves breaking up the silhouette naturally
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + Math.sin(i * 2.1) * 0.18;
    const rad = 58 + (i % 3) * 14;
    const lx = cx + Math.cos(a) * rad;
    const ly = cy + Math.sin(a) * rad * 0.94;
    const lum = 0.88 + (i % 3) * 0.12 + (ly < cy ? 0.08 : -0.05);
    drawLeaf(lx, ly, a + Math.cos(i) * 0.35, 25 + (i % 2) * 6, 13 + (i % 3) * 2.2, lum);
  }

  // Sunlit crown leaf accents
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const lx = cx + Math.cos(a) * 28;
    const ly = cy - 10 + Math.sin(a) * 24;
    drawLeaf(lx, ly, a + 0.25, 22, 12, 1.06);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Soft feathered multi-lobe radial gradient sprite for billboarded dust & drift smoke
export function createSoftSmokeSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  const lobes = [
    { x: 64, y: 64, r: 54, a: 0.65 },
    { x: 50, y: 58, r: 38, a: 0.42 },
    { x: 78, y: 60, r: 36, a: 0.40 },
    { x: 64, y: 48, r: 34, a: 0.36 },
    { x: 62, y: 78, r: 32, a: 0.28 },
  ];
  for (const lb of lobes) {
    const g = ctx.createRadialGradient(lb.x, lb.y, 2, lb.x, lb.y, lb.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${lb.a})`);
    g.addColorStop(0.42, `rgba(248, 248, 248, ${lb.a * 0.55})`);
    g.addColorStop(0.75, `rgba(240, 240, 240, ${lb.a * 0.14})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
