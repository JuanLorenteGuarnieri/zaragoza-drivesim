import { describe, expect, it } from 'vitest';
import { PHYSICS_HZ } from './index';

describe('sim-core', () => {
  it('declara una frecuencia de física positiva', () => {
    expect(PHYSICS_HZ).toBeGreaterThan(0);
  });
});
