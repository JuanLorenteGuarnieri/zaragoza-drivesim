import { describe, expect, it } from 'vitest';
import { buildTestAvenue, buildTestTown, validateRoadData } from '../sim-core/index.ts';
import avenueRaw from '../../data/test/test-avenue.road.json?raw';
import townRaw from '../../data/test/test-town.road.json?raw';

/** Los datos viales emitidos a `data/test/` deben ser exactamente lo que construye el código (regenerar con `npm run roads:emit`). */
describe('datos viales de prueba emitidos', () => {
  it('el pueblo de la Fase 3 coincide con su constructor y es válido', () => {
    const emitted = JSON.parse(townRaw);
    expect(emitted).toEqual(JSON.parse(JSON.stringify(buildTestTown())));
    expect(validateRoadData(emitted).ok).toBe(true);
  });

  it('la avenida de la Fase 3b coincide con su constructor y es válida', () => {
    const emitted = JSON.parse(avenueRaw);
    expect(emitted).toEqual(JSON.parse(JSON.stringify(buildTestAvenue())));
    const r = validateRoadData(emitted);
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
  });
});
