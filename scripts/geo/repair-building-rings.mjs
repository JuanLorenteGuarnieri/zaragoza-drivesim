// Repara multipolígonos OSM cuyos miembros se publicaron como fragmentos separados.
// Solo cose fragmentos con el mismo id OSM y extremos coincidentes; nunca mezcla edificios distintos.
// Uso: node scripts/geo/repair-building-rings.mjs [--apply] [directorio]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const root = resolve(args.find((x) => !x.startsWith('--')) ?? 'public/city');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const sectors = new Map();
const groups = new Map();
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const isClosed = (ring) => ring.length > 3 && same(ring[0], ring.at(-1));
const clean = (ring) => {
  const out = [];
  for (const p of ring ?? []) if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && (!out.length || !same(out.at(-1), p))) out.push(p);
  return out;
};
const inRing = (p, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};

for (const entry of manifest.sectors) {
  const path = join(root, `${entry.key}.json`);
  const data = JSON.parse(readFileSync(path, 'utf8'));
  sectors.set(entry.key, { path, data, originalOpen: [] });
  data.buildings ??= [];
  data.roads ??= []; data.points ??= []; data.areas ??= [];
  for (const b of data.buildings) {
    const pts = clean(b.pts);
    if (isClosed(pts) || b.id === undefined || pts.length < 2) continue;
    const key = String(b.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ sector: entry.key, building: b, pts });
  }
}

let stitched = 0, unresolved = 0, consumed = 0;
const consumedBuildings = new Set();
for (const [id, fragments] of groups) {
  const pending = fragments.map((f) => ({ ...f, pts: f.pts.slice() }));
  const holes = fragments.flatMap((f) => f.building.holes ?? []);
  while (pending.length) {
    const chain = [pending.pop()];
    let pts = chain[0].pts;
    let changed = true;
    while (!isClosed(pts) && changed) {
      changed = false;
      for (let i = 0; i < pending.length; i++) {
        const q = pending[i].pts;
        let merged = null;
        if (same(pts.at(-1), q[0])) merged = pts.concat(q.slice(1));
        else if (same(pts.at(-1), q.at(-1))) merged = pts.concat([...q].reverse().slice(1));
        else if (same(pts[0], q.at(-1))) merged = q.slice(0, -1).concat(pts);
        else if (same(pts[0], q[0])) merged = [...q].reverse().slice(0, -1).concat(pts);
        if (merged) {
          chain.push(pending[i]);
          pts = merged;
          pending.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    if (!isClosed(pts)) {
      unresolved += chain.length;
      for (const item of chain) sectors.get(item.sector).originalOpen.push(item.building);
      continue;
    }

    for (const item of chain) consumedBuildings.add(item.building);
    const base = chain[0].building;
    const h = Math.max(...chain.map((item) => Number(item.building.h) || 9));
    const validHoles = holes.filter((hole) => {
      const ring = clean(hole);
      return isClosed(ring) && ring.length >= 4 && inRing(ring[0], pts);
    });
    const uniqueHoles = new Map(validHoles.map((ring) => [ring.map((p) => p.join(',')).sort().join(';'), ring]));
    const feature = { ...base, id: Number.isFinite(Number(id)) ? Number(id) : id, pts, h, holes: [...uniqueHoles.values()] };
    if (!feature.holes.length) delete feature.holes;
    // Mantiene el anillo en el sector de su primer fragmento (el que ya lo publicaba).
    const key = chain[0].sector;
    sectors.get(key).data.buildings.push(feature);
    stitched++;
    consumed += chain.length;
  }
}

// Elimina únicamente los fragmentos que se han unido en anillos cerrados; conserva todo lo demás.
for (const state of sectors.values()) {
  state.data.buildings = state.data.buildings.filter((b) => !consumedBuildings.has(b));
  if (apply) writeFileSync(state.path, JSON.stringify(state.data));
}

console.log(`${apply ? 'Aplicado' : 'Simulación'}: ${stitched} anillos cosidos desde ${consumed} fragmentos; ${unresolved} fragmentos de cadenas abiertas conservados.`);
if (!apply) console.log('Repite con --apply para escribir los sectores.');
