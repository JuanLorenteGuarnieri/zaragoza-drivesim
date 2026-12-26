#!/usr/bin/env node
/** Genera `docs/modules/dgt-fault-coverage.md`: cobertura de las 322 faltas del catálogo (ADR-0016). `npm run rules:coverage`. */
import { writeFileSync } from 'node:fs';
import { DGT_2026_12 as T } from '../src/sim-core/evaluator/dgt-2026-12.ts';

const LABEL = { detected: '✔ detectada', 'event-driven': '◐ por eventos del examinador (Fase 6)', 'not-applicable': '— no aplica al B', unsupported: '✘ sin soportar' };
const count = {};
for (const r of T.rules) count[r.coverage] = (count[r.coverage] ?? 0) + 1;
const applicable = T.rules.length - (count['not-applicable'] ?? 0);
const out = [];
out.push('# Cobertura del catálogo de faltas (permiso B)\n');
out.push('> Generado por `npm run rules:coverage` a partir de `src/sim-core/evaluator/dgt-2026-12.ts`. No editar a mano. ADR-0016.\n');
out.push(`Origen del catálogo: ${T.source.publisher}; ${T.source.documentVersion}. **Las gravedades no están verificadas contra el PDF oficial (S-12).**\n`);
out.push(`| Estado | Faltas |\n|---|---|`);
for (const k of ['detected', 'event-driven', 'unsupported', 'not-applicable']) out.push(`| ${LABEL[k]} | ${count[k] ?? 0} |`);
out.push(`| **Total** | **${T.rules.length}** |\n`);
out.push(`Sobre las ${applicable} faltas que aplican al permiso B: **${count.detected} detectadas (${Math.round((100 * count.detected) / applicable)} %)**, ${count['event-driven']} dependen del examinador virtual y ${count.unsupported} aún no se pueden detectar. «Detectada» significa que hay un escenario *golden* que la produce (\`catalog-golden.test.ts\`); no significa que se haya validado con conducción real ni con examinadores.\n`);
let key = '';
for (const r of T.rules) {
  if (r.examKey !== key) {
    key = r.examKey;
    out.push(`\n## ${key}\n\n| Id | Grav. | Falta | Estado | Observación |\n|---|---|---|---|---|`);
  }
  const note = [r.coverageNote, r.note].filter(Boolean).join(' · ').replace(/\|/g, '/');
  out.push(`| ${r.id} | ${r.severity} | ${r.title.replace(/\|/g, '/')} | ${LABEL[r.coverage]}${r.status === 'confirmed' ? ' · oficial' : ''} | ${note} |`);
}
writeFileSync('docs/modules/dgt-fault-coverage.md', out.join('\n') + '\n');
console.log('docs/modules/dgt-fault-coverage.md', JSON.stringify(count));
