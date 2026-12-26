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

async function query(bbox) {
  const q = `[out:json][timeout:180][bbox:${bbox}];
(way[building];relation[building];way[highway];node[highway~"^(traffic_signals|stop|give_way|crossing|bus_stop|mini_roundabout|street_lamp)$"];node[traffic_sign];way[waterway~"^(river|canal)$"];way[leisure=park];node[natural=tree];node[traffic_calming];);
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
    add('points', p, { id: e.id, p, type: t.highway ?? (t.natural === 'tree' ? 'tree' : t.traffic_calming ? 'bump' : 'traffic_sign'), sign: t.traffic_sign, dir: t['traffic_signals:direction'] ?? t.direction });
    continue;
  }
  const rings = e.type === 'way' ? [e.geometry] : (e.members ?? []).filter((m) => m.role === 'outer').map((m) => m.geometry);
  for (const g of rings) {
    if (!g?.length) continue;
    const pts = g.filter(Boolean).map(xy);
    if (t.waterway || t.leisure === 'park') {
      const width = parseFloat(t.width) || (t.name?.includes('Ebro') ? 120 : t.waterway === 'canal' ? 15 : 20);
      add('areas', pts[0], { id: e.id, pts, kind: t.leisure === 'park' ? 'park' : 'water', width: t.waterway ? width : undefined });
    } else if (t.building) {
      const real = parseFloat(t.height) || parseFloat(t['building:levels']) * 3;
      add('buildings', pts[0], { id: e.id, pts, h: real || 9, estimated: real ? undefined : true });
    } else if (t.highway) {
      add('roads', pts[0], {
        id: e.id, pts, type: t.highway, name: t.name, oneway: t.junction === 'roundabout' ? 'yes' : t.oneway,
        lanes: Number(t.lanes) || undefined, maxspeed: t.maxspeed, roundabout: t.junction === 'roundabout' || undefined,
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
