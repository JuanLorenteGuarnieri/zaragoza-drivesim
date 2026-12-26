import { describe, expect, it } from 'vitest';
import { RoadNetwork } from '../road/network.ts';
import { findRoute } from '../road/route.ts';
import { SignalSystem } from '../road/signal.ts';
import { buildTestGrid } from '../road/synthetic-grid.ts';
import { avenueWorld, townWorld } from '../road/testing.ts';
import { validateRoadData } from '../road/validate.ts';
import { TrafficSystem } from './traffic.ts';
import type { TrafficConfig } from './traffic.ts';
import { gridWorld, newOracle, runTraffic, summarize } from './testing.ts';

/** Sistema sin aparición automática ni cambios de carril: los escenarios colocan a mano a sus agentes. */
const mk = (net: RoadNetwork, sig: SignalSystem, cfg: Partial<TrafficConfig> = {}): TrafficSystem => new TrafficSystem(net, sig, { seed: 1, autoSpawn: false, mobil: false, targetAgents: 0, ...cfg });

describe('Fase 4 · la malla sintética', () => {
  it('es válida, sin avisos, y su grafo peatonal es conexo', () => {
    const data = buildTestGrid();
    const r = validateRoadData(data);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(data.lanes.length).toBeGreaterThan(100);
    expect(data.signalPlans.length).toBeGreaterThan(5);
    expect(data.pedestrianGraph!.nodes.length).toBeGreaterThan(300);
    expect(data.pedestrianGraph!.links.filter((l) => l.kind === 'crossing').length).toBeGreaterThan(40);
  });

  it('es determinista: la misma semilla produce los mismos datos', () => {
    expect(JSON.stringify(buildTestGrid({ seed: 3 }))).toBe(JSON.stringify(buildTestGrid({ seed: 3 })));
    expect(JSON.stringify(buildTestGrid({ seed: 3 }))).not.toBe(JSON.stringify(buildTestGrid({ seed: 4 })));
  });
});

describe('Fase 4 · seguimiento de carril', () => {
  it('un seguidor se estabiliza detrás de un líder lento sin chocar y respetando la distancia de seguridad', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig);
    const lead = tr.spawnAt('AE2', 100, { v: 5, idm: { speedFactor: 0.4 } })!;
    const fol = tr.spawnAt('AE2', 20, { v: 13, idm: { speedFactor: 1 } })!;
    let minGap = Infinity;
    let dv = 99;
    const r = runTraffic(tr, 40, {
      oracle: newOracle(net, sig),
      onTick: (t) => {
        if (lead.seg === fol.seg) minGap = Math.min(minGap, lead.s - fol.s - (lead.length + fol.length) / 2);
        if (t > 20 && t < 28) dv = Math.min(dv, Math.abs(fol.v - lead.v));
      },
    });
    expect(r.collisions).toBe(0);
    expect(minGap).toBeGreaterThan(2);
    expect(dv).toBeLessThan(1);
    expect(summarize(r.events)).toEqual({});
  });

  it('no hay dos agentes que se solapen en una calle larga con mucho tráfico en cadena', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig);
    for (let i = 0; i < 6; i++) tr.spawnAt('AE2', 10 + i * 30, { v: 10 });
    const r = runTraffic(tr, 30, { oracle: newOracle(net, sig) });
    expect(r.collisions).toBe(0);
  });
});

describe('Fase 4 · STOP', () => {
  it('el agente se detiene por completo ante la línea de un STOP, continúa después y el evaluador no detecta nada', () => {
    const { net, sig } = gridWorld();
    const route = findRoute(net, 'V1_0b', 'VS1b')!; // J1_0: la calle N–S hace STOP
    const stopS = net.connections.get('J1_0_NS')!.stopS;
    const tr = mk(net, sig);
    const a = tr.spawnAt('V1_0b', 15, { v: 10, route: route.ids })!;
    let minV = Infinity;
    const r = runTraffic(tr, 80, {
      oracle: newOracle(net, sig),
      onTick: () => {
        if (a.seg.id === 'V1_0b' && a.s + a.length / 2 > stopS - 8) minV = Math.min(minV, a.v);
      },
    });
    expect(minV).toBeLessThan(0.2);
    expect(summarize(r.events)).toEqual({});
    expect(tr.stats.despawned).toBe(1);
    expect(tr.count).toBe(0);
  });
});

describe('Fase 4 · semáforos', () => {
  const { net, sig } = gridWorld();
  const route = findRoute(net, 'VS0f', 'V0_0f')!; // J0_0 con semáforos, de sur a norte (grupo J0_0_NS)

  it('el agente nunca entra en el cruce con su grupo en rojo, a cualquier hora de llegada', () => {
    for (const t0 of [0, 14, 29, 44, 58]) {
      const tr = mk(net, sig);
      const a = tr.spawnAt('VS0f', 8, { v: 8, route: route.ids })!;
      let entered: number | undefined;
      const r = runTraffic(tr, 140, {
        t0,
        oracle: newOracle(net, sig),
        onTick: (t) => {
          if (entered === undefined && a.seg.isConn) entered = t;
        },
      });
      expect(summarize(r.events), `llegada con t0 = ${t0}`).toEqual({});
      expect(entered).toBeDefined();
      expect(sig.stateOf('J0_0_NS', entered as number)).not.toBe('red');
    }
  });

  describe('ámbar', () => {
    // J1_2 (semáforos), de oeste a este; grupo J1_2_EW. El criterio es el de AMBER_RUN: distancia del centro a la línea ≥ v·1 s + v²/(2·3,05)
    const r12 = findRoute(net, 'H0_2f', 'H1_2f')!;
    const sLine = net.connections.get('J1_2_WE')!.stopS;
    const group = 'J1_2_EW';
    let tA = 0;
    for (let t = 20; t < 200; t += 0.05) if (sig.stateOf(group, t) === 'green' && sig.stateOf(group, t + 0.05) === 'amber') {
      tA = t + 0.05;
      break;
    }
    const approach = (d: number) => {
      const tr = mk(net, sig, { seed: 5 });
      const a = tr.spawnAt('H0_2f', sLine - d - 13.9, { v: 13.9, idm: { speedFactor: 1 }, route: r12.ids })!;
      let entered: number | undefined;
      let minV = Infinity;
      const rep = runTraffic(tr, 40, {
        t0: tA - 1,
        oracle: newOracle(net, sig),
        onTick: (t) => {
          // instante (al fotograma) en que el centro cruza la línea de detención: es lo que juzga el evaluador, no la entrada en el movimiento
          if (entered === undefined && (a.seg.isConn || (a.seg.id === 'H0_2f' && a.s >= sLine))) entered = t - 0.05;
          if (a.seg.id === 'H0_2f' && a.s > sLine - 12) minV = Math.min(minV, a.v);
        },
      });
      return { rep, entered, minV };
    };

    it('con tiempo de sobra para parar (60 m a 50 km/h, hacen falta ≈ 46 m) se detiene ante la línea', () => {
      expect(tA).toBeGreaterThan(0);
      const { rep, minV } = approach(60);
      expect(summarize(rep.events)).toEqual({});
      expect(minV).toBeLessThan(0.3);
    });

    it('con la línea a 12 m ya no puede parar y la cruza en ámbar sin falta', () => {
      const { rep, entered } = approach(12);
      expect(summarize(rep.events)).toEqual({});
      expect(entered).toBeDefined();
      expect(sig.stateOf(group, entered as number)).not.toBe('red');
    });

    it('en la zona dilema (38 m: no cabe frenar con comodidad) no comete ni AMBER_RUN ni RED_LIGHT: o cruza a tiempo o frena', () => {
      const { rep, entered, minV } = approach(38);
      expect(summarize(rep.events)).toEqual({});
      expect(entered !== undefined || minV < 0.3).toBe(true);
      if (entered !== undefined) expect(sig.stateOf(group, entered)).not.toBe('red');
    });
  });
});

describe('Fase 4 · prioridad y ceda', () => {
  it('el vehículo de la calle secundaria (ceda) deja pasar al de la principal que llega a la vez', () => {
    const { net, sig } = gridWorld();
    const tr = mk(net, sig);
    // J2_0: la E–O tiene prioridad y la N–S cede
    const rMain = findRoute(net, 'H1_0f', 'H2_0f')!;
    const rMinor = findRoute(net, 'VS2f', 'V2_0f')!;
    const main = tr.spawnAt('H1_0f', 50, { v: 12, route: rMain.ids })!;
    const minor = tr.spawnAt('VS2f', 40, { v: 8, route: rMinor.ids })!;
    const enter = new Map<number, number>();
    const r = runTraffic(tr, 30, {
      oracle: newOracle(net, sig),
      onTick: (t) => {
        for (const a of [main, minor]) if (a.seg.isConn && !enter.has(a.id)) enter.set(a.id, t);
      },
    });
    expect(summarize(r.events)).toEqual({});
    expect(r.collisions).toBe(0);
    expect(enter.has(main.id) && enter.has(minor.id)).toBe(true);
    expect(enter.get(main.id)!).toBeLessThanOrEqual(enter.get(minor.id)!);
  });
});

describe('Fase 4 · glorieta', () => {
  it('atraviesa la glorieta del pueblo respetando la entrada, con el intermitente en la salida y sin infracciones', () => {
    const { net, sig } = townWorld();
    const route = findRoute(net, 'M3f', 'M4f')!;
    const tr = mk(net, sig);
    tr.spawnAt('M3f', 10, { v: 8, route: route.ids });
    const r = runTraffic(tr, 120, { oracle: newOracle(net, sig) });
    expect(summarize(r.events)).toEqual({});
    expect(tr.stats.despawned).toBe(1);
  });
});

describe('Fase 4 · cambios de carril (MOBIL)', () => {
  const forbidden = ['LANE_CHANGE_NO_SIGNAL', 'LANE_CHANGE_UNSAFE', 'SOLID_LINE_CROSSED', 'OVERTAKE_FORBIDDEN', 'LANE_KEEPING', 'OPPOSITE_LANE_INVASION', 'WRONG_WAY'];

  it('atascado detrás de un vehículo lento, cambia de carril por la línea discontinua con el intermitente puesto y sin faltas', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig, { mobil: true });
    tr.spawnAt('AE2', 90, { v: 4, idm: { speedFactor: 0.3 } });
    const fol = tr.spawnAt('AE2', 15, { v: 13, idm: { speedFactor: 1 } })!;
    let sawIndicator = false;
    let reachedAE1 = false;
    const r = runTraffic(tr, 40, {
      oracle: newOracle(net, sig),
      onTick: () => {
        if (fol.indicator === 'right') sawIndicator = true;
        if (fol.seg.id === 'AE1') reachedAE1 = true;
      },
    });
    expect(tr.stats.laneChanges).toBeGreaterThanOrEqual(1);
    expect(sawIndicator).toBe(true);
    expect(reachedAE1).toBe(true);
    expect(r.collisions).toBe(0);
    const types = summarize(r.events);
    for (const f of forbidden) expect(types[f], f).toBeUndefined();
  });

  it('no cambia de carril si la línea entre ambos es continua', () => {
    const { data } = avenueWorld();
    const solid = {
      ...data,
      markings: data.markings.map((m) => (m.kind === 'dashed-line' && ((m.laneId === 'AE2' && m.side === 'right') || (m.laneId === 'AE1' && m.side === 'left')) ? { ...m, kind: 'solid-line' as const } : m)),
    };
    const net = new RoadNetwork(solid);
    const sig = new SignalSystem(solid.signalPlans);
    const tr = mk(net, sig, { mobil: true });
    tr.spawnAt('AE2', 90, { v: 4, idm: { speedFactor: 0.3 } });
    tr.spawnAt('AE2', 15, { v: 13, idm: { speedFactor: 1 } });
    const r = runTraffic(tr, 30, { oracle: newOracle(net, sig) });
    expect(tr.stats.laneChanges).toBe(0);
    expect(r.collisions).toBe(0);
    expect(summarize(r.events)['SOLID_LINE_CROSSED']).toBeUndefined();
  });

  it('no cambia de carril si no hay hueco en el de destino (aborta o ni lo intenta)', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig, { mobil: true });
    tr.spawnAt('AE2', 90, { v: 4, idm: { speedFactor: 0.3 } });
    const fol = tr.spawnAt('AE2', 40, { v: 12, idm: { speedFactor: 1 } })!;
    // vehículo pegado al lado en el carril de destino, a la misma velocidad
    tr.spawnAt('AE1', 41, { v: 12, idm: { speedFactor: 0.85 } });
    const r = runTraffic(tr, 6, { oracle: newOracle(net, sig) });
    expect(fol.seg.id === 'AE2' || tr.stats.laneChanges === 0).toBe(true);
    expect(r.collisions).toBe(0);
    expect(summarize(r.events)['LANE_CHANGE_UNSAFE']).toBeUndefined();
  });
});

describe('Fase 4 · incorporación (carril que acaba)', () => {
  it('el carril exterior cede al interior en el estrechamiento: sin choques ni faltas, y ambos llegan', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig);
    tr.spawnAt('AE1', 200, { v: 10, route: findRoute(net, 'AE1', 'BE')!.ids });
    tr.spawnAt('AE2', 195, { v: 10, route: findRoute(net, 'AE2', 'BE')!.ids });
    tr.spawnAt('AE2', 170, { v: 10, route: findRoute(net, 'AE2', 'BE')!.ids });
    const r = runTraffic(tr, 100, { oracle: newOracle(net, sig) });
    expect(r.collisions).toBe(0);
    expect(summarize(r.events)).toEqual({});
    expect(tr.stats.despawned).toBe(3);
  });
});

describe('Fase 4 · aparición, eliminación y densidad', () => {
  it('mantiene el número de agentes objetivo, genera por los extremos y elimina por los sumideros', () => {
    const { net, sig } = gridWorld();
    const tr = new TrafficSystem(net, sig, { seed: 3, targetAgents: 50, mobil: false });
    expect(tr.populate(50)).toBe(50);
    const r = runTraffic(tr, 120);
    expect(r.maxAgents).toBeLessThanOrEqual(50);
    expect(r.minAgents).toBeGreaterThanOrEqual(42);
    expect(tr.stats.spawned).toBeGreaterThan(50);
    expect(tr.stats.despawned).toBeGreaterThan(5);
    expect(r.collisions).toBe(0);
  });

  it('al bajar el objetivo, la población se reduce y no vuelve a crecer', () => {
    const { net, sig } = gridWorld();
    const tr = new TrafficSystem(net, sig, { seed: 3, targetAgents: 60, mobil: false });
    tr.populate(60);
    runTraffic(tr, 20);
    tr.setTarget(20);
    const r = runTraffic(tr, 40, { t0: 20 });
    expect(tr.count).toBeLessThanOrEqual(24);
    expect(r.maxAgents).toBeLessThanOrEqual(61);
    expect(tr.stats.culled).toBeGreaterThan(20);
  });

  it('es reproducible por semilla', () => {
    const snap = (seed: number): string => {
      const { net, sig } = gridWorld();
      const tr = new TrafficSystem(net, sig, { seed, targetAgents: 60, mobil: false });
      tr.populate(60);
      runTraffic(tr, 60);
      return JSON.stringify(tr.agents.map((a) => [a.id, a.seg.id, Math.round(a.s * 1000), Math.round(a.v * 1000)]));
    };
    expect(snap(4)).toBe(snap(4));
    expect(snap(4)).not.toBe(snap(5));
  });
});

describe('Fase 4 · vehículo externo (el jugador)', () => {
  it('la IA se detiene detrás de un vehículo externo parado en su carril, sin tocarlo', () => {
    const { net, sig } = avenueWorld();
    const tr = mk(net, sig);
    const p = net.lanes.get('AE2')!.line.pointAt(150);
    const fol = tr.spawnAt('AE2', 20, { v: 12, idm: { speedFactor: 1 } })!;
    const r = runTraffic(tr, 40, { onTick: () => tr.setExternal([{ x: p[0], y: p[1], psi: 0, speed: 0, length: 4.2 }]) });
    const gap = 150 - 2.1 - (fol.s + fol.length / 2);
    expect(fol.seg.id).toBe('AE2');
    expect(fol.v).toBeLessThan(0.3);
    expect(gap).toBeGreaterThan(0.5);
    expect(gap).toBeLessThan(4);
    expect(r.collisions).toBe(0);
  });

  it('la IA no entra en un cruce en el que el jugador está atravesando el conflicto', () => {
    const { net, sig } = gridWorld();
    const tr = mk(net, sig);
    // J2_0 (ceda para la N–S): el jugador, parado sobre la calle principal justo en el punto de conflicto
    const conn = net.connections.get('J2_0_WE')!;
    const cf = net.conflictsOf('J2_0_WE').find((c) => c.b === 'J2_0_SN')!;
    const at = conn.line.pointAt(cf.sA);
    const route = findRoute(net, 'VS2f', 'V2_0f')!;
    const a = tr.spawnAt('VS2f', 40, { v: 8, route: route.ids })!;
    let entered = false;
    const r = runTraffic(tr, 30, {
      onTick: () => {
        tr.setExternal([{ x: at[0], y: at[1], psi: conn.line.headingAt(cf.sA), speed: 3 }]);
        if (a.seg.isConn) entered = true;
      },
    });
    expect(entered).toBe(false);
    expect(r.collisions).toBe(0);
  });
});
