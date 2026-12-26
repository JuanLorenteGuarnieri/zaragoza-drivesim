import { describe, expect, it } from 'vitest';
import { findRoute, Route } from '../road/route.ts';
import { RuleEngine } from '../road/rules.ts';
import type { RuleEvent, RuleEventType } from '../road/rules-types.ts';
import { kmh, townWorld } from '../road/testing.ts';
import { DGT_2026_12 } from './dgt-2026-12.ts';
import { Evaluator } from './evaluator.ts';
import { roadSnapshot } from './frame.ts';
import { frame, replayRoute } from './testing.ts';
import { OFFICIAL_NOTICE } from './types.ts';

const { net, sig } = townWorld();
const ev = (mode: 'free' | 'practice' | 'exam' = 'free'): Evaluator => new Evaluator(DGT_2026_12, { mode });
const ids = (e: Evaluator): string[] => e.incidents.map((i) => i.ruleId);
const rule = (type: RuleEventType, evidence: Record<string, number | string> = {}, connectionId?: string): RuleEvent => ({ type, vehicleId: 'player', t: 1, x: 0, y: 0, laneId: null, evidence, ...(connectionId !== undefined ? { connectionId } : {}) });

describe('Evaluador · trazas golden sobre el RuleEngine real (docs/modules/dgt-evaluator.md §8)', () => {
  const r = findRoute(net, 'M0f', 'M2f')!;
  const sLine = r.startOf('M1f')! + net.connections.get('A_WE')!.stopS;
  const at = (tLine: number): number => tLine - sLine / kmh(50);

  it('recorrido limpio: sin incidencias, APTO y con el aviso no oficial', () => {
    const e = ev();
    replayRoute(e, net, sig, r, at(10), 0, () => kmh(50), 30);
    const rep = e.finish();
    expect(e.incidents).toEqual([]);
    expect(rep.verdict).toBe('APTO');
    expect(rep.baremoTrigger).toBeNull();
    expect(rep.notice).toBe(OFFICIAL_NOTICE);
    expect(rep.recommendations[0]).toContain('Sin incidencias');
  });

  it('semáforo en rojo: una eliminatoria confirmada (11.3) y NO APTO', () => {
    const e = ev();
    replayRoute(e, net, sig, r, at(40), 0, () => kmh(50), 30);
    expect(ids(e)).toEqual(['11.3-E1']);
    const i = e.incidents[0]!;
    expect(i).toMatchObject({ examKey: '11.3', severity: 'E', status: 'confirmed', rulesVersion: 'dgt-2026-12', source: 'RED_LIGHT' });
    expect(i.evidence).toContainEqual({ kind: 'color', value: 'red' });
    expect(i.roadContext.limitKmh).toBe(50);
    expect(e.finish().verdict).toBe('NO APTO');
    expect(e.finish().baremoTrigger).toBe('1 falta eliminatoria');
  });

  it('STOP sin detenerse: falta leve 11.5.2 (primera detención omitida); con parada completa, nada', () => {
    const rs = findRoute(net, 'BSb', 'M3f')!;
    const e = ev();
    replayRoute(e, net, sig, rs, 0, 0, () => 8, 30);
    expect(ids(e)).toEqual(['11.5.2-L1']);
    expect(e.incidents[0]).toMatchObject({ examKey: '11.5.2', severity: 'L', status: 'confirmed' });
    expect(e.finish().verdict).toBe('APTO'); // una L sola no suspende
    const sStop = rs.startOf('BSb')! + net.connections.get('B_SE')!.stopS;
    const ok = ev();
    replayRoute(ok, net, sig, rs, 0, 0, (s) => (s > sStop - 20 && s < sStop + 1 ? Math.max(0, Math.min(8, Math.abs(sStop - s) * 0.5)) : 8), 40);
    expect(ok.incidents).toEqual([]);
  });

  it('exceso de velocidad: ≤ 10 km/h no se califica; +12 → L; +22 → D; +32 → E (estricto «más de»)', () => {
    const run = (v: number): Evaluator => {
      const e = ev();
      replayRoute(e, net, sig, r, at(10), 0, () => kmh(v), 20);
      return e;
    };
    expect(run(55).incidents).toEqual([]);
    expect(run(60).incidents).toEqual([]); // exactamente +10: no es «más de 10»
    expect(run(62).incidents.map((i) => [i.ruleId, i.severity])).toEqual([['4.5-L1', 'L']]);
    expect(run(72).incidents.map((i) => [i.ruleId, i.severity])).toEqual([['4.5-D1', 'D']]);
    expect(run(82).incidents.map((i) => [i.ruleId, i.severity])).toEqual([['4.5-E3', 'E']]);
    expect(run(82).incidents[0]!.evidence).toContainEqual({ kind: 'excessKmh', value: 32, threshold: '> 30' });
  });

  it('los límites de cada tramo son estrictos: 10 → nada, 10,1 → L, 20 → L, 20,1 → D, 30 → D, 30,1 → E', () => {
    const cls = (excess: number): string | undefined => {
      const e = ev();
      e.observe(frame(1, { ruleEvents: [rule('SPEED_EXCESS', { excessKmh: excess, speedKmh: 50 + excess, limitKmh: 50 })] }));
      return e.incidents[0]?.severity;
    };
    expect([10, 10.1, 20, 20.1, 30, 30.1].map(cls)).toEqual([undefined, 'L', 'L', 'D', 'D', 'E']);
  });

  it('un mismo episodio de exceso que escala se FUSIONA en una incidencia con la gravedad máxima', () => {
    const e = ev();
    replayRoute(e, net, sig, r, at(10), 0, (_s, t) => (t < at(10) + 4 ? kmh(62) : kmh(72)), 20);
    expect(e.incidents.length).toBe(1);
    expect(e.incidents[0]).toMatchObject({ ruleId: '4.5-D1', severity: 'D', occurrences: 2 });
    expect(e.counts()).toEqual({ E: 0, D: 1, L: 0 });
  });

  it('glorieta en sentido contrario: eliminatoria 7.3; peatón en el paso: eliminatoria 11.5.2', () => {
    const lane = new Route(net, ['RB_E_next']);
    const engine = new RuleEngine(net, sig);
    const e = ev();
    for (let k = 0; k < 50; k++) {
      const p = lane.pose(2 + k * 0.1);
      const res = engine.update('w', k / 30, { x: p.x, y: p.y, psi: p.psi + Math.PI, speed: 5 });
      e.observe({ t: k / 30, vehicle: { x: p.x, y: p.y, psi: p.psi + Math.PI, speedKmh: 18, rpm: 2000, gear: 2, clutch: 0, brake: 0, parkingBrake: false, running: true }, road: roadSnapshot(res.context, net), ruleEvents: res.events });
    }
    expect(ids(e)).toEqual(['7.3-E1']);
    expect(e.incidents[0]).toMatchObject({ examKey: '7.3', severity: 'E', status: 'confirmed' });

    const rr = findRoute(net, 'M0f', 'M1f')!;
    const sz = rr.startOf('M1f')! + 42;
    const e2 = ev();
    replayRoute(e2, net, sig, rr, 0, sz - 30, () => kmh(30), 8, { peds: [{ id: 'ped1', x: -50, y: -1.6 }] });
    expect(ids(e2)).toEqual(['11.5.2-E1']);
    expect(e2.incidents[0]).toMatchObject({ examKey: '11.5.2', severity: 'E' });
  });
});

describe('Evaluador · tren motriz y colisiones', () => {
  it('calado: UNA falta leve por cada calado (13.2.2 al arrancar), sin fusionar; 9 L es APTO y 10 L, NO APTO', () => {
    const stalls = (n: number): Evaluator => {
      const e = ev();
      for (let k = 0; k < n; k++) e.observe(frame(k * 0.5, { powertrainEvents: [{ type: 'ENGINE_STALL', t: k * 0.5 }] }));
      return e;
    };
    expect(stalls(3).counts()).toEqual({ E: 0, D: 0, L: 3 });
    expect(stalls(3).incidents.every((i) => i.examKey === '13.2.2' && i.status === 'confirmed')).toBe(true);
    expect(stalls(9).finish().verdict).toBe('APTO');
    expect(stalls(10).finish().verdict).toBe('NO APTO');
    expect(stalls(10).finish().baremoTrigger).toBe('10 faltas leves');
  });

  it('otros eventos del tren motriz (arranque, limitador) no son faltas', () => {
    const e = ev();
    e.observe(frame(0, { vehicle: { gear: 0 }, powertrainEvents: [{ type: 'ENGINE_START', t: 0 }, { type: 'REV_LIMIT', t: 0 }] }));
    expect(e.incidents).toEqual([]);
  });

  it('bordillo: rueda trasera = L, delantera = E (15.2), y los roces lentos no cuentan', () => {
    const e = ev();
    e.observe(frame(1, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 1, speed: 1, x: -1.5, y: 0, t: 1 }] }));
    expect(e.incidents.map((i) => [i.ruleId, i.severity])).toEqual([['15.2-L1', 'L']]);
    const f = ev();
    f.observe(frame(1, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 1, speed: 1, x: 2, y: 0.8, t: 1 }] }));
    expect(f.incidents.map((i) => [i.ruleId, i.severity])).toEqual([['15.2-E1', 'E']]);
    const g = ev();
    g.observe(frame(1, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 1, speed: 0.1, x: 2, y: 0, t: 1 }] }));
    expect(g.incidents).toEqual([]);
  });

  it('el contacto con el bordillo se rota con el rumbo del coche', () => {
    const e = ev();
    // coche mirando al norte (psi = 90°): el punto (0, −1,5) queda DETRÁS
    e.observe(frame(1, { vehicle: { psi: Math.PI / 2 }, contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 3, speed: 1, x: 0, y: -1.5, t: 1 }] }));
    expect(ids(e)).toEqual(['15.2-L1']);
  });

  it('un contacto trasero y otro delantero con el mismo bordillo en 2 s es UNA incidencia, escalada a E', () => {
    const e = ev();
    e.observe(frame(1, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 4, speed: 1, x: -1.5, y: 0, t: 1 }] }));
    e.observe(frame(1.5, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: 4, speed: 1, x: 2, y: 0, t: 1.5 }] }));
    expect(e.incidents.length).toBe(1);
    expect(e.incidents[0]).toMatchObject({ ruleId: '15.2-E1', severity: 'E', occurrences: 2 });
  });

  it('colisión con un edificio o atropello: eliminatoria 15.1.1; el mismo obstáculo en 2 s se fusiona; otro, no', () => {
    const e = ev();
    const c = (id: number, t: number) => frame(t, { contacts: [{ type: 'COLLISION', kind: 'building', obstacleId: id, speed: 6, x: 0, y: 0, t }] });
    e.observe(c(1, 1));
    e.observe(c(1, 1.5));
    expect(e.incidents.length).toBe(1);
    e.observe(c(2, 1.6));
    expect(e.incidents.length).toBe(2);
    const p = ev();
    p.observe(frame(1, { contacts: [{ type: 'PEDESTRIAN_HIT', kind: 'pedestrian', obstacleId: 9, speed: 0.1, x: 0, y: 0, t: 1 }] }));
    expect(p.incidents.map((i) => [i.ruleId, i.examKey, i.severity])).toEqual([['15.1.1-E1', '15.1.1', 'E']]);
    expect(p.finish().verdict).toBe('NO APTO');
  });
});

describe('Evaluador · todos los eventos del motor de reglas tienen una regla', () => {
  const CASES: ReadonlyArray<readonly [RuleEventType, Record<string, number | string>, string]> = [
    ['SPEED_EXCESS', { excessKmh: 15, speedKmh: 65, limitKmh: 50 }, '4.5-L1'],
    ['RED_LIGHT', { group: 'A', color: 'red', speedKmh: 30 }, '11.3-E1'],
    ['AMBER_RUN', {}, '11.3-D3'],
    ['STOP_NOT_STOPPED', {}, '11.5.2-L1'],
    ['YIELD_FAILED', {}, '11.4-E1'],
    ['WRONG_WAY', {}, '11.4-E2'],
    ['ROUNDABOUT_WRONG_WAY', {}, '7.3-E1'],
    ['PEDESTRIAN_PRIORITY', { crossing: 'z' }, '11.5.2-E1'],
    ['CYCLIST_PRIORITY', { crossing: 'z' }, '11.5.2-E1'],
    ['PEDESTRIAN_WAITING', { crossing: 'z' }, '11.5.2-D1'],
    ['SOLID_LINE_CROSSED', {}, '11.5.1-E2'],
    ['LANE_KEEPING', {}, '13.1.7-L2'],
    ['LANE_CHANGE_NO_SIGNAL', {}, '5.2-L1'],
    ['LANE_CHANGE_UNSAFE', {}, '5.3-E4'],
    ['OVERTAKE_FORBIDDEN', {}, '6.3-D2'],
    ['OVERTAKE_ONCOMING', {}, '6.4.3-E1'],
    ['OPPOSITE_LANE_INVASION', {}, '4.1-D4'],
    ['TAILGATING', { level: 1 }, '4.2-D1'],
    ['INDICATOR_MISSING', {}, '7.2-L1'],
    ['BLOCKING_INTERSECTION', {}, '7.5-E2'],
    ['STOPPED_PROHIBITED', {}, '9.3-L1'],
    ['PARKED_PROHIBITED', {}, '9.3-L1'],
    ['PARKING_POSITION', { headingDeg: 20, maxHeadingDeg: 10, kerbGapM: 0.1, maxKerbGapM: 0.3 }, '9.4-L5'],
    ['RESERVED_LANE_USE', {}, '11.5.3-E4'],
    ['PROHIBITED_ENTRY', {}, '11.4-E2'],
    ['PROHIBITED_TURN', {}, '11.4-D1'],
    ['MANDATORY_DIRECTION', {}, '11.4-E5'],
    ['LANE_ARROW_VIOLATION', {}, '11.5.3-D2'],
    ['CYCLIST_CLEARANCE', {}, '4.3-D1'],
  ];

  it.each(CASES)('%s → %s', (type, evidence, expected) => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule(type, evidence)] }));
    expect(ids(e)).toEqual([expected]);
    const i = e.incidents[0]!;
    expect(i.source).toBe(type);
    expect(DGT_2026_12.rules.find((x) => x.id === expected)).toBeDefined();
  });

  it('son los 29 tipos del motor (ninguno sin cubrir)', () => expect(CASES.length).toBe(29));

  it('la distancia de seguridad escala de L a D con el nivel 2 en el mismo episodio', () => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule('TAILGATING', { level: 1 })] }));
    e.observe(frame(3, { ruleEvents: [rule('TAILGATING', { level: 2 })] }));
    expect(e.incidents.map((i) => [i.ruleId, i.severity, i.occurrences])).toEqual([['4.2-D1', 'D', 2]]);
  });

  it('una repetición pasada la ventana de fusión es otra incidencia', () => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule('LANE_KEEPING')] }));
    e.observe(frame(5, { ruleEvents: [rule('LANE_KEEPING')] }));
    expect(e.incidents.length).toBe(1);
    e.observe(frame(20, { ruleEvents: [rule('LANE_KEEPING')] }));
    expect(e.incidents.length).toBe(2);
  });

  it('pasos de peatones distintos no se fusionan', () => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule('PEDESTRIAN_PRIORITY', { crossing: 'a' }), rule('PEDESTRIAN_PRIORITY', { crossing: 'b' })] }));
    expect(e.incidents.length).toBe(2);
  });
});

describe('Evaluador · veredicto con reglas confirmadas y provisionales', () => {
  it('1 D de la guía + 5 L confirmadas → estimación NO APTO pero «solo confirmadas» APTO', () => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule('OVERTAKE_FORBIDDEN', { reasons: 'intersección' })] })); // D solo de la guía (6.3)
    for (let k = 0; k < 5; k++) e.observe(frame(10 + k * 20, { contacts: [{ type: 'COLLISION', kind: 'curb', obstacleId: k, speed: 1, x: -1.5, y: 0, t: 10 + k * 20 }] })); // 5 L confirmadas (15.2)
    const rep = e.finish();
    expect(rep.counts).toEqual({ E: 0, D: 1, L: 5 });
    expect(rep.verdict).toBe('NO APTO');
    expect(rep.confirmedCounts).toEqual({ E: 0, D: 0, L: 5 });
    expect(rep.verdictConfirmedOnly).toBe('APTO');
    expect(rep.provisionalIncidents).toBe(1);
  });

  it('el informe lleva la versión de criterios, la fuente parcial y la lista de lo no evaluado', () => {
    const rep = ev().finish(10);
    expect(rep.rulesVersion).toBe('dgt-2026-12');
    expect(rep.rulesSource.transcription).toBe('partial');
    expect(rep.notEvaluated.join(' ')).toContain('seguimiento de la mirada');
    expect(rep.notEvaluated.join(' ')).toContain('S-12');
  });

  it('tiempo mínimo de 25 min: se informa si se alcanza', () => {
    const e = ev('exam');
    e.start(0);
    e.observe(frame(100));
    expect(e.finish(1499).meetsMinimumDuration).toBe(false);
    expect(e.finish(1500).meetsMinimumDuration).toBe(true);
    expect(e.finish(1500).mode).toBe('exam');
  });
});

describe('Evaluador · detectores heurísticos (B)', () => {
  const brake = (id: string, accel: number, over: { x?: number; y?: number; psi?: number; speed?: number } = {}) => ({ id, x: over.x ?? -10, y: over.y ?? 0, psi: over.psi ?? 0, speed: over.speed ?? 8, accel });

  it('maniobra evasiva ajena (15.1.2): otro frena ≥ 4,5 m/s² con el jugador delante y cerca', () => {
    const e = ev();
    e.observe(frame(1, { vehicle: { speedKmh: 36 }, others: [brake('ai1', -6)] }));
    expect(e.incidents.map((i) => [i.ruleId, i.severity, i.observability])).toEqual([['15.1.2-E1', 'E', 'heuristic']]);
    expect(e.incidents[0]!.evidence).toContainEqual({ kind: 'other', value: 'ai1' });
  });

  it('no hay falta si frena suave, está lejos, el jugador va detrás o está parado', () => {
    const none = (f: Parameters<typeof frame>[1]): boolean => {
      const e = ev();
      e.observe(frame(1, f));
      return e.incidents.length === 0;
    };
    expect(none({ vehicle: { speedKmh: 36 }, others: [brake('a', -3)] })).toBe(true);
    expect(none({ vehicle: { speedKmh: 36 }, others: [brake('a', -6, { x: -30 })] })).toBe(true);
    expect(none({ vehicle: { speedKmh: 36 }, others: [brake('a', -6, { x: 10 })] })).toBe(true); // el jugador está detrás del otro
    expect(none({ vehicle: { speedKmh: 0 }, others: [brake('a', -6)] })).toBe(true);
    expect(none({ vehicle: { speedKmh: 36 }, others: [brake('a', -6, { speed: 1 })] })).toBe(true);
  });

  it('pérdida de dominio (15.1.4): deriva ≥ 12° a > 15 km/h durante ≥ 0,3 s', () => {
    const run = (slipDeg: number, kmhV: number, seconds: number): Evaluator => {
      const e = ev();
      for (let k = 0; k <= seconds * 30; k++) e.observe(frame(k / 30, { vehicle: { speedKmh: kmhV, slipAngle: (slipDeg * Math.PI) / 180 } }));
      return e;
    };
    expect(run(15, 50, 0.6).incidents.map((i) => [i.ruleId, i.severity])).toEqual([['15.1.4-E1', 'E']]);
    expect(run(15, 50, 0.1).incidents).toEqual([]);
    expect(run(8, 50, 1).incidents).toEqual([]);
    expect(run(15, 10, 1).incidents).toEqual([]);
  });

  it('freno de estacionamiento puesto en marcha: L (13.1.6) tras 2 s a > 10 km/h', () => {
    const e = ev();
    for (let k = 0; k <= 90; k++) e.observe(frame(k / 30, { vehicle: { speedKmh: 25, parkingBrake: true } }));
    expect(e.incidents.map((i) => [i.ruleId, i.severity, i.status])).toEqual([['13.1.6-L1', 'L', 'guide']]);
    const f = ev();
    for (let k = 0; k <= 90; k++) f.observe(frame(k / 30, { vehicle: { speedKmh: 5, parkingBrake: true } }));
    expect(f.incidents).toEqual([]);
  });
});

describe('Evaluador · observación con cámara de cabeza (C)', () => {
  /** Reproduce 12 s a 30 Hz: el intermitente izquierdo se activa en `tOn`; `look(t)` da el giro de cabeza. */
  const run = (look: ((t: number) => number | undefined) | null, over: { tOn?: number; indicator?: boolean; connection?: boolean } = {}): Evaluator => {
    const e = ev();
    const tOn = over.tOn ?? 6;
    for (let k = 0; k <= 12 * 30; k++) {
      const t = k / 30;
      const ind = over.indicator === false ? undefined : t >= tOn ? 'left' : null;
      const l = look === null ? undefined : look(t);
      e.observe(frame(t, {
        vehicle: { speedKmh: 40, ...(ind !== undefined ? { indicator: ind } : {}) },
        road: { laneId: 'L', connectionId: over.connection === true ? 'C1' : null, maneuver: null, limitKmh: 50, zone30: false, control: null, nextControlM: null },
        ...(l !== undefined ? { lookYawDeg: l } : {}),
      }));
    }
    return e;
  };

  it('mirar a la izquierda en la ventana previa al intermitente: sin incidencia', () => {
    expect(run((t) => (t >= 4.5 && t <= 5 ? 45 : 0)).incidents).toEqual([]);
  });

  it('mirar justo después de activarlo (≤ 1,5 s) también vale', () => {
    expect(run((t) => (t >= 6.5 && t <= 7 ? 45 : 0)).incidents).toEqual([]);
  });

  it('no mirar antes de un desplazamiento lateral: L de la guía (5.1), instrumentada, con evidencia', () => {
    const e = run(() => 0);
    expect(e.incidents.map((i) => [i.ruleId, i.examKey, i.severity, i.status, i.observability])).toEqual([['5.1-L1', '5.1', 'L', 'guide', 'instrumented']]);
    expect(e.incidents[0]!.evidence).toContainEqual({ kind: 'side', value: 'left' });
    expect(e.incidents[0]!.evidence).toContainEqual({ kind: 'lastGlanceAgeS', value: 'ninguna' });
  });

  it('mirar al lado contrario, demasiado poco tiempo, con poco ángulo o fuera de la ventana no cuenta', () => {
    expect(run((t) => (t >= 4.5 && t <= 5 ? -45 : 0)).incidents.length).toBe(1); // lado equivocado
    expect(run((t) => (t >= 4.5 && t < 4.55 ? 45 : 0)).incidents.length).toBe(1); // 1,5 fotogramas
    expect(run((t) => (t >= 4.5 && t <= 5 ? 15 : 0)).incidents.length).toBe(1); // ángulo insuficiente
    expect(run((t) => (t >= 0.2 && t <= 0.7 ? 45 : 0)).incidents.length).toBe(1); // 5,3 s antes: fuera de la ventana de 5 s
  });

  it('con el intermitente dentro de un movimiento de la intersección se califica como 7.1', () => {
    expect(run(() => 0, { connection: true }).incidents.map((i) => i.ruleId)).toEqual(['7.1-L2']);
  });

  it('sin seguimiento de mirada o sin dato de intermitente NO se evalúa (y el informe lo dice)', () => {
    const a = run(null);
    expect(a.incidents).toEqual([]);
    expect(a.finish().notEvaluated.join(' ')).toContain('seguimiento de la mirada');
    const b = run(() => 0, { indicator: false });
    expect(b.incidents).toEqual([]);
    expect(b.finish().notEvaluated.join(' ')).toContain('intermitente');
  });

  it('entrar en un giro a la izquierda sin haber mirado a ese lado en 8 s: 7.1; habiendo mirado, nada', () => {
    const turn = (look: (t: number) => number): Evaluator => {
      const e = ev();
      for (let k = 0; k <= 10 * 30; k++) {
        const t = k / 30;
        e.observe(frame(t, { lookYawDeg: look(t), road: { laneId: t < 8 ? 'L' : null, connectionId: t < 8 ? null : 'T1', maneuver: t < 8 ? null : 'left', limitKmh: 50, zone30: false, control: null, nextControlM: null } }));
      }
      return e;
    };
    expect(turn(() => 0).incidents.map((i) => [i.ruleId, i.evidence.find((x) => x.kind === 'maneuver')?.value])).toEqual([['7.1-L2', 'left']]);
    expect(turn((t) => (t >= 3 && t <= 3.5 ? 50 : 0)).incidents).toEqual([]);
  });

  it('indicador y entrada al giro sin mirar son UNA sola incidencia (fusión de la familia)', () => {
    const e = ev();
    for (let k = 0; k <= 12 * 30; k++) {
      const t = k / 30;
      e.observe(frame(t, { lookYawDeg: 0, vehicle: { indicator: t >= 3 ? 'left' : null }, road: { laneId: t < 7 ? 'L' : null, connectionId: t < 7 ? null : 'T1', maneuver: t < 7 ? null : 'left', limitKmh: 50, zone30: false, control: 'stop', nextControlM: t < 7 ? 20 : null } }));
    }
    expect(e.incidents.length).toBe(1);
    expect(e.incidents[0]!.occurrences).toBe(2);
  });
});

describe('Evaluador · informe', () => {
  it('resume por clave, ordena las claves numéricamente y es serializable', () => {
    const e = ev();
    e.observe(frame(1, { ruleEvents: [rule('SPEED_EXCESS', { excessKmh: 35 })] }));
    e.observe(frame(40, { powertrainEvents: [{ type: 'ENGINE_STALL', t: 40 }] }));
    e.observe(frame(80, { ruleEvents: [rule('RED_LIGHT')] }));
    const rep = e.finish(100);
    expect(rep.byKey.map((k) => k.examKey)).toEqual(['4.5', '11.3', '13.2.2']);
    expect(rep.byKey[0]).toEqual({ examKey: '4.5', E: 1, D: 0, L: 0, total: 1 });
    expect(JSON.parse(JSON.stringify(rep))).toEqual(rep);
    expect(rep.recommendations[0]).toContain('límite'); // la conducta más grave primero
  });

  it('la trayectoria se muestrea y se acota (decimación)', () => {
    const e = new Evaluator(DGT_2026_12, { trackEverySeconds: 1, maxTrackPoints: 20 });
    for (let k = 0; k <= 200; k++) e.observe(frame(k, { vehicle: { x: k, y: 0 } }));
    const t = e.finish().track;
    expect(t.length).toBeLessThanOrEqual(21);
    expect(t.length).toBeGreaterThan(5);
    expect(t[0]).toEqual([0, 0]);
  });

  it('es determinista: la misma traza produce el mismo informe', () => {
    const play = (): string => {
      const e = ev();
      const r = findRoute(net, 'M0f', 'M2f')!;
      replayRoute(e, net, sig, r, 0, 0, () => kmh(75), 20);
      return JSON.stringify(e.finish());
    };
    expect(play()).toBe(play());
  });

  it('una regla desconocida es un error de programación (lanza), no un fallo silencioso', () => {
    const e = new Evaluator({ ...DGT_2026_12, rules: DGT_2026_12.rules.filter((x) => x.id !== '13.1.7-L2') });
    expect(() => e.observe(frame(1, { ruleEvents: [rule('LANE_KEEPING')] }))).toThrow(/13\.1\.7-L2/);
  });
});
