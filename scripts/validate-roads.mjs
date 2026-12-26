#!/usr/bin/env node
/**
 * Validador de datos viales (Fase 3): el mismo código que usa el cliente y las pruebas, para el pipeline (S8) y para desarrollo.
 *
 *   npm run roads:validate -- data/test/test-town.road.json     valida un fichero
 *   npm run roads:validate -- --town                            valida el pueblo sintético integrado
 *   npm run roads:validate -- --grid                            valida la malla sintética de la Fase 4
 *   npm run roads:validate -- --avenue                          valida la avenida sintética de la Fase 3b
 *   npm run roads:emit                                          regenera data/test/test-town.road.json y test-avenue.road.json
 *
 * Sale con código 1 si hay errores (los avisos no fallan). Se ejecuta con Node ≥ 22.6 (`--experimental-strip-types`, ya en el script de npm).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildTestTown } from '../src/sim-core/road/synthetic.ts';
import { buildTestAvenue } from '../src/sim-core/road/synthetic-avenue.ts';
import { buildTestGrid } from '../src/sim-core/road/synthetic-grid.ts';
import { validateRoadData } from '../src/sim-core/road/validate.ts';

const args = process.argv.slice(2);
const OUT = 'data/test/test-town.road.json';
const OUT_AVENUE = 'data/test/test-avenue.road.json';

if (args.includes('--emit')) {
  writeFileSync(OUT, JSON.stringify(buildTestTown()) + '\n');
  writeFileSync(OUT_AVENUE, JSON.stringify(buildTestAvenue()) + '\n');
  console.log(`Escrito ${OUT} y ${OUT_AVENUE}`);
  process.exit(0);
}

const file = args.find((a) => !a.startsWith('--'));
if (!args.includes('--town') && !args.includes('--avenue') && !args.includes('--grid') && file === undefined) {
  console.error('Uso: validate-roads.mjs <fichero.json> | --town | --avenue | --grid | --emit');
  process.exit(2);
}
const data = args.includes('--town') ? buildTestTown() : args.includes('--avenue') ? buildTestAvenue() : args.includes('--grid') ? buildTestGrid() : JSON.parse(readFileSync(file, 'utf8'));
const r = validateRoadData(data);
console.log(`Red «${data.name}»: ${r.stats.lanes} carriles, ${r.stats.connections} movimientos, ${r.stats.conflicts} conflictos, ${r.stats.signsAssigned}/${r.stats.signs} señales asignadas, ${r.stats.orphanLanes} carriles huérfanos, ${r.stats.signalConflicts} conflictos de fase.`);
for (const w of r.warnings) console.log(`  AVISO  ${w.code}: ${w.message}`);
for (const e of r.errors) console.log(`  ERROR  ${e.code}: ${e.message}`);
console.log(r.ok ? 'OK' : `FALLA (${r.errors.length} errores)`);
process.exit(r.ok ? 0 : 1);
