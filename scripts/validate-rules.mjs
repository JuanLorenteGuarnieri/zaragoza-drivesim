#!/usr/bin/env node
/**
 * Tabla de criterios DGT (Fase 5): valida y emite `data/rules/dgt/criterios-2026-12.json` desde `src/sim-core/evaluator/dgt-2026-12.ts`.
 *
 *   npm run rules:validate    valida la tabla del código (y el JSON emitido si existe)
 *   npm run rules:emit        regenera el JSON (la prueba `rules-data.test.ts` exige que coincida con el código)
 *
 * Sale con código 1 si hay errores. Las advertencias (p. ej. S-12 abierto) no fallan.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { DGT_2026_12 } from '../src/sim-core/evaluator/dgt-2026-12.ts';
import { validateRuleTable } from '../src/sim-core/evaluator/table.ts';

const OUT = 'data/rules/dgt/criterios-2026-12.json';
if (process.argv.includes('--emit')) {
  writeFileSync(OUT, JSON.stringify(DGT_2026_12, null, 1) + '\n');
  console.log(`Escrito ${OUT}`);
}
const table = existsSync(OUT) && !process.argv.includes('--code') ? JSON.parse(readFileSync(OUT, 'utf8')) : DGT_2026_12;
const r = validateRuleTable(table);
const confirmed = table.rules.filter((x) => x.status === 'confirmed').length;
const cov = {};
for (const x of table.rules) cov[x.coverage] = (cov[x.coverage] ?? 0) + 1;
console.log(`Tabla ${table.rulesVersion}: ${table.rules.length} reglas (${confirmed} confirmadas por el documento oficial, ${table.rules.length - confirmed} según la guía de terceros; cobertura: ${JSON.stringify(cov)}), transcripción ${table.source.transcription}.`);
for (const w of r.warnings) console.log(`  AVISO  ${w}`);
for (const e of r.errors) console.log(`  ERROR  ${e}`);
console.log(r.ok ? 'OK' : `FALLA (${r.errors.length} errores)`);
process.exitCode = r.ok ? 0 : 1;
