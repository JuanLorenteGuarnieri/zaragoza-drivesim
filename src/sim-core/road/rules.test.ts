import { describe, expect, it } from 'vitest';
import { findRoute, Route } from './route.ts';
import { RuleEngine, RULE_CONSTANTS } from './rules.ts';
import type { RuleEvent } from './rules.ts';
import { drive, driveMany, kmh, meet, townWorld } from './testing.ts';

const { net, sig } = townWorld();
const engine = (): RuleEngine => new RuleEngine(net, sig);
const types = (ev: readonly RuleEvent[]): string[] => ev.map((e) => e.type);

describe('RuleEngine · velocidad', () => {
  const r = findRoute(net, 'M0f', 'M2f')!;

  it('a 80 km/h en una calle de 50: un evento de nivel 4 (+30 km/h) con su evidencia', () => {
    const ev = drive(engine(), r, 0, 0, () => kmh(80), 20);
    expect(types(ev)).toEqual(['SPEED_EXCESS']);
    expect(ev[0]!.evidence).toMatchObject({ limitKmh: 50, speedKmh: 80, excessKmh: 30, level: 4, zone30: 0 });
  });

  it('no avisa al límite ni con +4 km/h; con +5 km/h sostenido (1 s) avisa en nivel 1', () => {
    expect(drive(engine(), r, 0, 0, () => kmh(50), 20)).toEqual([]);
    expect(drive(engine(), r, 0, 0, () => kmh(54), 20)).toEqual([]);
    const ev = drive(engine(), r, 0, 0, () => kmh(55), 20);
    expect(ev.length).toBe(1);
    expect(ev[0]!.evidence).toMatchObject({ level: 1 });
  });

  it('un exceso breve (menos de 1 s) no cuenta', () => {
    const ev = drive(engine(), r, 0, 0, (_s, t) => (t > 3 && t < 3.6 ? kmh(70) : kmh(40)), 20);
    expect(ev).toEqual([]);
  });

  it('escala de nivel al acelerar más dentro del mismo episodio, y se rearma al volver al límite', () => {
    const ev = drive(engine(), r, 0, 0, (_s, t) => (t < 4 ? kmh(56) : t < 8 ? kmh(62) : t < 12 ? kmh(45) : kmh(56)), 25);
    expect(ev.map((e) => e.evidence['level'])).toEqual([1, 2, 1]); // 56 → nivel 1; 62 → nivel 2; baja a 45; vuelve a 56 → nivel 1 otra vez
  });

  it('la zona 30 baja el límite: 40 km/h en el ramal sur es +10 km/h; al salir a la calle de 50 km/h, 45 km/h ya no avisa', () => {
    const rz = findRoute(net, 'ASb', 'ANf')!;
    const ev = drive(engine(), rz, 0, 0, () => kmh(40), 60);
    expect(ev[0]!.evidence).toMatchObject({ limitKmh: 30, zone30: 1, level: 2 });
    const ok = drive(engine(), rz, 25, 0, (s) => (s < rz.startOf('ANf')! - 1 ? kmh(25) : kmh(45)), 60); // sale en t = 25 para llegar al cruce con el verde norte-sur (t ≈ 38)
    expect(ok).toEqual([]);
  });
});

describe('RuleEngine · semáforo', () => {
  const r = findRoute(net, 'M0f', 'M2f')!;
  const sLine = r.startOf('M1f')! + net.connections.get('A_WE')!.stopS;
  const at = (tLine: number): number => tLine - sLine / kmh(50); // t0 para llegar a la línea en tLine a 50 km/h

  it('cruzar la línea en verde no es falta; en ámbar tampoco (v1); en rojo, sí, con el grupo y el color', () => {
    expect(drive(engine(), r, at(10), 0, () => kmh(50))).toEqual([]);
    expect(drive(engine(), r, at(31), 0, () => kmh(50))).toEqual([]);
    const red = drive(engine(), r, at(40), 0, () => kmh(50));
    expect(types(red)).toEqual(['RED_LIGHT']);
    expect(red[0]!.evidence).toMatchObject({ group: 'A_EW', color: 'red' });
    expect(red[0]!.connectionId).toBe('A_WE');
  });

  it('el todo-rojo (los 2 s tras el ámbar) cuenta como rojo', () => {
    expect(types(drive(engine(), r, at(34), 0, () => kmh(50)))).toEqual(['RED_LIGHT']);
  });

  const stopThenGo = (release: number) => (s: number, t: number): number => (s < sLine - 1 ? Math.min(8, Math.max(0.3, (sLine - 1 - s) * 0.6)) : t < release ? 0 : 5);

  it('parar en rojo y salir cuando se pone en verde no es falta; salir en rojo, sí', () => {
    expect(drive(engine(), r, 0, sLine - 60, stopThenGo(62), 80)).toEqual([]);
    expect(types(drive(engine(), r, 0, sLine - 60, stopThenGo(40), 80))).toEqual(['RED_LIGHT']);
  });

  it('el otro eje funciona igual: desde el sur el verde llega en la fase 2', () => {
    const rs = findRoute(net, 'ASb', 'ANf')!;
    const sl = rs.startOf('ASb')! + net.connections.get('A_SN')!.stopS;
    const t0 = (tl: number): number => tl - sl / kmh(30);
    expect(drive(engine(), rs, t0(45), 0, () => kmh(30))).toEqual([]);
    expect(types(drive(engine(), rs, t0(10), 0, () => kmh(30)))).toEqual(['RED_LIGHT']);
  });
});

describe('RuleEngine · STOP', () => {
  const r = findRoute(net, 'BSb', 'M3f')!;
  const sLine = r.startOf('BSb')! + net.connections.get('B_SE')!.stopS;
  /** Frena hasta una velocidad mínima `vmin` al llegar a la línea y vuelve a salir. */
  const prof = (vmin: number) => (s: number): number => (s > sLine - 20 && s < sLine + 1 ? Math.max(vmin, Math.min(8, Math.abs(sLine - s) * 0.5 + vmin)) : 8);

  it('sin frenar es falta; con una parada completa, no', () => {
    const ev = drive(engine(), r, 0, 0, () => 8);
    expect(types(ev)).toEqual(['STOP_NOT_STOPPED']);
    expect(ev[0]!.connectionId).toBe('B_SE');
    expect(drive(engine(), r, 0, 0, prof(0))).toEqual([]);
  });

  it('el umbral de «detenido» es 0,5 m/s (1,8 km/h): rodando a 2 km/h es falta; a 1 km/h, no', () => {
    expect(RULE_CONSTANTS.stoppedSpeed).toBe(0.5);
    expect(types(drive(engine(), r, 0, 0, prof(0.55)))).toEqual(['STOP_NOT_STOPPED']);
    expect(drive(engine(), r, 0, 0, prof(0.3))).toEqual([]);
  });

  it('parar del todo unos metros antes de la línea y avanzar despacio hasta ella cuenta como parada', () => {
    let pausedUntil = -1;
    let paused = false;
    const creep = (s: number, t: number): number => {
      if (s < sLine - 3.5) return 8 * Math.min(1, Math.max(0.2, (sLine - 3.5 - s) / 10));
      if (!paused) {
        paused = true;
        pausedUntil = t + 1.5; // se queda parado 1,5 s a ~3,5 m de la línea
      }
      return t < pausedUntil ? 0 : 1.5; // y avanza a 5,4 km/h hasta cruzar la línea
    };
    expect(drive(engine(), r, 0, 0, creep, 60)).toEqual([]);
  });

  it('el CEDA no exige parar: cruzar la línea sin frenar no genera STOP_NOT_STOPPED', () => {
    const rc = findRoute(net, 'CNb', 'M0b')!;
    expect(types(drive(engine(), rc, 0, 0, () => 5))).not.toContain('STOP_NOT_STOPPED');
  });
});

describe('RuleEngine · ceda, prioridad y giro a la izquierda (varios vehículos)', () => {
  it('CEDA: entrar en el cruce con un coche de la calle principal a 2 s del conflicto es falta; a 12 s, no', () => {
    const rp = findRoute(net, 'CNb', 'M0b')!;
    const ro = findRoute(net, 'M1b', 'M0b')!;
    const run = (ttc: number) => {
      const m = meet(net, rp, 'C_NW', 5, 15, ro, 'C_EW', 8, ttc);
      return driveMany(engine(), [{ id: 'player', route: rp, s0: m.s0, prof: () => 5 }, { id: 'other', route: ro, s0: Math.max(0, m.sOther0), prof: () => 8 }], 0, 10);
    };
    const ev = run(2);
    expect(types(ev)).toEqual(['YIELD_FAILED']);
    expect(ev[0]!.evidence).toMatchObject({ other: 'other', otherConnection: 'C_EW', conflict: 'cross' });
    expect(Number(ev[0]!.evidence['ttcSeconds'])).toBeLessThan(RULE_CONSTANTS.yieldHorizonSeconds);
    expect(run(12)).toEqual([]);
  });

  it('un coche que ya pasó el punto de conflicto (más de 3 m) no obliga a ceder', () => {
    const rp = findRoute(net, 'CNb', 'M0b')!;
    const ro = findRoute(net, 'M1b', 'M0b')!;
    const m = meet(net, rp, 'C_NW', 5, 15, ro, 'C_EW', 8, -2); // ya pasó 2 s antes
    expect(driveMany(engine(), [{ id: 'player', route: rp, s0: m.s0, prof: () => 5 }, { id: 'other', route: ro, s0: Math.max(0, m.sOther0), prof: () => 8 }], 0, 10)).toEqual([]);
  });

  it('un vehículo que se olvida (forget) deja de contar como amenaza', () => {
    const rp = findRoute(net, 'CNb', 'M0b')!;
    const ro = findRoute(net, 'M1b', 'M0b')!;
    const m = meet(net, rp, 'C_NW', 5, 15, ro, 'C_EW', 8, 2);
    const e = engine();
    e.update('other', 0, { x: ro.pose(m.sOther0).x, y: ro.pose(m.sOther0).y, psi: ro.pose(m.sOther0).psi, speed: 8 });
    e.forget('other');
    expect(driveMany(e, [{ id: 'player', route: rp, s0: m.s0, prof: () => 5 }], 0, 8)).toEqual([]);
  });

  it('GIRO A LA IZQUIERDA en el cruce semaforizado: cede al tráfico de frente aunque tenga verde (a 2 s, falta; a 12 s, no)', () => {
    const rp = findRoute(net, 'M1f', 'ANf')!;
    const ro = findRoute(net, 'M2b', 'M1b')!;
    const run = (ttc: number) => {
      const m = meet(net, rp, 'A_WN', 6, 15, ro, 'A_EW', 10, ttc);
      return driveMany(engine(), [{ id: 'player', route: rp, s0: m.s0, prof: () => 6 }, { id: 'opp', route: ro, s0: Math.max(0, m.sOther0), prof: () => 10 }], 10 - m.tEnter, 10);
    };
    expect(types(run(2))).toEqual(['YIELD_FAILED']);
    expect(run(12)).toEqual([]);
  });

  it('el que va recto no cede al que gira', () => {
    const rs = findRoute(net, 'M2b', 'M1b')!;
    const rt = findRoute(net, 'M1f', 'ANf')!;
    const m = meet(net, rs, 'A_EW', 10, 15, rt, 'A_WN', 6, 2);
    expect(driveMany(engine(), [{ id: 'straight', route: rs, s0: m.s0, prof: () => 10 }, { id: 'turning', route: rt, s0: Math.max(0, m.sOther0), prof: () => 6 }], 10 - m.tEnter, 10)).toEqual([]);
  });

  it('con la INTENCIÓN conocida solo cuentan los movimientos que el otro va a hacer; sin ella, el criterio es conservador', () => {
    const rp = findRoute(net, 'M1f', 'ANf')!;
    const ro = findRoute(net, 'M2b', 'M1b')!; // el de frente va recto (A_EW)
    const m = meet(net, rp, 'A_WN', 6, 15, ro, 'A_EW', 10, 2);
    const run = (intent: boolean) => driveMany(engine(), [{ id: 'player', route: rp, s0: m.s0, prof: () => 6 }, { id: 'opp', route: ro, s0: Math.max(0, m.sOther0), prof: () => 10, intent }], 10 - m.tEnter, 10);
    expect(run(true)[0]!.evidence['otherConnection']).toBe('A_EW');
    expect(types(run(false))).toEqual(['YIELD_FAILED']);
  });
});

describe('RuleEngine · glorieta', () => {
  const rEnter = findRoute(net, 'M3f', 'RNf')!;
  const ring = findRoute(net, 'RB_S_next', 'RB_W_next')!;
  const scenario = (ttc: number | null) => {
    const actors: Parameters<typeof driveMany>[1][number][] = [{ id: 'player', route: rEnter, s0: rEnter.startOf('RB_W_in')! - 12, prof: () => 4 }];
    if (ttc !== null) {
      const sEnter = rEnter.startOf('RB_W_in')!;
      const tEnter = 12 / 4;
      const c = net.conflictsOf('RB_W_in').find((x) => x.b === 'RB_W_ring1')!;
      const sConf = ring.startOf('RB_W_ring1')! + c.sB;
      void sEnter;
      actors.push({ id: 'ring', route: ring, s0: Math.max(0, sConf - 5 * (tEnter + ttc)), prof: () => 5 });
    }
    return driveMany(engine(), actors, 0, 7);
  };

  it('entrar con un coche circulando por el anillo a 2 s del punto de entrada es falta; con el anillo vacío o lejano, no', () => {
    const ev = scenario(2);
    expect(types(ev)).toEqual(['YIELD_FAILED']);
    expect(ev[0]!.connectionId).toBe('RB_W_in');
    expect(scenario(null)).toEqual([]);
    expect(scenario(15)).toEqual([]);
  });

  it('circular en sentido horario por el anillo es ROUNDABOUT_WRONG_WAY (y fuera de la glorieta, WRONG_WAY)', () => {
    const lane = new Route(net, ['RB_E_next']);
    const e = engine();
    const out: RuleEvent[] = [];
    for (let k = 0; k < 50; k++) {
      const p = lane.pose(2 + k * 0.1);
      out.push(...e.update('w', k / 30, { x: p.x, y: p.y, psi: p.psi + Math.PI, speed: 5 }).events);
    }
    expect(types(out)).toEqual(['ROUNDABOUT_WRONG_WAY']);
    const street = new Route(net, ['M1b']);
    const e2 = engine();
    const out2: RuleEvent[] = [];
    for (let k = 0; k < 50; k++) {
      const p = street.pose(10 + k * 0.2);
      out2.push(...e2.update('w', k / 30, { x: p.x, y: p.y, psi: p.psi + Math.PI, speed: 6 }).events);
    }
    expect(types(out2)).toEqual(['WRONG_WAY']);
    expect(out2[0]!.evidence).toMatchObject({ headingDiffDeg: 180 });
  });

  it('en el sentido correcto, o parado en el sentido contrario, no hay falta', () => {
    const lane = new Route(net, ['RB_E_next']);
    const e = engine();
    for (let k = 0; k < 50; k++) {
      const p = lane.pose(2 + k * 0.1);
      expect(e.update('ok', k / 30, { x: p.x, y: p.y, psi: p.psi, speed: 5 }).events).toEqual([]);
      expect(e.update('stopped', k / 30, { x: p.x, y: p.y, psi: p.psi + Math.PI, speed: 0.5 }).events).toEqual([]);
    }
  });
});

describe('RuleEngine · peatones en el paso', () => {
  const r = findRoute(net, 'M0f', 'M1f')!;
  const sz = r.startOf('M1f')! + 42; // el paso de cebra está en x = −50
  const ped = [{ id: 'ped1', x: -50, y: -1.6 }];

  it('pasar el paso a 30 km/h con un peatón encima es falta; parado antes o sin peatón, no', () => {
    const ev = driveMany(engine(), [{ id: 'player', route: r, s0: sz - 30, prof: () => kmh(30) }], 0, 8, { peds: ped });
    expect(types(ev)).toEqual(['PEDESTRIAN_PRIORITY']);
    expect(ev[0]!.evidence).toMatchObject({ crossing: 'zebra', pedestrian: 'ped1' });
    expect(driveMany(engine(), [{ id: 'player', route: r, s0: sz - 6, prof: () => 0 }], 0, 8, { peds: ped })).toEqual([]);
    expect(driveMany(engine(), [{ id: 'player', route: r, s0: sz - 30, prof: () => kmh(30) }], 0, 8)).toEqual([]);
  });

  it('un peatón lejos del paso no obliga a nada', () => {
    expect(driveMany(engine(), [{ id: 'player', route: r, s0: sz - 30, prof: () => kmh(30) }], 0, 8, { peds: [{ id: 'far', x: -50, y: 20 }] })).toEqual([]);
  });

  it('el aviso se emite una vez por paso y no cada fotograma', () => {
    const ev = driveMany(engine(), [{ id: 'player', route: r, s0: sz - 4, prof: () => 1 }], 0, 8, { peds: ped });
    expect(types(ev)).toEqual(['PEDESTRIAN_PRIORITY']);
  });
});

describe('RuleEngine · contexto (HUD e IA) y determinismo', () => {
  it('en un carril que llega a un cruce con semáforo informa del control, el color y la distancia a la línea', () => {
    const p = net.lanes.get('M1f')!.line.pointAt(40);
    const green = engine().context({ x: p[0], y: p[1], psi: 0, speed: 10 }, 10);
    expect(green.limitKmh).toBe(50);
    expect(green.next).toMatchObject({ kind: 'signal', signal: { group: 'A_EW', color: 'green' } });
    expect(green.next!.distanceToStopLine).toBeCloseTo(net.connections.get('A_WE')!.stopS - 40, 6);
    expect(engine().context({ x: p[0], y: p[1], psi: 0, speed: 10 }, 40).next!.signal!.color).toBe('red');
  });

  it('informa de la zona 30, del anillo y de que fuera de la red no hay contexto', () => {
    const z = net.lanes.get('ASb')!.line.pointAt(20);
    expect(engine().context({ x: z[0], y: z[1], psi: Math.PI / 2, speed: 5 }, 0).zone30).toBe(true);
    const ringPt = net.lanes.get('RB_E_next')!.line.pointAt(5);
    const h = Math.atan2(ringPt[1] - 0, ringPt[0] - 250) + Math.PI / 2;
    expect(engine().context({ x: ringPt[0], y: ringPt[1], psi: h, speed: 5 }, 0).onRing).toBe(true);
    const off = engine().context({ x: 900, y: 900, psi: 0, speed: 5 }, 0);
    expect(off.location).toBeNull();
    expect(off.next).toBeNull();
  });

  it('es determinista: el mismo recorrido produce exactamente los mismos eventos', () => {
    const r = findRoute(net, 'M0f', 'M2f')!;
    const run = (): RuleEvent[] => drive(engine(), r, 0, 0, (_s, t) => (t < 6 ? kmh(62) : kmh(40)), 40);
    expect(run()).toEqual(run());
    expect(run().length).toBeGreaterThan(0);
  });
});
