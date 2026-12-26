import { COLLECTIONS, emptyData, KEY_FIELD } from './schema.ts';
import type { BackupData, Collection } from './schema.ts';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

type Check = (r: Record<string, unknown>) => string | null;
const CHECKS: Record<Collection, Check> = {
  sessions: (r) => (!['free', 'practice', 'exam'].includes(String(r['mode'])) ? 'mode inválido' : !['flat', 'town', 'grid'].includes(String(r['scenario'])) ? 'scenario inválido' : !isNum(r['durationSeconds']) || !isNum(r['distanceM']) ? 'duración o distancia inválidas' : !isStr(r['startedAt']) ? 'startedAt inválido' : !isStr(r['rulesVersion']) ? 'rulesVersion inválida' : null),
  incidents: (r) => (!isStr(r['sessionId']) ? 'sessionId inválido' : !['E', 'D', 'L'].includes(String(r['severity'])) ? 'gravedad inválida' : !isStr(r['ruleId']) ? 'ruleId inválido' : !isNum(r['simTime']) ? 'simTime inválido' : null),
  exams: (r) => (!isStr(r['sessionId']) ? 'sessionId inválido' : !['APTO', 'NO APTO'].includes(String(r['verdict'])) ? 'veredicto inválido' : !isObj(r['report']) || r['report']['kind'] !== 'zgz-driving-report' ? 'informe inválido' : !isObj(r['counts']) ? 'counts inválido' : null),
  lessonProgress: (r) => (!['available', 'in-progress', 'passed'].includes(String(r['state'])) ? 'state inválido' : !isNum(r['bestScore']) || !isNum(r['attempts']) ? 'puntuación o intentos inválidos' : null),
  profile: (r) => (r['id'] !== 'local' ? 'el perfil debe tener id «local»' : null),
};

export type Validation = { readonly ok: true; readonly data: BackupData } | { readonly ok: false; readonly errors: readonly string[] };

/** Valida la forma de los datos (copias importadas): arrays de registros con clave única y `updatedAt`. Los campos desconocidos se conservan. */
export function validateData(input: unknown): Validation {
  if (!isObj(input)) return { ok: false, errors: ['los datos no son un objeto'] };
  const errors: string[] = [];
  const out = emptyData();
  for (const c of COLLECTIONS) {
    const arr = input[c] ?? [];
    if (!Array.isArray(arr)) {
      errors.push(`${c}: no es una lista`);
      continue;
    }
    const seen = new Set<string>();
    arr.forEach((r: unknown, i: number) => {
      if (!isObj(r)) return void errors.push(`${c}[${i}]: no es un objeto`);
      const key = r[KEY_FIELD[c]];
      if (!isStr(key)) return void errors.push(`${c}[${i}]: sin ${KEY_FIELD[c]}`);
      if (seen.has(key)) return void errors.push(`${c}[${i}]: clave duplicada «${key}»`);
      seen.add(key);
      if (!isStr(r['updatedAt'])) return void errors.push(`${c}[${i}]: sin updatedAt`);
      const bad = CHECKS[c](r);
      if (bad !== null) return void errors.push(`${c}[${i}]: ${bad}`);
      (out[c] as unknown[]).push(r);
    });
  }
  return errors.length === 0 ? { ok: true, data: out } : { ok: false, errors };
}
