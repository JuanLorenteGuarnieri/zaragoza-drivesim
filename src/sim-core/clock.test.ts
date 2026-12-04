import { describe, expect, it } from 'vitest';
import { FixedStepClock } from './clock.ts';

describe('FixedStepClock', () => {
  it('ejecuta el número de pasos que caben y conserva el resto como alpha', () => {
    const clock = new FixedStepClock(1 / 120);
    expect(clock.advance(1 / 60)).toBe(2);
    expect(clock.alpha).toBeLessThan(1e-6);
    expect(clock.advance(1 / 240)).toBe(0);
    expect(clock.alpha).toBeCloseTo(0.5, 6);
    expect(clock.advance(1 / 240)).toBe(1);
  });

  it('el total de pasos no depende de cómo se reparten los fotogramas', () => {
    const total = (frame: number): number => {
      const clock = new FixedStepClock(1 / 120);
      let steps = 0;
      for (let k = 0; k < Math.round(10 / frame); k++) steps += clock.advance(frame);
      return steps;
    };
    // 10 s a 120 Hz = 1200 pasos, con ±1 por el resto del acumulador
    for (const frame of [1 / 30, 1 / 60, 1 / 144, 0.0137]) {
      expect(Math.abs(total(frame) - 1200)).toBeLessThanOrEqual(2);
    }
  });

  it('limita los pasos por fotograma y descarta el exceso (sin espiral de la muerte)', () => {
    const clock = new FixedStepClock(1 / 120, 8);
    expect(clock.advance(0.25)).toBe(8);
    expect(clock.droppedSeconds).toBeGreaterThan(0);
    expect(clock.advance(0)).toBe(0);
  });

  it('un fotograma enorme (pestaña en segundo plano) se recorta a 0,25 s', () => {
    const clock = new FixedStepClock(1 / 120, 1000);
    expect(clock.advance(30)).toBe(30);
  });

  it('rechaza pasos no positivos', () => {
    expect(() => new FixedStepClock(0)).toThrow();
  });
});
