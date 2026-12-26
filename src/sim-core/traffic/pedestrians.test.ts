import { describe, expect, it } from 'vitest';
import { RoadNetwork } from '../road/network.ts';
import { PedestrianSystem } from './pedestrians.ts';
import { gridWorld, newOracle, runWorld, summarize } from './testing.ts';
import { TrafficWorld } from './world.ts';

const dist = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
};

describe('Fase 4 · peatones', () => {
  const { net, sig, data } = gridWorld();
  const nodes = new Map(data.pedestrianGraph!.nodes.map((n) => [n.id, n]));
  const segments = data.pedestrianGraph!.links.map((l) => [nodes.get(l.from)!, nodes.get(l.to)!] as const);

  it('colocan a los peatones donde se pide y siempre caminan por el grafo (aceras y pasos)', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 2, targetPedestrians: 80 });
    expect(ps.populate(80)).toBe(80);
    let worst = 0;
    for (let k = 0; k < 1200; k++) {
      ps.step(0.1, k * 0.1);
      if (k % 20 === 0) {
        for (const p of ps.peds) {
          const d = Math.min(...segments.map(([a, b]) => dist(a.x, a.y, b.x, b.y, p.x, p.y)));
          worst = Math.max(worst, d);
        }
      }
    }
    expect(ps.count).toBe(80);
    expect(worst).toBeLessThan(0.05);
    expect(ps.stats.crossings).toBeGreaterThan(20);
  });

  it('en un paso semaforizado solo empiezan a cruzar con su fase peatonal en verde', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 7, targetPedestrians: 150, crossProbability: 0.8 });
    ps.populate(150);
    let startsOnSignal = 0;
    let violations = 0;
    for (let k = 0; k < 2400; k++) {
      const t = k * 0.1;
      ps.step(0.1, t);
      for (const p of ps.peds) {
        if (p.state === 'crossing' && p.s < 0.3 && p.link.group !== undefined) {
          startsOnSignal++;
          if (sig.stateOf(p.link.group, t) !== 'green') violations++;
        }
      }
    }
    expect(startsOnSignal).toBeGreaterThan(10);
    expect(violations).toBe(0);
  });

  it('un peatón que espera sin derecho a cruzar (fase en rojo) no se comunica al evaluador; el que lo reclama, sí', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 9, targetPedestrians: 150, crossProbability: 0.9 });
    ps.populate(150);
    let sawHeldBack = 0;
    let sawEntitled = 0;
    for (let k = 0; k < 1500; k++) {
      ps.step(0.1, k * 0.1);
      const ids = new Set(ps.forEngine().map((e) => e.id));
      for (const p of ps.peds) {
        if (p.state === 'waiting' && !p.entitled) {
          sawHeldBack++;
          expect(ids.has(`ped${p.id}`)).toBe(false);
        } else if (p.state === 'waiting') {
          sawEntitled++;
          expect(ids.has(`ped${p.id}`)).toBe(true);
        }
      }
    }
    expect(sawHeldBack).toBeGreaterThan(0);
    expect(sawEntitled).toBeGreaterThan(0);
  });

  it('el peatón de escenario espera junto al paso, reclama el derecho 1,5 s antes y cruza exactamente en el instante fijado', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 1, targetPedestrians: 0 });
    const p = ps.spawnScenario('ZH0_0', 'start', 10)!;
    expect(p).not.toBeNull();
    const seen: Array<[number, string, boolean]> = [];
    let startedAt = -1;
    let finishedAt = -1;
    for (let k = 0; k <= 300; k++) {
      const t = k * 0.1;
      ps.step(0.1, t);
      if (startedAt < 0 && p.state === 'crossing') startedAt = t;
      if (startedAt >= 0 && finishedAt < 0 && p.state === 'walking') finishedAt = t;
      if (k % 10 === 0) seen.push([Math.round(t * 10) / 10, p.state, ps.forEngine().length > 0]);
    }
    expect(seen.find(([t]) => t === 5)).toEqual([5, 'waiting', false]);
    expect(seen.find(([t]) => t === 9)).toEqual([9, 'waiting', true]);
    expect(startedAt).toBeGreaterThanOrEqual(10);
    expect(startedAt).toBeLessThan(10.3);
    // el paso mide 10 m y camina a 1,3 m/s
    expect(finishedAt - startedAt).toBeGreaterThan(7);
    expect(finishedAt - startedAt).toBeLessThan(8.5);
    expect(ps.stats.crossings).toBe(1);
    expect(ps.isOccupied('ZH0_0')).toBe(false);
  });

  it('el paso figura como ocupado mientras alguien cruza o reclama cruzar', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 1, targetPedestrians: 0 });
    ps.spawnScenario('ZH0_0', 'start', 5);
    let occupiedBefore = false;
    let occupiedDuring = false;
    for (let k = 0; k <= 250; k++) {
      const t = k * 0.1;
      ps.step(0.1, t);
      if (k === 20) occupiedBefore = ps.isOccupied('ZH0_0');
      if (k === 80) occupiedDuring = ps.isOccupied('ZH0_0');
    }
    expect(occupiedBefore).toBe(false);
    expect(occupiedDuring).toBe(true);
    expect(ps.isOccupied('ZH0_0')).toBe(false);
  });

  it('con un foco (el jugador) elimina a los peatones lejanos y genera nuevos en el anillo exterior, manteniendo la población', () => {
    const ps = new PedestrianSystem(net, sig, { seed: 5, targetPedestrians: 60, lodNearM: 150, lodFarM: 300 });
    ps.setFocus({ x: 0, y: 0 });
    ps.populate(60);
    for (let k = 0; k < 1200; k++) ps.step(0.1, k * 0.1);
    expect(ps.count).toBeGreaterThanOrEqual(40);
    expect(ps.count).toBeLessThanOrEqual(63);
    for (const p of ps.peds) expect(Math.hypot(p.x, p.y)).toBeLessThan(300 * 1.15 + 30);
    expect(ps.stats.culled + ps.stats.spawned).toBeGreaterThan(60);
  });

  it('es reproducible por semilla', () => {
    const snap = (seed: number): string => {
      const ps = new PedestrianSystem(net, sig, { seed, targetPedestrians: 60 });
      ps.populate(60);
      for (let k = 0; k < 600; k++) ps.step(0.1, k * 0.1);
      return JSON.stringify(ps.peds.map((p) => [p.id, Math.round(p.x * 100), Math.round(p.y * 100), p.state]));
    };
    expect(snap(3)).toBe(snap(3));
    expect(snap(3)).not.toBe(snap(4));
  });

  it('sin grafo peatonal no hay peatones (y no falla)', () => {
    const noGraph = { ...data } as { pedestrianGraph?: unknown };
    delete noGraph.pedestrianGraph;
    const ps = new PedestrianSystem(new RoadNetwork(noGraph as typeof data), sig, { targetPedestrians: 20 });
    ps.step(0.1, 0);
    expect(ps.count).toBe(0);
  });
});

describe('Fase 4 · el tráfico cede a los peatones', () => {
  it('un vehículo que se acerca a un paso con un peatón de escenario se detiene, el peatón cruza y el vehículo pasa después; el evaluador no detecta nada', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 1, autoSpawn: false, mobil: false, targetAgents: 0 }, pedestrians: { seed: 1, targetPedestrians: 0 }, governed: false });
    const car = w.traffic.spawnAt('H0_0f', 5, { v: 10, idm: { speedFactor: 1 } })!;
    const ped = w.pedestrians.spawnScenario('ZH0_0', 'start', 3)!;
    let minV = Infinity;
    let pedDone = -1;
    let carPast = -1;
    const r = runWorld(w, 45, {
      oracle: newOracle(net, sig),
      onTick: (t) => {
        if (car.seg.id === 'H0_0f' && car.s > 25 && car.s < 52) minV = Math.min(minV, car.v);
        if (pedDone < 0 && ped.state === 'walking') pedDone = t;
        if (carPast < 0 && car.seg.id !== 'H0_0f') carPast = t;
      },
    });
    expect(summarize(r.events)).toEqual({});
    expect(r.pedestrianHits).toBe(0);
    expect(r.crossings).toBe(1);
    expect(minV).toBeLessThan(0.5);
    expect(pedDone).toBeGreaterThan(0);
    expect(carPast).toBeGreaterThanOrEqual(pedDone - 0.5);
  });

  it('con tráfico real y peatones aleatorios, los vehículos no atropellan a nadie ni cometen faltas de prioridad peatonal (180 s)', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 21, targetAgents: 120, mobil: false }, pedestrians: { seed: 21, targetPedestrians: 80, crossProbability: 0.7 }, governed: false });
    w.populate();
    const r = runWorld(w, 180, { oracle: newOracle(net, sig) });
    expect(r.pedestrianHits).toBe(0);
    expect(r.crossings).toBeGreaterThan(80);
    const ev = summarize(r.events);
    for (const k of ['PEDESTRIAN_PRIORITY', 'PEDESTRIAN_WAITING', 'CYCLIST_PRIORITY']) expect(ev[k], k).toBeUndefined();
  }, 120000);
});
