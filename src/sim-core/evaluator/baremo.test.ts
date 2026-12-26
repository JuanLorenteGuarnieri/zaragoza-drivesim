import { describe, expect, it } from 'vitest';
import { baremoTrigger, verdictOf } from './baremo.ts';
import { DGT_2026_12 } from './dgt-2026-12.ts';

const B = DGT_2026_12.baremo;
const v = (E: number, D: number, L: number) => verdictOf({ E, D, L }, B);

describe('baremo (documento oficial 🟢): NO APTO con 1 E, 2 D, 1 D + 5 L o 10 L', () => {
  it('sin faltas es APTO', () => expect(v(0, 0, 0)).toBe('APTO'));
  it('una eliminatoria basta', () => {
    expect(v(1, 0, 0)).toBe('NO APTO');
    expect(baremoTrigger({ E: 1, D: 0, L: 0 }, B)).toBe('1 falta eliminatoria');
    expect(baremoTrigger({ E: 2, D: 0, L: 0 }, B)).toBe('2 faltas eliminatorias');
  });
  it('un deficiente solo es APTO; dos son NO APTO', () => {
    expect(v(0, 1, 0)).toBe('APTO');
    expect(v(0, 2, 0)).toBe('NO APTO');
  });
  it('1 deficiente + 4 leves es APTO; + 5 leves es NO APTO', () => {
    expect(v(0, 1, 4)).toBe('APTO');
    expect(v(0, 1, 5)).toBe('NO APTO');
    expect(baremoTrigger({ E: 0, D: 1, L: 5 }, B)).toBe('1 deficiente y 5 leves');
  });
  it('9 leves es APTO; 10 son NO APTO; 5 leves sin deficiente es APTO', () => {
    expect(v(0, 0, 9)).toBe('APTO');
    expect(v(0, 0, 10)).toBe('NO APTO');
    expect(v(0, 0, 5)).toBe('APTO');
    expect(baremoTrigger({ E: 0, D: 0, L: 10 }, B)).toBe('10 faltas leves');
  });
  it('sin disparador devuelve null', () => expect(baremoTrigger({ E: 0, D: 0, L: 3 }, B)).toBeNull());
});
