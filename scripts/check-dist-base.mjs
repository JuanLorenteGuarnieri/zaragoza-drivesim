// Verifica que el build de producción es válido bajo la `base` esperada (docs/DEPLOYMENT.md §6).
// Uso: node scripts/check-dist-base.mjs [dist]   (usa VITE_BASE / GITHUB_REPOSITORY como el build)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveBase } from './resolve-base.mjs';

const distDir = process.argv[2] ?? 'dist';
const base = resolveBase(process.env);
const problems = [];

const indexPath = join(distDir, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`✗ No existe ${indexPath}. ¿Se ejecutó "npm run build"?`);
  process.exit(1);
}

const html = readFileSync(indexPath, 'utf8');
const urls = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((u) => !/^(https?:|data:|#|mailto:)/.test(u));

for (const url of urls) {
  if (!url.startsWith(base)) {
    problems.push(`URL sin la base "${base}": ${url}`);
    continue;
  }
  const relative = url.slice(base.length).split(/[?#]/)[0];
  if (relative && !existsSync(join(distDir, relative))) problems.push(`Recurso referenciado que no existe en ${distDir}: ${relative}`);
}

for (const required of ['probe/range-test.bin', 'probe/empty.wasm']) {
  if (!existsSync(join(distDir, required))) problems.push(`Falta recurso estático obligatorio: ${required}`);
}

if (problems.length > 0) {
  console.error(`✗ Verificación de dist fallida (base="${base}"):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`✓ dist verificado · base="${base}" · ${urls.length} referencias locales comprobadas`);
