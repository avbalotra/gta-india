import { getActiveCity } from './ActiveCity';
import { hash2 } from './Biomes';
import {
  FOOTPATH_WIDTH,
  KERB_WIDTH,
  ROAD_SURFACE_LIFT,
  SHOWCASE_EDGE,
  SHOWCASE_LENGTH,
  SPEED_BREAKERS,
  isClearOfRoadGraph,
  sampleEdgeAt,
} from './RoadGraph';

export interface StreetBuildingPlot {
  id: string;
  side: -1 | 1;
  uCenter: number;
  vCenter: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  floors: number;
  height: number;
  wallColor: string;
  trimColor: string;
  shopIdx: number;
  shutterOpen: number;
  hasBalcony: boolean;
}

export interface CompoundPlot {
  id: string;
  side: -1 | 1;
  uCenter: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  societyIdx: number;
  wallColor: string;
  towerHeight: number;
  towerColor: string;
}

export interface ChaiStallPlot {
  id: string;
  side: -1 | 1;
  x: number;
  y: number;
  z: number;
  rotY: number;
  titleMr: string;
  titleEn: string;
  awningColor: string;
}

export interface BusStopPlot {
  id: string;
  side: -1 | 1;
  x: number;
  y: number;
  z: number;
  rotY: number;
  headerLocal: string;
  routeEn: string;
  roofColor: string;
}

export interface UtilityPolePlot {
  id: string;
  side: -1 | 1;
  u: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hasTransformer: boolean;
  topY: number;
}

export interface InstancedBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  rotX?: number;
  rotZ?: number;
  color: string;
}

export interface ShowcaseStreetLayout {
  cityId: string;
  buildings: StreetBuildingPlot[];
  compounds: CompoundPlot[];
  chaiStalls: ChaiStallPlot[];
  busStops: BusStopPlot[];
  poles: UtilityPolePlot[];
  streetSigns: { x: number; y: number; z: number; rotY: number }[];
  sbSigns: { x: number; y: number; z: number; rotY: number }[];
  acUnits: InstancedBox[];
  waterTanks: InstancedBox[];
  chajjas: InstancedBox[];
  windows: InstancedBox[];
  balconyRails: InstancedBox[];
  solarPanels: InstancedBox[];
  stools: InstancedBox[];
  bollards: InstancedBox[];
  scooters: InstancedBox[];
  scooterSeats: InstancedBox[];
  treeTrunks: InstancedBox[];
  treeCanopies: InstancedBox[];
  bougainvillea: InstancedBox[];
  flowerPots: InstancedBox[];
  wireSegments: number[];
}

function uvToWorld(u: number, v: number) {
  const s = sampleEdgeAt(SHOWCASE_EDGE, u);
  const rx = -s.tz;
  const rz = s.tx;
  return { x: s.x + rx * v, y: s.y + ROAD_SURFACE_LIFT, z: s.z + rz * v, tx: s.tx, tz: s.tz, rx, rz, halfWidth: s.halfWidth };
}

function pDir(u: number, dv: number) {
  const s = sampleEdgeAt(SHOWCASE_EDGE, u);
  return { tx: -s.tz * dv, tz: s.tx * dv };
}

const layoutCache = new Map<string, ShowcaseStreetLayout>();

export function getShowcaseStreetLayout(): ShowcaseStreetLayout {
  const city = getActiveCity();
  const cached = layoutCache.get(city.id);
  if (cached) return cached;

  const kit = city.buildingKit;
  const props = city.props;

  const buildings: StreetBuildingPlot[] = [];
  const compounds: CompoundPlot[] = [];
  const chaiStalls: ChaiStallPlot[] = [];
  const busStops: BusStopPlot[] = [];
  const poles: UtilityPolePlot[] = [];
  const streetSigns: { x: number; y: number; z: number; rotY: number }[] = [];
  const sbSigns: { x: number; y: number; z: number; rotY: number }[] = [];

  const acUnits: InstancedBox[] = [];
  const waterTanks: InstancedBox[] = [];
  const chajjas: InstancedBox[] = [];
  const windows: InstancedBox[] = [];
  const balconyRails: InstancedBox[] = [];
  const solarPanels: InstancedBox[] = [];
  const stools: InstancedBox[] = [];
  const bollards: InstancedBox[] = [];
  const scooters: InstancedBox[] = [];
  const scooterSeats: InstancedBox[] = [];
  const treeTrunks: InstancedBox[] = [];
  const treeCanopies: InstancedBox[] = [];
  const bougainvillea: InstancedBox[] = [];
  const flowerPots: InstancedBox[] = [];
  const wireSegments: number[] = [];

  const hw = SHOWCASE_EDGE.halfWidth;
  const kerbOuter = hw + KERB_WIDTH;
  const footpathOuter = kerbOuter + FOOTPATH_WIDTH;
  const plotFrontV = footpathOuter + 0.35;

  // 1. Utility poles at fixed offset from kerb + optional sagging catenary wires
  const poleOffset = kerbOuter + kit.poleOffsetFromKerb;
  const leftPoles: UtilityPolePlot[] = [];
  const rightPoles: UtilityPolePlot[] = [];

  for (let u = 8, pi = 0; u <= SHOWCASE_LENGTH - 8; u += kit.poleSpacing, pi++) {
    for (const side of [-1, 1] as const) {
      const p = uvToWorld(u, side * poleOffset);
      if (!isClearOfRoadGraph(p.x, p.z, 0.14, 0.05)) continue;
      const pole: UtilityPolePlot = {
        id: `pole_${city.id}_${side}_${pi}`,
        side,
        u,
        x: p.x,
        y: p.y + 0.15,
        z: p.z,
        rotY: Math.atan2(p.tx, p.tz),
        hasTransformer: props.hasOverheadWires && side === 1 && pi === 3,
        topY: p.y + 7.6,
      };
      poles.push(pole);
      if (side < 0) leftPoles.push(pole);
      else rightPoles.push(pole);
    }
  }

  if (props.hasOverheadWires) {
    const addCatenary = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number, segs = 7) => {
      let px = ax, py = ay, pz = az;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const nx = ax + (bx - ax) * t;
        const nz = az + (bz - az) * t;
        const ny = ay + (by - ay) * t - 4 * sag * t * (1 - t);
        wireSegments.push(px, py, pz, nx, ny, nz);
        px = nx; py = ny; pz = nz;
      }
    };
    for (const row of [leftPoles, rightPoles]) {
      for (let i = 0; i < row.length - 1; i++) {
        const a = row[i], b = row[i + 1];
        const ax = Math.cos(a.rotY), az = -Math.sin(a.rotY);
        for (const off of [-0.6, 0, 0.6]) {
          addCatenary(a.x + ax * off, a.topY - 0.15, a.z + az * off, b.x + ax * off, b.topY - 0.15, b.z + az * off, 0.55 + Math.abs(off) * 0.12);
        }
        addCatenary(a.x, a.topY - 1.55, a.z, b.x, b.topY - 1.55, b.z, 0.92, 8);
        addCatenary(a.x + ax * 0.25, a.topY - 1.8, a.z + az * 0.25, b.x - ax * 0.15, b.topY - 1.9, b.z - az * 0.15, 1.12, 8);
      }
    }
    for (let i = 1; i < Math.min(leftPoles.length, rightPoles.length) - 1; i += 3) {
      const lp = leftPoles[i], rp = rightPoles[i];
      addCatenary(lp.x, lp.topY - 0.35, lp.z, rp.x, rp.topY - 0.55, rp.z, 0.72, 8);
      addCatenary(lp.x, lp.topY - 1.65, lp.z, rp.x, rp.topY - 1.85, rp.z, 0.98, 8);
    }
  }

  // 2. Street signs & speed-breaker warning signs
  for (const u of [6, SHOWCASE_LENGTH - 8]) {
    if (u <= 2 || u >= SHOWCASE_LENGTH - 2) continue;
    const p = uvToWorld(u, -(kerbOuter + 0.5));
    if (isClearOfRoadGraph(p.x, p.z, 0.2, 0.05)) {
      streetSigns.push({ x: p.x, y: p.y + 0.15, z: p.z, rotY: Math.atan2(-p.tx, -p.tz) });
    }
  }
  for (const sb of SPEED_BREAKERS) {
    const uWarn = Math.max(4, sb.u - 4);
    for (const side of [-1, 1] as const) {
      const p = uvToWorld(uWarn, side * (kerbOuter + 0.55));
      if (isClearOfRoadGraph(p.x, p.z, 0.16, 0.05)) {
        sbSigns.push({ x: p.x, y: p.y + 0.15, z: p.z, rotY: Math.atan2(-p.tx, -p.tz) });
      }
    }
  }

  // 3. Bus stops from CityPack
  kit.busStops.forEach((bs, i) => {
    if (bs.u >= SHOWCASE_LENGTH - 6) return;
    const p = uvToWorld(bs.u, bs.side * (footpathOuter - 1.15));
    busStops.push({
      id: `bus_${city.id}_${i}`,
      side: bs.side,
      x: p.x,
      y: p.y + 0.15,
      z: p.z,
      rotY: Math.atan2(-bs.side * p.rx, -bs.side * p.rz),
      headerLocal: bs.headerLocal,
      routeEn: bs.routeEn,
      roofColor: bs.roofColor,
    });
    for (const du of [-2.8, 2.8]) {
      const bp = uvToWorld(bs.u + du, bs.side * (kerbOuter + 0.42));
      bollards.push({ x: bp.x, y: bp.y + 0.58, z: bp.z, sx: 0.14, sy: 0.86, sz: 0.14, rotY: 0, color: props.bollardColor });
    }
  });

  // 4. Chai stalls from CityPack
  kit.chaiStalls.forEach((cs, i) => {
    if (cs.u >= SHOWCASE_LENGTH - 6) return;
    const p = uvToWorld(cs.u, cs.side * (footpathOuter + 1.15));
    chaiStalls.push({
      id: `chai_${city.id}_${i}`,
      side: cs.side,
      x: p.x,
      y: p.y + 0.15,
      z: p.z,
      rotY: Math.atan2(-cs.side * p.rx, -cs.side * p.rz),
      titleMr: cs.mr,
      titleEn: cs.en,
      awningColor: cs.awningColor,
    });
    for (let k = -1; k <= 1; k++) {
      const sp = uvToWorld(cs.u + k * 0.95, cs.side * (footpathOuter - 0.15));
      stools.push({ x: sp.x, y: sp.y + 0.42, z: sp.z, sx: 0.36, sy: 0.46, sz: 0.36, rotY: k * 0.4, color: props.stoolColors[(i + k + 3) % props.stoolColors.length] });
    }
  });

  // 5. Building & compound frontage bands from CityPack
  let shopCursor = 0;
  for (const sideKey of kit.frontSides) {
    const side: -1 | 1 = sideKey === 'left' ? -1 : 1;
    const bands = sideKey === 'left' ? kit.leftBands : kit.rightBands;
    for (let bi = 0; bi < bands.length; bi++) {
      const band = bands[bi];
      if (band.u0 >= SHOWCASE_LENGTH - 4) continue;
      const u1 = Math.min(band.u1, SHOWCASE_LENGTH - 2);
      const uCenter = (band.u0 + u1) * 0.5;
      const width = u1 - band.u0 - 0.6;
      if (width < 4) continue;
      const seed = hash2(bi * 17 + side * 31, 73);

      if (band.type === 'chai_gap') {
        const bp = uvToWorld(uCenter, side * (footpathOuter + 3.4));
        bougainvillea.push({ x: bp.x - pDir(uCenter, -2.5).tx, y: bp.y + 1.4, z: bp.z - pDir(uCenter, -2.5).tz, sx: 1.4, sy: 1.1, sz: 1.3, rotY: seed * 5, color: kit.bougainvilleaColors[0] });
        continue;
      }

      if (band.type === 'compound') {
        const depth = 16;
        const p = uvToWorld(uCenter, side * (plotFrontV + 0.1));
        const rotY = Math.atan2(-side * p.rx, -side * p.rz);
        const socIdx = bi % Math.max(1, kit.societies.length);
        compounds.push({
          id: `comp_${city.id}_${side}_${bi}`,
          side,
          uCenter,
          x: p.x,
          y: p.y + 0.05,
          z: p.z,
          rotY,
          width,
          depth,
          societyIdx: socIdx,
          wallColor: kit.wallPalette[bi % kit.wallPalette.length],
          towerHeight: 12.6 + (bi % 2) * 3.0,
          towerColor: kit.wallPalette[(bi + 2) % kit.wallPalette.length],
        });
        for (const du of [-width * 0.36, width * 0.36]) {
          const bp = uvToWorld(uCenter + du, side * (plotFrontV + 0.9));
          bougainvillea.push({ x: bp.x, y: bp.y + 2.15, z: bp.z, sx: 1.75, sy: 1.25, sz: 1.5, rotY: seed * 4 + du, color: kit.bougainvilleaColors[du < 0 ? 0 : kit.bougainvilleaColors.length - 1] });
        }
        const tp = uvToWorld(uCenter + (side === -1 ? -4.5 : 4.5), side * (plotFrontV + 4.4));
        treeTrunks.push({ x: tp.x, y: tp.y + 3.0, z: tp.z, sx: 0.48, sy: 6.2, sz: 0.48, rotY: seed, color: '#5c4636' });
        treeCanopies.push({ x: tp.x, y: tp.y + 7.2, z: tp.z, sx: 5.4, sy: 3.1, sz: 5.4, rotY: seed * 6, color: side === -1 ? kit.treeColors.accent : kit.treeColors.primary });
        continue;
      }

      const depth = 12.5 + seed * 3.0;
      const floors = kit.defaultFloorsMin + Math.floor(seed * kit.defaultFloorsRange);
      const height = 4.1 + (floors - 1) * 3.15;
      const vCenter = plotFrontV + depth * 0.5;
      const p = uvToWorld(uCenter, side * vCenter);
      const rotY = Math.atan2(-side * p.rx, -side * p.rz);
      const wallColor = kit.wallPalette[(shopCursor + (side > 0 ? 3 : 0)) % kit.wallPalette.length];
      const trimColor = kit.trimPalette[shopCursor % kit.trimPalette.length];
      const shopIdx = shopCursor % kit.shops.length;
      const hasBalcony = seed > 0.32;

      buildings.push({
        id: `bldg_${city.id}_${side}_${bi}`,
        side,
        uCenter,
        vCenter,
        x: p.x,
        y: p.y + 0.05,
        z: p.z,
        rotY,
        width,
        depth,
        floors,
        height,
        wallColor,
        trimColor,
        shopIdx,
        shutterOpen: shopCursor % 5 === 0 ? 0.15 : shopCursor % 3 === 0 ? 0.6 : 0.92,
        hasBalcony,
      });

      const frontDist = depth * 0.5;
      const fNx = -side * p.rx, fNz = -side * p.rz;
      const fxBase = p.x + fNx * frontDist, fzBase = p.z + fNz * frontDist;
      const bays = Math.max(2, Math.floor(width / 3.9));

      for (let fl = 1; fl < floors; fl++) {
        const fy = p.y + 4.1 + (fl - 1) * 3.15 + 1.45;
        for (let kb = 0; kb < bays; kb++) {
          const along = -width * 0.5 + ((kb + 0.5) / bays) * width;
          const wx = fxBase + p.tx * along + fNx * 0.08;
          const wz = fzBase + p.tz * along + fNz * 0.08;
          windows.push({ x: wx, y: fy, z: wz, sx: 1.55, sy: 1.35, sz: 0.12, rotY, color: '#243447' });
          chajjas.push({ x: wx + fNx * 0.28, y: fy + 0.78, z: wz + fNz * 0.28, sx: 1.95, sy: 0.16, sz: 0.62, rotY, color: trimColor });
        }
        if (hasBalcony) {
          const bx = fxBase + fNx * 0.55, bz = fzBase + fNz * 0.55;
          balconyRails.push({ x: bx, y: fy - 0.55, z: bz, sx: Math.min(width - 1.6, 5.2), sy: 0.88, sz: 0.96, rotY, color: '#334155' });
          if ((fl + bi) % 2 === 0) {
            flowerPots.push({ x: bx + p.tx * 1.4, y: fy - 0.15, z: bz + p.tz * 1.4, sx: 0.36, sy: 0.34, sz: 0.36, rotY: 0, color: '#c25934' });
          }
        }
        if ((fl + shopCursor) % 2 === 0) {
          acUnits.push({ x: fxBase + p.tx * (width * 0.34) + fNx * 0.28, y: fy - 0.45, z: fzBase + p.tz * (width * 0.34) + fNz * 0.28, sx: 0.82, sy: 0.56, sz: 0.38, rotY, color: '#e2e8f0' });
        }
      }

      const roofY = p.y + height + 0.05;
      if (props.hasWaterTanks) {
        const tankCount = seed > 0.45 ? 2 : 1;
        for (let tk = 0; tk < tankCount; tk++) {
          const offU = (tk === 0 ? -1 : 1) * Math.min(2.2, width * 0.22);
          waterTanks.push({ x: p.x + p.tx * offU - fNx * (depth * 0.15), y: roofY + 1.15, z: p.z + p.tz * offU - fNz * (depth * 0.15), sx: 0.65, sy: 1.4, sz: 0.65, rotY: 0, color: '#1a1d22' });
        }
      }
      if (props.hasSolarPanels && seed > 0.55) {
        solarPanels.push({ x: p.x + p.tx * (width * 0.2) + fNx * 0.8, y: roofY + 0.72, z: p.z + p.tz * (width * 0.2) + fNz * 0.8, sx: 2.3, sy: 0.1, sz: 1.45, rotY, rotX: 0.36, color: '#1e3a8a' });
      }
      if (props.hasScooters && seed > 0.28 && bi !== 2) {
        const count = seed > 0.72 ? 2 : 1;
        for (let sc = 0; sc < count; sc++) {
          const sp = uvToWorld(uCenter + (sc === 0 ? -1.4 : 1.1), side * (footpathOuter - 0.52));
          if (isClearOfRoadGraph(sp.x, sp.z, 0.9, 0.1)) {
            const sCol = props.scooterColors[(shopCursor + sc) % props.scooterColors.length];
            const sRot = rotY + (sc === 0 ? 0.5 : -0.4);
            scooters.push({ x: sp.x, y: sp.y + 0.66, z: sp.z, sx: 0.62, sy: 0.82, sz: 1.65, rotY: sRot, color: sCol });
            scooterSeats.push({ x: sp.x, y: sp.y + 0.88, z: sp.z, sx: 0.52, sy: 0.22, sz: 0.78, rotY: sRot, color: '#111827' });
          }
        }
      }
      shopCursor++;
    }
  }

  // 6. Shade trees from CityPack
  kit.treeSpots.forEach((ts, i) => {
    if (ts.u >= SHOWCASE_LENGTH - 4) return;
    const tp = uvToWorld(ts.u, ts.side * (kerbOuter + 1.05));
    if (!isClearOfRoadGraph(tp.x, tp.z, 0.45, 0.1)) return;
    const sc = 0.9 + hash2(i, 44) * 0.28;
    const lean = -ts.side * 0.16;
    treeTrunks.push({ x: tp.x, y: tp.y + 3.0 * sc, z: tp.z, sx: 0.46 * sc, sy: 6.2 * sc, sz: 0.46 * sc, rotY: 0, rotZ: lean, color: '#5b4333' });
    treeCanopies.push({ x: tp.x - ts.side * tp.rx * 1.15, y: tp.y + 6.9 * sc, z: tp.z - ts.side * tp.rz * 1.15, sx: 4.8 * sc, sy: 2.55 * sc, sz: 4.8 * sc, rotY: i * 1.2, color: ts.accent ? kit.treeColors.accent : kit.treeColors.primary });
    treeCanopies.push({ x: tp.x + tp.tx * 2.1, y: tp.y + 6.2 * sc, z: tp.z + tp.tz * 2.1, sx: 3.3 * sc, sy: 2.0 * sc, sz: 3.3 * sc, rotY: i * 2.1, color: kit.treeColors.secondary });
  });

  const built: ShowcaseStreetLayout = {
    cityId: city.id,
    buildings,
    compounds,
    chaiStalls,
    busStops,
    poles,
    streetSigns,
    sbSigns,
    acUnits,
    waterTanks,
    chajjas,
    windows,
    balconyRails,
    solarPanels,
    stools,
    bollards,
    scooters,
    scooterSeats,
    treeTrunks,
    treeCanopies,
    bougainvillea,
    flowerPots,
    wireSegments,
  };
  layoutCache.set(city.id, built);
  return built;
}
