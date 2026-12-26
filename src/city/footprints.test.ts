import { describe, expect, it } from 'vitest';
import { footprints } from './footprints.ts';
import type { P } from './geo.ts';

const square: P[] = [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]];

describe('huellas de edificios', () => {
  it('conserva un contorno cerrado y lo normaliza', () => {
    const result = footprints([{ id: 1, pts: square, h: 12 }]);
    expect(result).toHaveLength(1);
    expect(result[0]?.ring).toHaveLength(4);
    expect(result[0]?.holes).toHaveLength(0);
    expect(result[0]?.h).toBe(12);
  });

  it('une fragmentos abiertos del mismo edificio aunque vengan en sentido inverso', () => {
    const result = footprints([
      { id: 42, pts: [[0, 0], [100, 0], [100, 100]], h: 9 },
      { id: 42, pts: [[0, 0], [0, 100], [100, 100]], h: 9 },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.ring).toHaveLength(4);
  });

  it('no une fragmentos de edificios distintos por compartir un extremo', () => {
    const result = footprints([
      { id: 1, pts: [[0, 0], [100, 0], [100, 100]], h: 9 },
      { id: 2, pts: [[100, 100], [0, 100], [0, 0]], h: 9 },
    ]);
    expect(result).toHaveLength(0);
  });

  it('conserva patios interiores y mantiene el anillo interior como hueco', () => {
    const hole: P[] = [[200, 200], [200, 400], [400, 400], [400, 200], [200, 200]];
    const result = footprints([{ id: 7, pts: [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]], holes: [hole], h: 15 }]);
    expect(result).toHaveLength(1);
    expect(result[0]?.holes).toHaveLength(1);
  });

  it('rechaza anillos con autointersecciones', () => {
    const bowTie: P[] = [[0, 0], [100, 100], [0, 100], [100, 0], [0, 0]];
    expect(footprints([{ id: 8, pts: bowTie, h: 9 }])).toHaveLength(0);
  });

  it('elimina huellas duplicadas con distinto id', () => {
    expect(footprints([{ id: 1, pts: square, h: 9 }, { id: 2, pts: [...square], h: 12 }])).toHaveLength(1);
  });
});
