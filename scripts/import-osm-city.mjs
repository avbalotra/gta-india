import fs from 'node:fs';
import path from 'node:path';

// Generic OpenStreetMap Overpass -> CityPack road graph importer.
// Adding a new city requires only a bbox + output path:
//   node scripts/import-osm-city.mjs --raw /tmp/mumbai_osm_raw.json --out src/cities/mumbai/mumbaiOsmGraph.json \
//     --name "Churchgate, Mumbai" --minLat 18.9260 --maxLat 18.9315 --minLon 72.8210 --maxLon 72.8270 --showcase "Dinshaw Wachha Road"

function arg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : fallback;
}

const minLat = Number(arg('--minLat'));
const maxLat = Number(arg('--maxLat'));
const minLon = Number(arg('--minLon'));
const maxLon = Number(arg('--maxLon'));
const areaName = arg('--name', 'Imported District');
const outFile = arg('--out');
const rawFile = arg('--raw');
const showcaseName = arg('--showcase', '');
const halfExtent = Number(arg('--halfExtent', '460'));

if (!outFile || !rawFile || !Number.isFinite(minLat)) {
  console.error('Missing required args: --raw --out --name --minLat --maxLat --minLon --maxLon');
  process.exit(1);
}

const midLat = (minLat + maxLat) / 2;
const midLon = (minLon + maxLon) / 2;
const mPerLat = 111132.92;
const mPerLon = 111412.84 * Math.cos((midLat * Math.PI) / 180);

const ALLOWED = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);

const project = (lat, lon) => [
  +((lon - midLon) * mPerLon).toFixed(2),
  +(-(lat - midLat) * mPerLat).toFixed(2),
];
const inside = (x, z) => Math.abs(x) <= halfExtent && Math.abs(z) <= halfExtent;

function parseLanes(tag) {
  const n = Number(tag);
  return Number.isFinite(n) && n >= 1 && n <= 6 ? Math.round(n) : null;
}

function roadDefaults(hw, oneway, lanesTag) {
  const parsed = parseLanes(lanesTag);
  if (hw === 'primary' || hw === 'secondary') {
    const total = parsed ? Math.min(4, Math.max(2, parsed)) : 2;
    return oneway
      ? { kind: 'arterial', lanesForward: Math.min(3, total), lanesBackward: 0, laneWidth: 3.7, speedLimitKmh: 55 }
      : { kind: 'arterial', lanesForward: Math.max(1, Math.floor(total / 2)), lanesBackward: Math.max(1, Math.ceil(total / 2)), laneWidth: 3.5, speedLimitKmh: 55 };
  }
  if (hw === 'tertiary') {
    return oneway
      ? { kind: 'collector', lanesForward: parsed ? Math.min(2, parsed) : 2, lanesBackward: 0, laneWidth: 3.5, speedLimitKmh: 45 }
      : { kind: 'collector', lanesForward: 1, lanesBackward: 1, laneWidth: 3.4, speedLimitKmh: 40 };
  }
  return oneway
    ? { kind: 'street', lanesForward: 1, lanesBackward: 0, laneWidth: 4.0, speedLimitKmh: 30 }
    : { kind: 'street', lanesForward: 1, lanesBackward: 1, laneWidth: 2.9, speedLimitKmh: 30 };
}

const raw = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
const ways = raw.elements.filter((el) => el.type === 'way' && el.geometry && el.nodes?.length >= 2 && ALLOWED.has(el.tags?.highway));

const usage = new Map();
const coords = new Map();
for (const w of ways) {
  for (let i = 0; i < w.nodes.length; i++) {
    const id = w.nodes[i];
    usage.set(id, (usage.get(id) || 0) + 1);
    if (!coords.has(id)) coords.set(id, project(w.geometry[i].lat, w.geometry[i].lon));
  }
}

const rawEdges = [];
let seq = 1;
for (const w of ways) {
  const ow = w.tags?.oneway;
  const rev = ow === '-1';
  const oneway = ow === 'yes' || ow === '1' || ow === 'true' || rev;
  const name = w.tags?.name || `${areaName.split(',')[0]} Lane`;
  const defaults = roadDefaults(w.tags.highway, oneway, w.tags?.lanes);

  let start = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (usage.get(w.nodes[i]) < 2 && i < w.nodes.length - 1) continue;
    let ids = w.nodes.slice(start, i + 1);
    let pts = ids.map((id) => coords.get(id));
    start = i;
    if (!inside(pts[0][0], pts[0][1]) && !inside(pts[pts.length - 1][0], pts[pts.length - 1][1])) continue;
    if (ids[0] === ids[ids.length - 1]) continue;
    if (rev) { ids = ids.reverse(); pts = pts.reverse(); }
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    if (len < 1.5) continue;
    rawEdges.push({ id: `osm_${seq++}`, osmWayId: w.id, name, fromOsm: ids[0], toOsm: ids[ids.length - 1], direction: oneway ? 'one_way' : 'two_way', ...defaults, points: pts });
  }
}

const usedIds = [...new Set(rawEdges.flatMap((e) => [e.fromOsm, e.toOsm]))];
const parent = new Map(usedIds.map((id) => [id, id]));
const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
for (let i = 0; i < usedIds.length; i++) {
  const a = coords.get(usedIds[i]);
  for (let j = i + 1; j < usedIds.length; j++) {
    const b = coords.get(usedIds[j]);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 4.5) {
      const ra = find(usedIds[i]), rb = find(usedIds[j]);
      if (ra !== rb) parent.set(rb, ra);
    }
  }
}

const acc = new Map();
for (const id of usedIds) {
  const r = find(id);
  const [x, z] = coords.get(id);
  const c = acc.get(r) || { sx: 0, sz: 0, n: 0 };
  c.sx += x; c.sz += z; c.n++;
  acc.set(r, c);
}
const rootToId = new Map();
const nodePos = new Map();
let nSeq = 1;
for (const [r, c] of acc.entries()) {
  const nid = `N${nSeq++}`;
  rootToId.set(r, nid);
  nodePos.set(nid, [+(c.sx / c.n).toFixed(2), +(c.sz / c.n).toFixed(2)]);
}

const seenPairs = new Map();
const remapped = [];
for (const e of rawEdges) {
  const from = rootToId.get(find(e.fromOsm));
  const to = rootToId.get(find(e.toOsm));
  if (from === to) continue;
  const pts = [nodePos.get(from), ...e.points.slice(1, -1), nodePos.get(to)];
  let len = 0;
  for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  if (len < 12) continue;
  const pk = from < to ? `${from}|${to}` : `${to}|${from}`;
  if (seenPairs.has(pk)) {
    const ex = seenPairs.get(pk);
    const em = ex[Math.floor(ex.length / 2)], nm = pts[Math.floor(pts.length / 2)];
    if (Math.hypot(em[0] - nm[0], em[1] - nm[1]) < 8) continue;
  } else {
    seenPairs.set(pk, pts);
  }
  remapped.push({
    id: e.id, osmWayId: e.osmWayId, name: e.name, from, to,
    kind: e.kind, direction: e.direction,
    lanesForward: e.lanesForward, lanesBackward: e.lanesBackward,
    laneWidth: e.laneWidth, speedLimitKmh: e.speedLimitKmh,
    points: pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]),
  });
}

// Largest connected component
const adj = new Map();
for (const e of remapped) {
  if (!adj.has(e.from)) adj.set(e.from, []);
  if (!adj.has(e.to)) adj.set(e.to, []);
  adj.get(e.from).push(e.to); adj.get(e.to).push(e.from);
}
const vis = new Set();
let bestComp = new Set();
for (const id of adj.keys()) {
  if (vis.has(id)) continue;
  const comp = new Set([id]); const q = [id]; vis.add(id);
  while (q.length) {
    const cur = q.shift();
    for (const nx of adj.get(cur) || []) if (!vis.has(nx)) { vis.add(nx); comp.add(nx); q.push(nx); }
  }
  if (comp.size > bestComp.size) bestComp = comp;
}

const edges = remapped.filter((e) => bestComp.has(e.from) && bestComp.has(e.to));
const nodes = [...bestComp].map((id) => ({ id, x: nodePos.get(id)[0], z: nodePos.get(id)[1], kind: 'junction' }));

let bestEdge = edges[0];
let bestLen = -1;
for (const e of edges) {
  let len = 0;
  for (let k = 1; k < e.points.length; k++) len += Math.hypot(e.points[k][0] - e.points[k - 1][0], e.points[k][1] - e.points[k - 1][1]);
  const matches = !showcaseName || e.name.toLowerCase().includes(showcaseName.toLowerCase());
  if (matches && len > bestLen) { bestLen = len; bestEdge = e; }
}

const out = {
  source: '© OpenStreetMap contributors',
  license: 'ODbL',
  attributionUrl: 'https://www.openstreetmap.org/copyright',
  areaName,
  timestamp: raw.osm3s?.timestamp_osm_base || null,
  bbox: { minLat, maxLat, minLon, maxLon },
  center: { lat: midLat, lon: midLon },
  sizeMeters: [Math.round((maxLon - minLon) * mPerLon), Math.round((maxLat - minLat) * mPerLat)],
  showcaseEdgeId: bestEdge?.id,
  nodes,
  edges,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`Wrote ${outFile}: ${nodes.length} nodes, ${edges.length} edges, ${out.sizeMeters[0]}x${out.sizeMeters[1]}m`);
console.log(`Showcase: ${bestEdge?.id} "${bestEdge?.name}" (${Math.round(bestLen)}m, ${bestEdge?.direction}, ${JSON.stringify(bestEdge?.points[0])} -> ${JSON.stringify(bestEdge?.points[bestEdge.points.length - 1])})`);
