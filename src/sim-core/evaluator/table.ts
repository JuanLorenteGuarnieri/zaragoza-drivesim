import type { DgtRule, RuleTable } from './types.ts';

export interface TableValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

const SEVERITIES = ['E', 'D', 'L'];
const OBS = ['state', 'heuristic', 'instrumented'];

/** Valida una tabla de reglas (la emitida a JSON o la del código). Es el mismo código para el cliente, las pruebas y el pipeline. */
export function validateRuleTable(t: RuleTable): TableValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!/^dgt-\d{4}-\d{2}$/.test(t.rulesVersion)) errors.push(`rulesVersion «${t.rulesVersion}» no tiene el formato dgt-AAAA-MM`);
  const ids = new Set<string>();
  const groupsSeverity = new Map<string, Set<string>>();
  for (const rule of t.rules) {
    if (ids.has(rule.id)) errors.push(`id duplicado: ${rule.id}`);
    ids.add(rule.id);
    if (!SEVERITIES.includes(rule.severity)) errors.push(`${rule.id}: gravedad inválida «${rule.severity}»`);
    if (!OBS.includes(rule.observability)) errors.push(`${rule.id}: observabilidad inválida «${rule.observability}»`);
    if (!/^\d{1,2}(\.\d{1,2}){0,2}$/.test(rule.examKey)) errors.push(`${rule.id}: clave DGT inválida «${rule.examKey}»`);
    if (rule.examKey === '10' || rule.examKey.startsWith('10.')) errors.push(`${rule.id}: el grupo 10 no existe en la tabla oficial`);
    if (rule.mergeSeconds < 0) errors.push(`${rule.id}: mergeSeconds negativo`);
    if (rule.keyLevel === 'exact' && rule.examKey.split('.').length === 1) errors.push(`${rule.id}: clave de grupo marcada como exacta`);
    if (!['detected', 'event-driven', 'not-applicable', 'unsupported'].includes(rule.coverage)) errors.push(`${rule.id}: cobertura inválida «${rule.coverage}»`);
    if (rule.coverage === 'unsupported' && (rule.coverageNote ?? '') === '') errors.push(`${rule.id}: una falta sin soportar debe explicar por qué`);
    if ((rule.coverage === 'detected' || rule.coverage === 'event-driven') && rule.detector === 'none') errors.push(`${rule.id}: cobertura sin detector`);
    if (rule.status !== 'confirmed' && rule.status !== 'guide') errors.push(`${rule.id}: estado inválido «${String(rule.status)}»`);
    if (rule.title.trim() === '') errors.push(`${rule.id}: sin título`);
    const g = groupsSeverity.get(rule.group) ?? new Set<string>();
    g.add(`${rule.mergeSeconds}`);
    groupsSeverity.set(rule.group, g);
  }
  for (const [g, merges] of groupsSeverity) if (merges.size > 1) warnings.push(`la familia «${g}» mezcla distintos mergeSeconds (${[...merges].join(', ')})`);
  if (t.source.transcription === 'complete' && t.rules.some((x: DgtRule) => x.status === 'guide')) errors.push('transcription «complete» con reglas que solo proceden de la guía de terceros');
  if (t.source.transcription === 'partial' && !t.rules.some((x: DgtRule) => x.status === 'guide')) warnings.push('transcription «partial» pero todas las reglas están confirmadas');
  const b = t.baremo;
  if (b.eliminatory < 1 || b.deficient < 1 || b.light < 1 || b.deficientWithLight.deficient < 1 || b.deficientWithLight.light < 1) errors.push('baremo con umbrales no positivos');
  if (t.source.sha256 !== null && !/^[0-9a-f]{64}$/.test(t.source.sha256)) errors.push('sha256 inválido');
  if (t.source.sha256 === null) warnings.push('sin huella SHA-256 del PDF oficial: S-12 abierto, la versión de criterios no está verificada');
  if (t.source.url === null) warnings.push('source.url sin rellenar (S-12)');
  return { ok: errors.length === 0, errors, warnings };
}

/** Índice de reglas por id. */
export function ruleIndex(t: RuleTable): ReadonlyMap<string, DgtRule> {
  return new Map(t.rules.map((x) => [x.id, x]));
}
