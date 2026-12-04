import { describe, expect, it } from 'vitest';
import { assetUrl } from './assetUrl';

describe('assetUrl', () => {
  it('antepone la base del repositorio', () => {
    expect(assetUrl('data/index.json', '/zaragoza-drivesim/')).toBe('/zaragoza-drivesim/data/index.json');
  });
  it('funciona con dominio propio (base raíz)', () => {
    expect(assetUrl('data/index.json', '/')).toBe('/data/index.json');
  });
  it('normaliza barras duplicadas y bases sin barra final', () => {
    expect(assetUrl('/probe/a.bin', '/repo')).toBe('/repo/probe/a.bin');
  });
});
