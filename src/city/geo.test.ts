import { describe, expect, it } from 'vitest';
import { ribbon, sectorKeys } from './geo.ts';

describe('geo', () => {
  it('calcula sectores con coordenadas negativas', () => {
    expect(sectorKeys(-1, 1500, 0)).toEqual(['-1_1']);
    expect(sectorKeys(0, 0, 1)).toHaveLength(9);
  });
  it('genera cintas con la normal hacia arriba', () => {
    const o: number[] = [];
    ribbon(o, [[0, 0], [100, 0]], 4, 0);
    expect(o).toHaveLength(18);
    const [ax, , az, bx, , bz, cx, , cz] = o as [number, number, number, number, number, number, number, number, number];
    expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(0);
  });
});
