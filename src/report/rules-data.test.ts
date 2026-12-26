import { describe, expect, it } from 'vitest';
import { DGT_2026_12, validateRuleTable } from '../sim-core/index.ts';
import rulesRaw from '../../data/rules/dgt/criterios-2026-12.json?raw';
import guideRaw from '../../data/rules/dgt/guia-fallos-extraccion.txt?raw';

/** La tabla emitida a `data/rules/dgt/` debe ser exactamente la del código (regenerar con `npm run rules:emit`). */
describe('datos de criterios DGT emitidos', () => {
  it('criterios-2026-12.json coincide con la tabla del código y es válido', () => {
    const emitted = JSON.parse(rulesRaw);
    expect(emitted).toEqual(JSON.parse(JSON.stringify(DGT_2026_12)));
    expect(validateRuleTable(emitted).ok).toBe(true);
  });

  it('no declara una huella que no se haya calculado', () => {
    const emitted = JSON.parse(rulesRaw);
    expect(emitted.source.sha256).toBe('d989b9824459c1975999edca5017a9948841c8c02d2ddc8bc04a7fc54ec60dba');
    expect(emitted.source.retrievedAt).toBe('2026-12-26');
    expect(emitted.source.transcription).toBe('partial');
  });

  it('el catálogo del código coincide con la extracción de la guía (mismo nº de faltas por clave y gravedad)', () => {
    const lines = guideRaw.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#'));
    expect(lines.length).toBe(322);
    const src = new Map<string, number>();
    for (const l of lines) {
      const [k, sev] = l.split('|');
      src.set(`${k}-${sev}`, (src.get(`${k}-${sev}`) ?? 0) + 1);
    }
    const code = new Map<string, number>();
    for (const r of DGT_2026_12.rules) code.set(`${r.examKey}-${r.severity}`, (code.get(`${r.examKey}-${r.severity}`) ?? 0) + 1);
    expect(Object.fromEntries(code)).toEqual(Object.fromEntries(src));
  });
});
