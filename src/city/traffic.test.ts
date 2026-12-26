import { describe, expect, it } from 'vitest';
import { CityDrive } from './drive.ts';
import { passed, signalState } from './traffic.ts';

describe('tráfico urbano', () => {
  it('genera coches que circulan y sanciona el semáforo en rojo', () => {
    const d = new CityDrive();
    d.add('a', { buildings: [], roads: [{ pts: [[-3000, 0], [0, 0], [3000, 0]], type: 'residential' }], points: [{ p: [100, 0], type: 'traffic_signals' }] });
    d.spawn(0, 0);
    d.traffic.t = 35;
    for (let i = 0; i < 90; i++) { d.car.chassis.x = i * 0.2; d.car.chassis.u = 12; d.traffic.update(d, 1 / 60, 0); }
    expect(d.traffic.agents.length).toBeGreaterThan(0);
    expect(d.traffic.agents.some((a) => a.v > 0)).toBe(true);
    expect(d.traffic.faults.map((f) => f.text)).toContain('Rebasar un semáforo en rojo');
  });
  it('aplica el baremo y alterna fases', () => {
    expect(passed([{ cat: 'D' }])).toBe(true);
    expect(passed([{ cat: 'D' }, { cat: 'D' }])).toBe(false);
    expect([signalState(0, 0), signalState(0, Math.PI / 2)]).toEqual(['green', 'red']);
  });
});
