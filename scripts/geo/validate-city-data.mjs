// Valida la integridad del conjunto estático de Zaragoza antes de publicarlo.
// Uso: node scripts/geo/validate-city-data.mjs [directorio] [--strict] [--strict-content]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const strictGeometry = args.includes('--strict') || args.includes('--strict-geometry');
const strictContent = args.includes('--strict') || args.includes('--strict-content');
const requireMunicipal = args.includes('--strict') || args.includes('--require-municipal');
const root = resolve(args.find((arg) => !arg.startsWith('--')) ?? 'public/city');
const errors = [], warnings = [], geometryStats = new Map();
const actual = { buildings: 0, roads: 0, points: 0, areas: 0 };
const types = new Map(), areaKinds = new Map(), openById = new Map();
const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);
const geometryIssue = (message) => {
  if (strictGeometry) fail(message);
  else {
    const category = message.includes('autointersección') ? 'autointersecciones' : message.includes('consecutivos duplicados') ? 'vértices consecutivos duplicados' : message.includes('anillo abierto') ? 'anillos abiertos' : 'otras incidencias geométricas';
    const item = geometryStats.get(category) ?? { count: 0, examples: [] };
    item.count++;
    if (item.examples.length < 3) item.examples.push(message);
    geometryStats.set(category, item);
  }
};
const point = (value, label) => {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) {
    fail(`${label}: coordenada no válida`); return false;
  }
  if (Math.abs(value[0]) > 200_000 || Math.abs(value[1]) > 200_000) fail(`${label}: coordenada fuera del rango local esperado`);
  return true;
};
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const isClosed = (ring) => Array.isArray(ring) && ring.length > 3 && same(ring[0], ring.at(-1));
function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return area / 2;
}
function orient(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
function onSegment(a, b, p) {
  return Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
}
function segmentsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  return (o1 === 0 && onSegment(a, b, c)) || (o2 === 0 && onSegment(a, b, d)) || (o3 === 0 && onSegment(c, d, a)) || (o4 === 0 && onSegment(c, d, b));
}
function validateRing(ring, label) {
  if (!Array.isArray(ring) || ring.length < 4) { geometryIssue(`${label}: un anillo necesita al menos 4 posiciones incluyendo el cierre`); return false; }
  if (!ring.every((p, i) => point(p, `${label}[${i}]`))) return false;
  if (!isClosed(ring)) { geometryIssue(`${label}: anillo abierto`); return false; }
  let valid = true;
  for (let i = 1; i < ring.length; i++) if (same(ring[i], ring[i - 1])) { geometryIssue(`${label}: vértices consecutivos duplicados`); valid = false; }
  if (Math.abs(signedArea(ring)) < 0.5) { geometryIssue(`${label}: área nula o casi nula`); valid = false; }
  const n = ring.length - 1;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    if (segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) {
      geometryIssue(`${label}: autointersección entre las aristas ${i} y ${j}`); return false;
    }
  }
  return valid;
}
function inRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function stitchCount(fragments) {
  const pending = fragments.map((p) => p.slice());
  let closed = 0, unresolved = 0;
  while (pending.length) {
    let ring = pending.pop(), changed = true;
    while (!isClosed(ring) && changed) {
      changed = false;
      for (let i = 0; i < pending.length; i++) {
        const q = pending[i]; let merged = null;
        if (same(ring.at(-1), q[0])) merged = ring.concat(q.slice(1));
        else if (same(ring.at(-1), q.at(-1))) merged = ring.concat([...q].reverse().slice(1));
        else if (same(ring[0], q.at(-1))) merged = q.slice(0, -1).concat(ring);
        else if (same(ring[0], q[0])) merged = [...q].reverse().slice(0, -1).concat(ring);
        if (merged) { ring = merged; pending.splice(i, 1); changed = true; break; }
      }
    }
    if (isClosed(ring)) closed++; else unresolved++;
  }
  return { closed, unresolved };
}

let manifest;
try { manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')); }
catch (error) { console.error(`No se puede leer ${join(root, 'manifest.json')}: ${error.message}`); process.exit(1); }
if (!Array.isArray(manifest.sectors) || manifest.sectors.length === 0) fail('manifest.sectors está vacío o no existe');
if (manifest.license !== 'ODbL-1.0' || !String(manifest.attribution ?? '').includes('OpenStreetMap')) fail('Manifiesto sin atribución/licencia OSM esperada');
const terrainPath = join(root, 'terrain.json');
if (existsSync(terrainPath)) {
  try {
    const terrainRaw = readFileSync(terrainPath);
    const terrain = JSON.parse(terrainRaw.toString('utf8'));
    if (!Number.isInteger(terrain.nx) || terrain.nx < 2 || !Number.isInteger(terrain.ny) || terrain.ny < 2) fail('terrain.json: nx/ny no válidos');
    if (!Number.isFinite(terrain.dx) || terrain.dx <= 0 || !Number.isFinite(terrain.dy) || terrain.dy <= 0) fail('terrain.json: dx/dy no válidos');
    if (!Array.isArray(terrain.z) || terrain.z.length !== terrain.nx * terrain.ny || !terrain.z.every(Number.isFinite)) fail('terrain.json: la rejilla z no coincide con nx*ny o contiene valores no finitos');
    if (!/IGN|Instituto Geográfico Nacional/.test(String(terrain.source ?? ''))) fail('terrain.json: falta atribución del IGN');
    const provenance = manifest.terrain;
    if (!provenance) fail('manifest.terrain ausente: ejecutar refresh-city-manifest.mjs');
    else {
      if (provenance.bytes !== terrainRaw.byteLength) fail('manifest.terrain.bytes no coincide con terrain.json');
      if (provenance.sha256 !== createHash('sha256').update(terrainRaw).digest('hex')) fail('manifest.terrain.sha256 no coincide con terrain.json');
    }
  } catch (error) {
    fail(`terrain.json: JSON o rejilla inválida (${error.message})`);
  }
} else if (strictContent) fail('Falta terrain.json: se requiere relieve para publicar la ciudad completa.');

const seenKeys = new Set();
let openFragments = 0, malformedBuildingRings = 0;
for (const entry of manifest.sectors ?? []) {
  const key = entry.key;
  if (typeof key !== 'string' || !/^-?\d+_-?\d+$/.test(key)) { fail(`Clave de sector no válida: ${String(key)}`); continue; }
  if (seenKeys.has(key)) fail(`Sector duplicado en el manifiesto: ${key}`);
  seenKeys.add(key);
  const file = join(root, `${key}.json`);
  let raw, data;
  try { raw = readFileSync(file); data = JSON.parse(raw.toString('utf8')); }
  catch (error) { fail(`${key}: archivo ausente o JSON inválido (${error.message})`); continue; }
  if (entry.bytes !== undefined && raw.byteLength !== entry.bytes) fail(`${key}: tamaño distinto al manifiesto (${raw.byteLength} != ${entry.bytes})`);
  if (entry.sha256 && createHash('sha256').update(raw).digest('hex') !== entry.sha256) fail(`${key}: SHA-256 distinto al manifiesto`);
  for (const layer of ['buildings', 'roads', 'points', 'areas']) if (data[layer] !== undefined && !Array.isArray(data[layer])) fail(`${key}.${layer}: debe ser un array`);

  for (const b of data.buildings ?? []) {
    actual.buildings++;
    if (!Array.isArray(b.pts) || b.pts.length < 2) { fail(`${key}.building#${b.id ?? actual.buildings}: sin geometría suficiente`); continue; }
    b.pts.forEach((p, i) => point(p, `${key}.building#${b.id ?? actual.buildings}[${i}]`));
    if (!isClosed(b.pts)) {
      openFragments++;
      if (b.id !== undefined) {
        const id = String(b.id);
        if (!openById.has(id)) openById.set(id, []);
        openById.get(id).push(b.pts);
      }
    } else if (!validateRing(b.pts, `${key}.building#${b.id ?? actual.buildings}`)) malformedBuildingRings++;
    if (isClosed(b.pts)) for (let h = 0; h < (b.holes ?? []).length; h++) {
      const hole = b.holes[h];
      if (validateRing(hole, `${key}.building#${b.id ?? actual.buildings}.hole${h}`) && !inRing(hole[0], b.pts)) geometryIssue(`${key}.building#${b.id ?? actual.buildings}.hole${h}: el patio no está contenido en el contorno exterior`);
    }
    if (b.h !== undefined && (!Number.isFinite(b.h) || b.h <= 0 || b.h > 500)) fail(`${key}.building#${b.id ?? actual.buildings}: altura no válida`);
  }
  for (const r of data.roads ?? []) {
    actual.roads++;
    if (!Array.isArray(r.pts) || r.pts.length < 2) { fail(`${key}.road#${r.id ?? actual.roads}: tramo con menos de dos puntos`); continue; }
    r.pts.forEach((p, i) => point(p, `${key}.road#${r.id ?? actual.roads}[${i}]`));
    if (r.pts.some((p, i) => i > 0 && same(p, r.pts[i - 1]))) geometryIssue(`${key}.road#${r.id ?? actual.roads}: vértices consecutivos duplicados`);
  }
  for (const p of data.points ?? []) {
    actual.points++; point(p.p, `${key}.point#${p.id ?? actual.points}`);
    if (typeof p.type !== 'string' || !p.type) fail(`${key}.point#${p.id ?? actual.points}: tipo ausente`);
    else types.set(p.type, (types.get(p.type) ?? 0) + 1);
  }
  for (const a of data.areas ?? []) {
    actual.areas++;
    if (typeof a.kind === 'string') areaKinds.set(a.kind, (areaKinds.get(a.kind) ?? 0) + 1);
    const lineKind = a.kind === 'water' || a.kind === 'rail' || ['wall', 'fence', 'hedge'].includes(a.kind);
    if (lineKind && a.closed !== true) {
      if (!Array.isArray(a.pts) || a.pts.length < 2) geometryIssue(`${key}.area#${a.id ?? actual.areas}: línea de ${a.kind} insuficiente`);
      else a.pts.forEach((p, i) => point(p, `${key}.area#${a.id ?? actual.areas}[${i}]`));
    } else validateRing(a.pts, `${key}.area#${a.id ?? actual.areas}`);
  }
}

for (const [layer, count] of Object.entries(actual)) if (manifest.totals?.[layer] !== undefined && manifest.totals[layer] !== count) fail(`totals.${layer} no coincide: manifiesto=${manifest.totals[layer]}, real=${count}`);
const stitched = [...openById.values()].reduce((acc, group) => {
  const n = stitchCount(group); acc.closed += n.closed; acc.unresolved += n.unresolved; return acc;
}, { closed: 0, unresolved: 0 });
if (openFragments) geometryIssue(`${openFragments} fragmentos de edificio abiertos; el cosido por id cerraría ${stitched.closed} anillos y dejaría ${stitched.unresolved} cadena(s) sin resolver.`);
if (malformedBuildingRings) geometryIssue(`${malformedBuildingRings} contorno(s) de edificio cerrado(s) no válidos.`);
if (actual.areas === 0) warn('No hay áreas (parques, agua, aparcamientos, raíles ni barreras) en los sectores publicados.');
if ((types.get('tree') ?? 0) === 0) warn('No hay árboles publicados.');
if ((types.get('street_lamp') ?? 0) === 0) warn('No hay farolas publicadas.');
if ((areaKinds.get('park') ?? 0) === 0) warn('No hay áreas verdes/parques publicados.');
if ((areaKinds.get('water') ?? 0) === 0) warn('No hay cauces o láminas de agua publicados.');
if (strictContent && (actual.areas === 0 || (areaKinds.get('park') ?? 0) === 0 || (areaKinds.get('water') ?? 0) === 0 || (types.get('tree') ?? 0) === 0 || (types.get('street_lamp') ?? 0) === 0)) fail('El contenido mínimo de la ciudad no está completo (--strict-content): se requieren parques, agua, árboles y farolas.');
if (requireMunicipal) {
  const requiredLayers = ['arbolado_2022', 'arboles_protegidos', 'paradas_bus_2025'];
  for (const layer of requiredLayers) {
    const source = manifest.municipalLayers?.[layer];
    if (!source) { fail(`Falta la procedencia municipal obligatoria: ${layer}`); continue; }
    if (!Number.isInteger(source.featureCount) || source.featureCount <= 0) fail(`${layer}: featureCount ausente o vacío`);
    if (!Number.isInteger(source.bytes) || source.bytes <= 0) fail(`${layer}: tamaño de descarga ausente o no válido`);
    if (source.expectedCrs !== 'EPSG:25830') fail(`${layer}: CRS de origen distinto de EPSG:25830`);
    if (!source.endpoint?.startsWith('https://idezar-sig.zaragoza.es/')) fail(`${layer}: endpoint WFS de IDEZar no registrado`);
    if (!/^[a-f0-9]{64}$/i.test(source.sha256 ?? '')) fail(`${layer}: SHA-256 de origen ausente o no válido`);
    if (!String(source.catalogueUrl ?? '').startsWith('https://www.zaragoza.es/')) fail(`${layer}: URL de catálogo municipal no registrada`);
    if (!String(source.attribution ?? '').includes('Ayuntamiento de Zaragoza')) fail(`${layer}: atribución municipal ausente`);
  }
  if (!manifest.municipalIntegration || manifest.municipalIntegration.crsInput !== 'EPSG:25830') fail('Falta el registro de transformación municipal EPSG:25830.');
  for (const layer of requiredLayers) {
    const count = manifest.municipalIntegration?.counts?.[layer]?.downloaded;
    if (!Number.isInteger(count) || count !== manifest.municipalLayers?.[layer]?.featureCount) fail(`${layer}: el número descargado no coincide con la procedencia del manifiesto`);
    const result = manifest.municipalIntegration?.counts?.[layer];
    const accounted = (result?.integrated ?? 0) + (result?.merged ?? 0) + (result?.outside ?? 0);
    if (accounted !== count) fail(`${layer}: entidades sin contabilizar (descargadas=${count}, integradas+fusionadas+fuera=${accounted})`);
  }
}

console.log(`Directorio: ${root}`);
console.log(`Sectores: ${seenKeys.size}`);
console.log(`Edificios: ${actual.buildings} · Vías: ${actual.roads} · Puntos: ${actual.points} · Áreas: ${actual.areas}`);
console.log(`Fragmentos abiertos: ${openFragments} · anillos cosibles: ${stitched.closed} · cadenas sin resolver: ${stitched.unresolved}`);
console.log(`Tipos de punto: ${[...types].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k}=${v}`).join(', ') || 'ninguno'}`);
console.log(`Tipos de área: ${[...areaKinds].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k}=${v}`).join(', ') || 'ninguno'}`);
if (manifest.municipalLayers) console.log(`Capas municipales registradas: ${Object.keys(manifest.municipalLayers).join(', ')}`);
for (const [category, item] of geometryStats) console.warn(`AVISO: ${item.count} ${category}; ejemplos: ${item.examples.join(' | ')}`);
for (const warning of warnings) console.warn(`AVISO: ${warning}`);
for (const error of errors) console.error(`ERROR: ${error}`);
const warningCount = warnings.length + geometryStats.size;
console.log(`Resultado: ${errors.length ? `${errors.length} error(es)` : 'integridad estructural correcta'} · ${warningCount} categoría(s) de aviso`);
if (errors.length) process.exitCode = 1;
