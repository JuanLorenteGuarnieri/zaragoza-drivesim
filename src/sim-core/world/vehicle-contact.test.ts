import { describe, expect, it } from 'vitest';
import { boxesOverlap, boxOfVehicle } from './vehicle-contact.ts';

const box = (x: number, y: number, psi = 0) => ({ x, y, psi, hl: 2, hw: 0.9 });

describe('contacto jugador–vehículo', () => {
  it('rectángulos alineados: solapan, se rozan o están separados', () => {
    expect(boxesOverlap(box(0, 0), box(3, 0))).toBe(true);
    expect(boxesOverlap(box(0, 0), box(5, 0))).toBe(false);
    expect(boxesOverlap(box(0, 0), box(0, 2.5))).toBe(false);
    expect(boxesOverlap(box(0, 0), box(0, 1.5))).toBe(true);
  });

  it('rectángulos girados (en cruz)', () => {
    expect(boxesOverlap(box(0, 0), box(0, 0, Math.PI / 2))).toBe(true);
    expect(boxesOverlap(box(0, 0), box(4, 0, Math.PI / 2))).toBe(false);
    expect(boxesOverlap(box(0, 0), box(2.8, 0, Math.PI / 2))).toBe(true);
  });

  it('es simétrico', () => {
    for (const [a, b] of [[box(0, 0, 0.3), box(3, 1, -0.4)], [box(0, 0), box(6, 0)]] as const) expect(boxesOverlap(a, b)).toBe(boxesOverlap(b, a));
  });

  it('la caja del coche se adelanta respecto al centro de gravedad', () => {
    const b = boxOfVehicle(0, 0, 0, { front: 1.85, rear: 2.21, halfWidth: 0.89 });
    expect(b.hl).toBeCloseTo(2.03, 3);
    expect(b.x).toBeCloseTo(-0.18, 3);
    const n = boxOfVehicle(0, 0, Math.PI / 2, { front: 1.85, rear: 2.21, halfWidth: 0.89 });
    expect(n.y).toBeCloseTo(-0.18, 3);
  });
});
