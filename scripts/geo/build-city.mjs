// Uso: node scripts/geo/build-city.mjs [--input dump.json] [--out public/city]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const [S, W, N, E] = [41.59248338274696, -1.033523783419472, 41.73389522299304, -0.8186782623576123];
const origin = { lat: (S + N) / 2, lon: (W + E) / 2 };
const KY = 111132, KX = 111320 * Math.cos((origin.lat * Math.PI) / 180);
const GRID = 8, SECTOR_DM = 10000; // 1 km
const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const out = arg('--out', 'public/city');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// decímetros locales: x al este, y al norte
const xy = (p) => [Math.round((p.lon - origin.lon) * KX * 10), Math.round((p.lat - origin.lat) * KY * 10)];
const pointInRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};
const ringPoints = (g) => (g ?? []).filter(Boolean).map(xy);
const sameGeo = (a, b) => !!a && !!b && Math.abs(a.lon - b.lon) < 1e-9 && Math.abs(a.lat - b.lat) < 1e-9;
/** Une miembros OSM que componen un anillo multipolígono, sin mezclar anillos distintos. */
function joinMemberRings(geometries = []) {
  const pending = geometries.map((g) => (g ?? []).filter(Boolean).filter((p, i, a) => i === 0 || !sameGeo(p, a[i - 1]))).filter((g) => g.length > 1);
  const rings = [], open = [];
  while (pending.length) {
    let ring = [...pending.pop()];
    let changed = true;
    while (!sameGeo(ring[0], ring.at(-1)) && changed) {
      changed = false;
      for (let i = 0; i < pending.length; i++) {
        const q = pending[i];
        let merged = null;
        if (sameGeo(ring.at(-1), q[0])) merged = ring.concat(q.slice(1));
        else if (sameGeo(ring.at(-1), q.at(-1))) merged = ring.concat([...q].reverse().slice(1));
        else if (sameGeo(ring[0], q.at(-1))) merged = q.slice(0, -1).concat(ring);
        else if (sameGeo(ring[0], q[0])) merged = [...q].reverse().slice(0, -1).concat(ring);
        if (merged) { ring = merged; pending.splice(i, 1); changed = true; break; }
      }
    }
    if (ring.length > 3 && sameGeo(ring[0], ring.at(-1))) rings.push(ring);
    else open.push(ring);
  }
  return { rings, open };
}

async function query(bbox) {
  const q = `[out:json][timeout:180][bbox:${bbox}];
(way[building];relation[building];way[highway];relation[highway];node[highway~"^(traffic_signals|stop|give_way|crossing|bus_stop|mini_roundabout|street_lamp)$"];node[traffic_sign];way[waterway~"^(river|canal|riverbank)$"];relation[waterway~"^(river|canal|riverbank)$"];way[natural=water];relation[natural=water];way[leisure=park];relation[leisure=park];node[natural=tree];node[traffic_calming];node[amenity~"^(bench|waste_basket|fountain|post_box|recycling)$"];node[barrier=bollard];way[barrier~"^(wall|fence|hedge)$"];relation[barrier~"^(wall|fence|hedge)$"];way[landuse~"^(grass|forest|meadow|recreation_ground)$"];relation[landuse~"^(grass|forest|meadow|recreation_ground)$"];way[amenity=parking];relation[amenity=parking];way[railway~"^(tram|rail)$"];relation[railway~"^(tram|rail)$"];);
out body geom;`;
  for (let i = 1; i <= 6; i++) {
    try {
      const r = await fetch(process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'User-Agent': 'zaragoza-drivesim/0.6' },
        body: new URLSearchParams({ data: q }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.remark) throw new Error(j.remark); // respuesta parcial
      return j.elements;
    } catch (e) {
      console.error(`intento ${i}: ${e.message}`);
      await sleep(i * 20000);
    }
  }
  throw new Error(`Overpass falló en ${bbox}; no se publica un mapa incompleto`);
}

async function load() {
  const file = arg('--input');
  if (file) return JSON.parse(readFileSync(file, 'utf8')).elements;
  const all = new Map(), dy = (N - S) / GRID, dx = (E - W) / GRID;
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const els = await query([S + i * dy, W + j * dx, S + (i + 1) * dy, W + (j + 1) * dx].join(','));
      for (const e of els) all.set(e.type + e.id, e);
      console.log(`${i * GRID + j + 1}/${GRID * GRID}: ${all.size}`);
      await sleep(2000);
    }
  return [...all.values()];
}

const sectors = new Map(), totals = { buildings: 0, roads: 0, points: 0, areas: 0 };
function add(layer, [x, y], item) {
  const k = `${Math.floor(x / SECTOR_DM)}_${Math.floor(y / SECTOR_DM)}`;
  if (!sectors.has(k)) sectors.set(k, { buildings: [], roads: [], points: [], areas: [] });
  sectors.get(k)[layer].push(item);
  totals[layer]++;
}

for (const e of await load()) {
  const t = e.tags ?? {};
  if (e.type === 'node') {
    const p = xy(e);
    add('points', p, {
      id: e.id, p,
      type: t.highway ?? t.amenity ?? t.barrier ?? (t.natural === 'tree' ? 'tree' : t.traffic_calming ? 'bump' : 'traffic_sign'),
      sign: t.traffic_sign, dir: t['traffic_signals:direction'] ?? t.direction,
      signal: t['traffic_signals:signal'] ?? t['traffic_signals:arrow'], crossing: t.crossing,
      crossingSignals: t['crossing:signals'], crossingMarkings: t['crossing:markings'], tactilePaving: t.tactile_paving,
      species: t.species ?? t['species:es'], leafType: t.leaf_type, height: Number.parseFloat(t.height) || undefined,
    });
    continue;
  }
  const members = e.type === 'relation' ? (e.members ?? []) : [];
  const stitchedOuter = e.type === 'relation' ? joinMemberRings(members.filter((m) => m.role === 'outer').map((m) => m.geometry)) : null;
  const stitchedInner = e.type === 'relation' ? joinMemberRings(members.filter((m) => m.role === 'inner').map((m) => m.geometry)) : null;
  const outerGeometries = e.type === 'way' ? [e.geometry] : (stitchedOuter?.rings ?? []);
  const innerGeometries = stitchedInner?.rings ?? [];
  if ((stitchedOuter?.open.length ?? 0) > 0 || (stitchedInner?.open.length ?? 0) > 0) {
    console.warn(`Relación ${e.id}: ${stitchedOuter?.open.length ?? 0} anillo(s) exterior(es) y ${stitchedInner?.open.length ?? 0} interior(es) sin cerrar`);
  }
  if (t.building) {
    const real = parseFloat(t.height) || parseFloat(t['building:levels']) * 3;
    const inners = innerGeometries.map(ringPoints).filter((ring) => ring.length >= 4);
    for (const g of outerGeometries) {
      const pts = ringPoints(g);
      if (pts.length < 4) continue;
      const holes = inners.filter((hole) => pointInRing(hole[0], pts));
      add('buildings', pts[0], { id: e.id, pts, holes: holes.length ? holes : undefined, h: real || 9, estimated: real ? undefined : true });
    }
    continue;
  }
  for (const g of outerGeometries) {
    if (!g?.length) continue;
    const pts = ringPoints(g);
    if (pts.length < 2) continue;
    const kind = t.leisure === 'park' || ['grass', 'forest', 'meadow', 'recreation_ground'].includes(t.landuse) ? 'park' : (t.waterway || t.natural === 'water') ? 'water' : t.amenity === 'parking' && !t.building ? 'parking' : t.railway ? 'rail' : !t.highway ? t.barrier : undefined;
    if (kind) {
      const width = parseFloat(t.width) || (t.name?.includes('Ebro') ? 120 : t.waterway === 'canal' ? 15 : 20);
      add('areas', pts[0], { id: e.id, pts, kind, width: t.waterway ? width : undefined, surface: t.surface, name: t.name, access: t.access, closed: pts.length > 3 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1] });
    } else if (t.highway) {
      add('roads', pts[0], {
        id: e.id, pts, type: t.highway, name: t.name, ref: t.ref,
        oneway: t.junction === 'roundabout' ? 'yes' : t.oneway,
        lanes: Number(t.lanes) || undefined, lanesForward: Number(t['lanes:forward']) || undefined, lanesBackward: Number(t['lanes:backward']) || undefined,
        maxspeed: t.maxspeed, width: Number.parseFloat(t.width) || undefined, surface: t.surface, smoothness: t.smoothness,
        turnLanes: t['turn:lanes'], turnLanesForward: t['turn:lanes:forward'], turnLanesBackward: t['turn:lanes:backward'],
        sidewalk: t.sidewalk, cycleway: t.cycleway, busway: t.busway,
        parkingLaneLeft: t['parking:lane:left'], parkingLaneRight: t['parking:lane:right'], access: t.access,
        roundabout: t.junction === 'roundabout' || undefined,
        bridge: t.bridge, tunnel: t.tunnel, layer: Number(t.layer) || undefined,
      });
    }
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = [...sectors].map(([k, v]) => {
  const s = JSON.stringify(v);
  writeFileSync(`${out}/${k}.json`, s);
  return { key: k, bytes: Buffer.byteLength(s), sha256: createHash('sha256').update(s).digest('hex') };
});
writeFileSync(`${out}/manifest.json`, JSON.stringify({
  attribution: '© OpenStreetMap contributors', license: 'ODbL-1.0', downloaded: new Date().toISOString(),
  bbox: [S, W, N, E], origin, units: 'dm', sectorSize: SECTOR_DM, totals, sectors: files,
}));
console.log(totals, `${files.length} sectores, ${(files.reduce((a, f) => a + f.bytes, 0) / 1e6).toFixed(1)} MB`);
