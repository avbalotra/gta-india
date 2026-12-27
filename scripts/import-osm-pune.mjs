import fs from 'node:fs';
import path from 'node:path';

// Reproducible importer converting a ~1 km² OpenStreetMap Overpass extract of Pune
// (Deccan Gymkhana / Fergusson College Road area) into src/world/data/puneOsmGraph.json.
// Usage:
//   node scripts/import-osm-pune.mjs            (reads /tmp/pune_osm_raw.json)
//   node scripts/import-osm-pune.mjs --fetch    (re-downloads from Overpass API first)

const BBOX = {
  minLat: 18.5165,
  maxLat: 18.5255,
  minLon: 73.8365,
  maxLon: 73.8460,
};
const MID_LAT = (BBOX.minLat + BBOX.maxLat) / 2;
const MID_LON = (BBOX.minLon + BBOX.maxLon) / 2;
const M_PER_LAT = 111132.92;
const M_PER_LON = 111412.84 * Math.cos((MID_LAT * Math.PI) / 180);
const HALF_EXTENT = 510; // clip softly to ~1 km x 1 km district footprint

const ALLOWED_HIGHWAYS = new Set([
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'unclassified',
  'living_street',
]);

// +X = East, -Z = North (matches game world convention where heading 0 faces -Z)
function project(lat, lon) {
  return [
    +((lon - MID_LON) * M_PER_LON).toFixed(2),
    +(-(lat - MID_LAT) * M_PER_LAT).toFixed(2),
  ];
}

function insideDistrict(x, z) {
  return Math.abs(x) <= HALF_EXTENT && Math.abs(z) <= HALF_EXTENT;
}

function parseLanes(tag) {
  const n = Number(tag);
  return Number.isFinite(n) && n >= 1 && n <= 6 ? Math.round(n) : null;
}

function roadDefaults(hw, oneway, lanesTag) {
  const parsedLanes = parseLanes(lanesTag);
  if (hw === 'primary' || hw === 'secondary') {
    const total = parsedLanes ? Math.min(4, Math.max(2, parsedLanes)) : oneway ? 2 : 2;
    return oneway
      ? { kind: 'arterial', lanesForward: Math.min(3, total), lanesBackward: 0, laneWidth: 3.9, speedLimitKmh: 50 }
      : { kind: 'arterial', lanesForward: Math.max(1, Math.floor(total / 2)), lanesBackward: Math.max(1, Math.ceil(total / 2)), laneWidth: 3.6, speedLimitKmh: 50 };
  }
  if (hw === 'tertiary') {
    if (oneway) {
      return { kind: 'collector', lanesForward: parsedLanes ? Math.min(2, parsedLanes) : 2, lanesBackward: 0, laneWidth: 3.5, speedLimitKmh: 40 };
    }
    return { kind: 'collector', lanesForward: 1, lanesBackward: 1, laneWidth: 3.5, speedLimitKmh: 40 };
  }
  // residential / unclassified / living_street
  if (oneway) {
    return { kind: 'street', lanesForward: 1, lanesBackward: 0, laneWidth: 4.2, speedLimitKmh: 30 };
  }
  return { kind: 'street', lanesForward: 1, lanesBackward: 1, laneWidth: 2.9, speedLimitKmh: 30 };
}

async function loadRawData(rawPath) {
  if (process.argv.includes('--fetch') || !fs.existsSync(rawPath)) {
    const query = `[out:json][timeout:25];way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street)$"](${BBOX.minLat},${BBOX.minLon},${BBOX.maxLat},${BBOX.maxLon});out geom;`;
    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'IndiaRoamGame/1.0 (https://github.com/local/pune-district)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`Overpass fetch failed: HTTP ${res.status}`);
    const text = await res.text();
    fs.writeFileSync(rawPath, text);
    return JSON.parse(text);
  }
  return JSON.parse(fs.readFileSync(rawPath, 'utf8'));
}

function buildGraph(raw) {
  // Exclude river bridge & service ways so the playable square is dry urban Pune streets
  const ways = raw.elements.filter((el) => {
    if (el.type !== 'way' || !el.geometry || !el.nodes || el.nodes.length < 2) return false;
    const hw = el.tags?.highway;
    if (!ALLOWED_HIGHWAYS.has(hw)) return false;
    if (el.tags?.bridge === 'yes' && (el.tags?.name || '').toLowerCase().includes('bridge')) return false;
    return true;
  });

  // Count how many times each OSM node appears across ways (degree >= 2 = split point)
  const nodeUsage = new Map();
  const nodeCoord = new Map();
  for (const w of ways) {
    for (let i = 0; i < w.nodes.length; i++) {
      const nid = w.nodes[i];
      nodeUsage.set(nid, (nodeUsage.get(nid) || 0) + 1);
      if (!nodeCoord.has(nid)) {
        nodeCoord.set(nid, project(w.geometry[i].lat, w.geometry[i].lon));
      }
    }
  }

  // Split every way at shared intersection nodes & trim out-of-district tails
  const rawEdges = [];
  let edgeSeq = 1;
  for (const w of ways) {
    const owTag = w.tags?.oneway;
    const isRev = owTag === '-1';
    const oneway = owTag === 'yes' || owTag === '1' || owTag === 'true' || isRev;
    const name = w.tags?.name || (w.tags?.highway === 'tertiary' ? 'Deccan Link Rd' : 'Deccan Lane');
    const defaults = roadDefaults(w.tags.highway, oneway, w.tags?.lanes);

    let startIdx = 0;
    for (let i = 1; i < w.nodes.length; i++) {
      const nid = w.nodes[i];
      const isSplit = nodeUsage.get(nid) >= 2 || i === w.nodes.length - 1;
      if (!isSplit) continue;

      let sliceIds = w.nodes.slice(startIdx, i + 1);
      let slicePts = sliceIds.map((id) => nodeCoord.get(id));
      startIdx = i;

      // Skip segment if outside 1 km² district box (keep segments that have at least one endpoint inside or both close)
      const [p0, p1] = [slicePts[0], slicePts[slicePts.length - 1]];
      if (!insideDistrict(p0[0], p0[1]) && !insideDistrict(p1[0], p1[1])) continue;
      if (sliceIds[0] === sliceIds[sliceIds.length - 1]) continue;

      if (isRev) {
        sliceIds = sliceIds.reverse();
        slicePts = slicePts.reverse();
      }

      // Compute polyline length
      let len = 0;
      for (let k = 1; k < slicePts.length; k++) {
        len += Math.hypot(slicePts[k][0] - slicePts[k - 1][0], slicePts[k][1] - slicePts[k - 1][1]);
      }
      if (len < 1.5) continue;

      rawEdges.push({
        id: `osm_${edgeSeq++}`,
        osmWayId: w.id,
        name,
        fromOsm: sliceIds[0],
        toOsm: sliceIds[sliceIds.length - 1],
        direction: oneway ? 'one_way' : 'two_way',
        ...defaults,
        points: slicePts,
        len,
      });
    }
  }

  // Filter to nodes actually referenced, then merge nodes closer than 2.0m to eliminate micro-slivers
  const usedOsmIds = new Set();
  for (const e of rawEdges) {
    usedOsmIds.add(e.fromOsm);
    usedOsmIds.add(e.toOsm);
  }
  const osmIds = [...usedOsmIds];
  const parent = new Map();
  for (const id of osmIds) parent.set(id, id);
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (let i = 0; i < osmIds.length; i++) {
    const a = nodeCoord.get(osmIds[i]);
    for (let j = i + 1; j < osmIds.length; j++) {
      const b = nodeCoord.get(osmIds[j]);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 4.5) union(osmIds[i], osmIds[j]);
    }
  }

  // Average merged node positions
  const clusterAcc = new Map();
  for (const id of osmIds) {
    const root = find(id);
    const [x, z] = nodeCoord.get(id);
    const cur = clusterAcc.get(root) || { sx: 0, sz: 0, c: 0 };
    cur.sx += x;
    cur.sz += z;
    cur.c += 1;
    clusterAcc.set(root, cur);
  }

  const rootToNodeId = new Map();
  const nodePos = new Map();
  let nSeq = 1;
  for (const [root, acc] of clusterAcc.entries()) {
    const nid = `N${nSeq++}`;
    rootToNodeId.set(root, nid);
    nodePos.set(nid, [+(acc.sx / acc.c).toFixed(2), +(acc.sz / acc.c).toFixed(2)]);
  }

  // Remap edges & deduplicate identical parallel node pairs (keep wider/named edge)
  const deduped = new Map();
  const remapped = [];
  for (const e of rawEdges) {
    const from = rootToNodeId.get(find(e.fromOsm));
    const to = rootToNodeId.get(find(e.toOsm));
    if (from === to) continue;
    const fp = nodePos.get(from);
    const tp = nodePos.get(to);
    const pts = [fp, ...e.points.slice(1, -1), tp];
    let len = 0;
    for (let k = 1; k < pts.length; k++) {
      len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    }
    if (len < 12) continue;

    // Avoid duplicate overlapping segments between exact same node pair
    const pairKey = from < to ? `${from}|${to}` : `${to}|${from}`;
    const existing = deduped.get(pairKey);
    if (existing) {
      // Only keep both if their midpoints diverge strongly (curved alternate street)
      const em = existing.points[Math.floor(existing.points.length / 2)];
      const nm = pts[Math.floor(pts.length / 2)];
      if (Math.hypot(em[0] - nm[0], em[1] - nm[1]) < 8) continue;
    } else {
      deduped.set(pairKey, { points: pts });
    }

    remapped.push({
      id: e.id,
      osmWayId: e.osmWayId,
      name: e.name,
      from,
      to,
      kind: e.kind,
      direction: e.direction,
      lanesForward: e.lanesForward,
      lanesBackward: e.lanesBackward,
      laneWidth: e.laneWidth,
      speedLimitKmh: e.speedLimitKmh,
      points: pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]),
    });
  }

  // Keep largest undirected connected component so every street is reachable
  const adj = new Map();
  for (const e of remapped) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push(e.to);
    adj.get(e.to).push(e.from);
  }
  const visited = new Set();
  let bestComp = new Set();
  for (const nid of adj.keys()) {
    if (visited.has(nid)) continue;
    const comp = new Set();
    const q = [nid];
    visited.add(nid);
    comp.add(nid);
    while (q.length) {
      const cur = q.shift();
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          comp.add(nxt);
          q.push(nxt);
        }
      }
    }
    if (comp.size > bestComp.size) bestComp = comp;
  }

  const finalEdges = remapped.filter((e) => bestComp.has(e.from) && bestComp.has(e.to));
  const finalNodes = [...bestComp].map((id) => {
    const [x, z] = nodePos.get(id);
    return { id, x, z, kind: 'junction' };
  });

  // Find the iconic ~187m straight FC Road edge (Gopal Krushna Gokhale Path near center)
  let showcaseEdge = null;
  let bestScore = Infinity;
  for (const e of finalEdges) {
    if (e.name !== 'Gopal Krushna Gokhale Path') continue;
    let len = 0;
    for (let k = 1; k < e.points.length; k++) {
      len += Math.hypot(e.points[k][0] - e.points[k - 1][0], e.points[k][1] - e.points[k - 1][1]);
    }
    const mid = e.points[Math.floor(e.points.length / 2)];
    const score = Math.abs(len - 190) + Math.hypot(mid[0], mid[1] + 90) * 0.4;
    if (score < bestScore) {
      bestScore = score;
      showcaseEdge = { ...e, len: +len.toFixed(1) };
    }
  }

  return {
    source: '© OpenStreetMap contributors',
    license: 'ODbL',
    attributionUrl: 'https://www.openstreetmap.org/copyright',
    areaName: 'Deccan Gymkhana, Pune',
    timestamp: raw.osm3s?.timestamp_osm_base || null,
    bbox: BBOX,
    center: { lat: MID_LAT, lon: MID_LON },
    sizeMeters: [
      Math.round((BBOX.maxLon - BBOX.minLon) * M_PER_LON),
      Math.round((BBOX.maxLat - BBOX.minLat) * M_PER_LAT),
    ],
    showcaseEdgeId: showcaseEdge?.id || finalEdges[0]?.id,
    nodes: finalNodes,
    edges: finalEdges,
    _showcaseSummary: showcaseEdge,
  };
}

async function main() {
  const rawPath = '/tmp/pune_osm_raw.json';
  const outPath = path.resolve(process.cwd(), 'src/world/data/puneOsmGraph.json');
  const raw = await loadRawData(rawPath);
  const graph = buildGraph(raw);
  const summary = graph._showcaseSummary;
  delete graph._showcaseSummary;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(graph, null, 2));

  console.log(`Wrote ${outPath}`);
  console.log(`District: ${graph.areaName} (${graph.sizeMeters[0]}m x ${graph.sizeMeters[1]}m)`);
  console.log(`Nodes: ${graph.nodes.length}, Edges: ${graph.edges.length}`);
  console.log(
    `Showcase edge: ${summary?.id} "${summary?.name}" (${summary?.len}m, ${summary?.direction}, lanes=${summary?.lanesForward}/${summary?.lanesBackward}, way=${summary?.osmWayId})`
  );
  console.log(`  from ${JSON.stringify(summary?.points[0])} -> to ${JSON.stringify(summary?.points[summary.points.length - 1])}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
