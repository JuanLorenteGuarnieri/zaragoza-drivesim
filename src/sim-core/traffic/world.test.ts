import { describe, expect, it } from 'vitest';
import { DEGRADATION_LEVELS, PerformanceGovernor } from './governor.ts';
import { gridWorld } from './testing.ts';
import { AGENT_STRIDE, PED_STRIDE, TrafficWorld } from './world.ts';

describe('Fase 4 · gobernador de rendimiento', () => {
  it('la escala de degradación renuncia primero a lo menos visible y es monótona', () => {
    const L = DEGRADATION_LEVELS;
    expect(L[0]).toMatchObject({ traffic: 1, pedestrians: 1, mobil: true });
    for (let i = 1; i < L.length; i++) {
      expect(L[i]!.traffic).toBeLessThanOrEqual(L[i - 1]!.traffic);
      expect(L[i]!.pedestrians).toBeLessThanOrEqual(L[i - 1]!.pedestrians);
      expect(L[i]!.lodNearM).toBeLessThanOrEqual(L[i - 1]!.lodNearM);
    }
    // se reducen antes los peatones que el tráfico, y los cambios de carril antes de eliminar vehículos a la mitad
    expect(L[1]!.pedestrians).toBeLessThan(L[1]!.traffic);
    expect(L.findIndex((l) => !l.mobil)).toBeGreaterThanOrEqual(3);
  });

  it('con un coste sostenido por encima del presupuesto baja de nivel hasta el mínimo, con enfriamiento entre cambios', () => {
    const g = new PerformanceGovernor({ budgetMs: 4, downAfter: 20, cooldown: 40 });
    const changeAt: number[] = [];
    for (let i = 0; i < 1000; i++) if (g.record(10)) changeAt.push(i);
    expect(g.level).toBe(DEGRADATION_LEVELS.length - 1);
    expect(changeAt.length).toBe(DEGRADATION_LEVELS.length - 1);
    for (let i = 1; i < changeAt.length; i++) expect(changeAt[i]! - changeAt[i - 1]!).toBeGreaterThanOrEqual(40);
  });

  it('con holgura sostenida sube de nivel poco a poco y vuelve al completo', () => {
    const g = new PerformanceGovernor({ budgetMs: 4, downAfter: 10, upAfter: 100, cooldown: 10 });
    for (let i = 0; i < 400; i++) g.record(10);
    const peak = g.level;
    expect(peak).toBeGreaterThanOrEqual(3);
    let last = peak;
    let monotone = true;
    for (let i = 0; i < 5000; i++) {
      g.record(0.5);
      if (g.level > last) monotone = false;
      last = g.level;
    }
    expect(monotone).toBe(true);
    expect(g.level).toBe(0);
  });

  it('en la franja intermedia (entre el 60 % y el 100 % del presupuesto) no oscila: se mantiene', () => {
    const g = new PerformanceGovernor({ budgetMs: 4 });
    for (let i = 0; i < 100; i++) g.record(10);
    for (let i = 0; i < 400; i++) g.record(3); // la media móvil se asienta en la franja y cualquier ajuste pendiente se produce
    const level = g.level;
    const changes = g.changes;
    for (let i = 0; i < 3000; i++) g.record(3);
    expect(g.level).toBe(level);
    expect(g.changes).toBe(changes);
  });

  it('un pico aislado no cambia de nivel', () => {
    const g = new PerformanceGovernor({ budgetMs: 4 });
    for (let i = 0; i < 500; i++) g.record(i % 100 === 50 ? 60 : 1);
    expect(g.level).toBe(0);
  });
});

describe('Fase 4 · mundo', () => {
  /** Reloj falso: cada paso del mundo «cuesta» `cost.value` ms (el mundo lo lee dos veces por paso). */
  const fakeClock = (cost: { value: number }) => {
    let n = 0;
    return () => (n++ % 2 === 0 ? 0 : cost.value);
  };

  it('avanza con pasos fijos independientes del dt del llamante: 1 s a 60 Hz = 20 pasos de tráfico', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { autoSpawn: false, targetAgents: 0 }, pedestrians: { targetPedestrians: 0 }, governed: false });
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(w.time).toBeGreaterThan(0.94);
    expect(w.time).toBeLessThanOrEqual(1.0001);
    const w2 = new TrafficWorld(net, sig, { traffic: { autoSpawn: false, targetAgents: 0 }, pedestrians: { targetPedestrians: 0 }, governed: false });
    for (let i = 0; i < 10; i++) w2.step(0.1);
    expect(w2.time).toBeCloseTo(1, 6);
  });

  it('con coste alto reduce el objetivo de vehículos y peatones y apaga los cambios de carril; con coste bajo lo restablece', () => {
    const { net, sig } = gridWorld();
    const cost = { value: 10 };
    const w = new TrafficWorld(net, sig, { traffic: { seed: 2, targetAgents: 100, mobil: true }, pedestrians: { seed: 2, targetPedestrians: 80 }, governor: { downAfter: 5, upAfter: 20, cooldown: 3, budgetMs: 4 } }, fakeClock(cost));
    w.populate();
    expect(w.traffic.targetAgents).toBe(100);
    for (let i = 0; i < 400; i++) w.step(0.05);
    expect(w.governor.level).toBe(DEGRADATION_LEVELS.length - 1);
    expect(w.traffic.targetAgents).toBe(25);
    expect(w.pedestrians.targetPedestrians).toBe(8);
    expect(w.traffic.cfg.mobil).toBe(false);
    expect(w.traffic.cfg.lodNearM).toBeLessThanOrEqual(60);
    cost.value = 0.2;
    for (let i = 0; i < 1500; i++) w.step(0.05);
    expect(w.governor.level).toBe(0);
    expect(w.traffic.targetAgents).toBe(100);
    expect(w.pedestrians.targetPedestrians).toBe(80);
    expect(w.traffic.cfg.mobil).toBe(true);
  });

  it('sin gobernador (governed: false) el objetivo no se reduce nunca', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 2, targetAgents: 40 }, governed: false }, fakeClock({ value: 100 }));
    for (let i = 0; i < 200; i++) w.step(0.05);
    expect(w.governor.level).toBe(0);
    expect(w.traffic.targetAgents).toBe(40);
  });

  it('writeAgents y writePedestrians escriben las poses en arrays planos con su disposición y respetan la capacidad', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 4, targetAgents: 30, mobil: false }, pedestrians: { seed: 4, targetPedestrians: 20 }, governed: false });
    w.populate();
    for (let i = 0; i < 100; i++) w.step(0.05);
    const out = new Float32Array(AGENT_STRIDE * 100);
    const n = w.writeAgents(out);
    expect(n).toBe(w.traffic.count);
    const a = w.traffic.agents[0]!;
    expect(out[0]).toBe(a.id);
    expect(out[1]).toBeCloseTo(a.x, 2);
    expect(out[2]).toBeCloseTo(a.y, 2);
    expect(out[4]).toBeCloseTo(a.v, 3);
    expect(out[5]).toBeCloseTo(a.length, 3);
    // capacidad menor que la población
    expect(w.writeAgents(new Float32Array(AGENT_STRIDE * 5))).toBe(5);
    const po = new Float32Array(PED_STRIDE * 50);
    expect(w.writePedestrians(po)).toBe(w.pedestrians.count);
    const p = w.pedestrians.peds[0]!;
    expect(po[0]).toBe(p.id);
    expect(po[1]).toBeCloseTo(p.x, 2);
    expect([0, 1, 2]).toContain(po[4]);
  });

  it('el mundo con la misma semilla evoluciona igual (reproducibilidad)', () => {
    const run = (seed: number): string => {
      const { net, sig } = gridWorld();
      const w = new TrafficWorld(net, sig, { traffic: { seed, targetAgents: 40, mobil: false }, pedestrians: { seed, targetPedestrians: 30 }, governed: false });
      w.populate();
      for (let i = 0; i < 600; i++) w.step(0.05);
      return JSON.stringify([w.traffic.agents.map((a) => [a.id, Math.round(a.s * 100)]), w.pedestrians.peds.map((p) => [p.id, Math.round(p.x * 100)])]);
    };
    expect(run(8)).toBe(run(8));
    expect(run(8)).not.toBe(run(9));
  });

  it('startTime alinea el reloj del mundo (los semáforos dependen de él)', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { startTime: 100, governed: false });
    expect(w.time).toBe(100);
    w.step(1);
    expect(w.time).toBeCloseTo(101, 6);
  });
});
