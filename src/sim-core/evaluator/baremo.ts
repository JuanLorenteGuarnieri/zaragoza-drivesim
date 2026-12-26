import type { Counts, RuleTable, Verdict } from './types.ts';

/** Baremo del documento oficial (🟢): NO APTO con 1 E, o 2 D, o 1 D + 5 L, o 10 L. */
export function baremoTrigger(c: Counts, b: RuleTable['baremo']): string | null {
  if (c.E >= b.eliminatory) return `${c.E} falta${c.E === 1 ? '' : 's'} eliminatoria${c.E === 1 ? '' : 's'}`;
  if (c.D >= b.deficient) return `${c.D} faltas deficientes`;
  if (c.D >= b.deficientWithLight.deficient && c.L >= b.deficientWithLight.light) return `${c.D} deficiente y ${c.L} leves`;
  if (c.L >= b.light) return `${c.L} faltas leves`;
  return null;
}

export function verdictOf(c: Counts, b: RuleTable['baremo']): Verdict {
  return baremoTrigger(c, b) === null ? 'APTO' : 'NO APTO';
}
