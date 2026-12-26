import { describe, expect, it } from 'vitest';
import { speedLimit } from './limits.ts';

describe('speedLimit', () => {
  it('respeta la etiqueta y aplica los genéricos 30/50', () => {
    expect(speedLimit({ type: 'primary', maxspeed: '40' })).toEqual({ kmh: 40, inferred: false });
    expect(speedLimit({ type: 'residential', lanes: 2 }).kmh).toBe(30);
    expect(speedLimit({ type: 'primary', lanes: 2, oneway: 'yes' }).kmh).toBe(50);
    expect(speedLimit({ type: 'motorway' }).kmh).toBe(0);
  });
});
