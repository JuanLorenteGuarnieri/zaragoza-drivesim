import { describe, expect, it } from 'vitest';
import { idmAccel, idmFree, MAX_BRAKE, sampleIdm, stoppingDistance } from './idm.ts';
import type { IdmParams } from './idm.ts';
import { DEFAULT_MOBIL, mobilDecision, mobilGain, mobilSafe } from './mobil.ts';
import { Rng } from './rng.ts';

const P: IdmParams = { speedFactor: 1, T: 1.5, s0: 2, a: 1.4, b: 2 };
const V0 = 13.9;

describe('IDM', () => {
  it('en vía libre acelera desde parado y converge a la velocidad deseada sin superarla', () => {
    let v = 0;
    let vmax = 0;
    for (let i = 0; i < 4000; i++) {
      v += idmFree(P, v, V0) * 0.05;
      vmax = Math.max(vmax, v);
    }
    expect(v).toBeGreaterThan(V0 - 0.1);
    expect(vmax).toBeLessThanOrEqual(V0 + 1e-6);
    expect(idmFree(P, 0, V0)).toBeCloseTo(P.a, 5);
  });

  it('si va por encima de la velocidad deseada, frena', () => {
    expect(idmFree(P, V0 * 1.2, V0)).toBeLessThan(0);
  });

  it('siguiendo a un líder a velocidad constante converge a la separación de equilibrio (s0 + v·T) / √(1 − (v/v0)⁴)', () => {
    const vl = 8;
    let v = 13.9;
    let gap = 60;
    for (let i = 0; i < 8000; i++) {
      v = Math.max(0, v + idmAccel(P, v, V0, gap, vl) * 0.05);
      gap += (vl - v) * 0.05;
    }
    const expected = (P.s0 + P.T * vl) / Math.sqrt(1 - Math.pow(vl / V0, 4));
    expect(v).toBeCloseTo(vl, 1);
    expect(gap).toBeGreaterThan(expected - 1);
    expect(gap).toBeLessThan(expected + 1);
  });

  it('se detiene detrás de un obstáculo inmóvil sin tocarlo y deja ≈ s0 de hueco', () => {
    for (const [v0, gap0] of [[13.9, 80], [8, 30], [13.9, 45]] as const) {
      let v: number = v0;
      let gap: number = gap0;
      let minGap = Infinity;
      for (let i = 0; i < 4000 && v > 0; i++) {
        v = Math.max(0, v + idmAccel(P, v, V0, gap, 0) * 0.05);
        gap -= v * 0.05;
        minGap = Math.min(minGap, gap);
      }
      expect(minGap).toBeGreaterThan(0.3);
      expect(gap).toBeGreaterThan(0.5);
      expect(gap).toBeLessThan(P.s0 + 1.5);
    }
  });

  it('la deceleración nunca excede la frenada de emergencia (6,5 m/s²), aunque el hueco sea nulo', () => {
    expect(idmAccel(P, 20, V0, 0.01, 0)).toBe(-MAX_BRAKE);
    expect(idmAccel(P, 20, V0, 3, 0)).toBeGreaterThanOrEqual(-MAX_BRAKE);
  });

  it('un líder más lento que se acerca frena más que uno a la misma velocidad', () => {
    expect(idmAccel(P, 13, V0, 25, 5)).toBeLessThan(idmAccel(P, 13, V0, 25, 13));
  });

  it('stoppingDistance: reacción + v²/(2·decel)', () => {
    expect(stoppingDistance(10, 3, 0.5)).toBeCloseTo(5 + 100 / 6, 6);
    expect(stoppingDistance(0)).toBe(0);
  });

  it('sampleIdm: factor ≤ 1 (nunca excede el límite), T ≥ 1,3 s y es reproducible', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    for (let i = 0; i < 200; i++) {
      const p = sampleIdm(a);
      expect(p).toEqual(sampleIdm(b));
      expect(p.speedFactor).toBeGreaterThanOrEqual(0.85);
      expect(p.speedFactor).toBeLessThanOrEqual(1);
      expect(p.T).toBeGreaterThanOrEqual(1.3);
    }
  });
});

describe('MOBIL', () => {
  const base = { meOld: -1, meNew: 0.5, newFollowerOld: 0.4, newFollowerNew: 0.2, oldFollowerOld: -0.2, oldFollowerNew: 0 };

  it('seguro si ni el nuevo seguidor ni uno mismo frenan más de bSafe', () => {
    expect(mobilSafe(DEFAULT_MOBIL, base)).toBe(true);
    expect(mobilSafe(DEFAULT_MOBIL, { ...base, newFollowerNew: -3.5 })).toBe(false);
    expect(mobilSafe(DEFAULT_MOBIL, { ...base, meNew: -3.1 })).toBe(false);
  });

  it('la ganancia suma la propia y la cortesía por los vecinos; el sesgo favorece la derecha', () => {
    const right = mobilGain(DEFAULT_MOBIL, base, true);
    const left = mobilGain(DEFAULT_MOBIL, base, false);
    expect(right - left).toBeCloseTo(2 * DEFAULT_MOBIL.biasRight, 6);
    // 1,5 propios + 0,2·(−0,2 + 0,2) + sesgo
    expect(right).toBeCloseTo(1.5 + DEFAULT_MOBIL.biasRight, 6);
  });

  it('decide cambiar solo si es seguro y la ganancia supera el umbral', () => {
    expect(mobilDecision(DEFAULT_MOBIL, base, true)).toBe(true);
    expect(mobilDecision(DEFAULT_MOBIL, { ...base, meNew: -0.9 }, false)).toBe(false); // ganancia ≈ 0,1 − 0,15 < umbral
    expect(mobilDecision(DEFAULT_MOBIL, { ...base, newFollowerNew: -4 }, true)).toBe(false); // inseguro aunque la ganancia sea alta
  });

  it('un seguidor al que se le estorba mucho (cortesía) puede anular un cambio egoísta', () => {
    const selfish = { meOld: -0.5, meNew: 0.2, newFollowerOld: 0.5, newFollowerNew: -2.8, oldFollowerOld: 0, oldFollowerNew: 0 };
    expect(mobilDecision({ ...DEFAULT_MOBIL, politeness: 0 }, selfish, true)).toBe(true);
    expect(mobilDecision({ ...DEFAULT_MOBIL, politeness: 1 }, selfish, false)).toBe(false);
  });
});

describe('Rng', () => {
  it('es determinista, uniforme en [0,1) y weighted respeta los pesos', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
    const r = new Rng(1);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      sum += x;
    }
    expect(sum / 10000).toBeGreaterThan(0.48);
    expect(sum / 10000).toBeLessThan(0.52);
    const w = new Rng(3);
    const counts = [0, 0, 0];
    for (let i = 0; i < 6000; i++) counts[w.weighted([1, 2, 3])]!++;
    expect(counts[2]!).toBeGreaterThan(counts[1]!);
    expect(counts[1]!).toBeGreaterThan(counts[0]!);
  });
});
