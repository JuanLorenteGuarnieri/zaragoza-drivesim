// Recalcula hashes, tamaños y totales después de una operación que modifica sectores.
// Uso: node scripts/geo/refresh-city-manifest.mjs [directorio]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'public/city');
const manifestPath = join(root, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const previousSnapshot = JSON.stringify({ sectors: manifest.sectors, totals: manifest.totals, terrain: manifest.terrain });
if (!Array.isArray(manifest.sectors)) throw new Error('manifest.sectors no es un array');
const totals = { buildings: 0, roads: 0, points: 0, areas: 0 };
const files = new Set(readdirSync(root));
for (const sector of manifest.sectors) {
  const name = `${sector.key}.json`;
  if (!files.has(name)) throw new Error(`Falta el sector ${name}`);
  const raw = readFileSync(join(root, name));
  const data = JSON.parse(raw.toString('utf8'));
  for (const layer of Object.keys(totals)) {
    data[layer] ??= [];
    if (!Array.isArray(data[layer])) throw new Error(`${name}: ${layer} no es un array`);
    totals[layer] += data[layer].length;
  }
  const normalized = Buffer.from(JSON.stringify(data));
  writeFileSync(join(root, name), normalized);
  sector.bytes = normalized.byteLength;
  sector.sha256 = createHash('sha256').update(normalized).digest('hex');
}
manifest.totals = totals;
const terrainPath = join(root, 'terrain.json');
if (existsSync(terrainPath)) {
  const terrainRaw = readFileSync(terrainPath);
  const terrain = JSON.parse(terrainRaw.toString('utf8'));
  manifest.terrain = {
    file: 'terrain.json',
    bytes: terrainRaw.byteLength,
    sha256: createHash('sha256').update(terrainRaw).digest('hex'),
    nx: terrain.nx, ny: terrain.ny, dx: terrain.dx, dy: terrain.dy,
    source: terrain.source ?? null,
  };
} else {
  delete manifest.terrain;
}
const nextSnapshot = JSON.stringify({ sectors: manifest.sectors, totals: manifest.totals, terrain: manifest.terrain });
if (previousSnapshot !== nextSnapshot || !manifest.refreshedAt) manifest.refreshedAt = new Date().toISOString();
writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`);
console.log(`Manifiesto actualizado: ${manifest.sectors.length} sectores · ${JSON.stringify(totals)}`);
