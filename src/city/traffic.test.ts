import { describe, expect, it } from 'vitest';
import { CityDrive } from './drive.ts';
import { passed, signalState, type Agent, type Edge } from './traffic.ts';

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

  it('repite el tráfico con la misma semilla', () => {
    const run = (): number[][] => {
      const d = new CityDrive();
      d.traffic.setSeed(12345);
      d.add('a', { buildings: [], roads: [{ pts: [[-3000, 0], [0, 0], [3000, 0]], type: 'residential' }, { pts: [[0, -3000], [0, 0], [0, 3000]], type: 'residential' }] });
      d.spawn(0, 0);
      for (let i = 0; i < 80; i++) d.traffic.update(d, 1 / 20, 0);
      return d.traffic.agents.map((a) => [a.x, a.y, a.v, a.psi]);
    };
    expect(run()).toEqual(run());
  });

  it('un agente que llega al final de una vía sin salida se detiene sin desaparecer', () => {
    const d = new CityDrive();
    d.add('a', { buildings: [], roads: [{ pts: [[-1000, 0], [1000, 0]], type: 'residential' }] });
    d.spawn(0, 0);
    d.traffic.update(d, 1 / 60, 0); // construye el grafo local
    const e: Edge = { a: [200, 100], b: [210, 100], len: 10, psi: 0, v0: 10, lanes: 1, laneW: 3.25, half: 3, oneway: true, rank: 2 };
    const agent: Agent = { e, s: 9.9, v: 5, x: 209.9, y: 100, psi: 0, wait: 0, passed: '', lane: 0, id: 700, route: [], turn: 0, brake: false };
    d.traffic.agents = [agent];
    d.traffic.update(d, 0.1, 0);
    expect(d.traffic.agents).toContain(agent);
    expect(Number.isFinite(agent.x)).toBe(true);
    expect(agent.x).toBeCloseTo(210, 1);
    expect(agent.v).toBe(0);
    expect(agent.brake).toBe(true);
  });

  it('aplica el baremo y alterna fases', () => {
    expect(passed([{ cat: 'D' }])).toBe(true);
    expect(passed([{ cat: 'D' }, { cat: 'D' }])).toBe(false);
    expect([signalState(0, 0), signalState(0, Math.PI / 2)]).toEqual(['green', 'red']);
  });
});
