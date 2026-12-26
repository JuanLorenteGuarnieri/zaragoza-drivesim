import { describe, expect, it } from 'vitest';
import { DGT_2026_12 } from './dgt-2026-12.ts';
import { Evaluator } from './evaluator.ts';
import type { EvaluationFrame, ExamReport, RoadSnapshot, VehicleSnapshot } from './types.ts';
import type { RuleEvent, RuleEventType } from '../road/rules-types.ts';
import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import type { ContactEvent } from '../world/collision.ts';

/**
 * UN escenario por cada falta cuya cobertura es `detected` o `event-driven`: si se añade una a un detector, esta prueba exige su golden.
 * Cada escenario devuelve el informe y debe contener una incidencia con ese `ruleId`.
 */
const road = (o: Partial<RoadSnapshot> = {}): RoadSnapshot => ({ laneId: 'L1', connectionId: null, maneuver: null, limitKmh: 50, zone30: false, control: null, nextControlM: null, signal: null, ...o });
const veh = (o: Partial<VehicleSnapshot> = {}): VehicleSnapshot => ({ x: 0, y: 0, psi: 0, speedKmh: 30, rpm: 2000, gear: 3, clutch: 0, brake: 0, parkingBrake: false, running: true, ...o });
type FrameOver = Omit<Partial<EvaluationFrame>, 'vehicle' | 'road'> & { vehicle?: Partial<VehicleSnapshot>; road?: Partial<RoadSnapshot> | null };
/** Reproduce `seconds` a `fps` Hz; `fn(t, k)` da lo que cambia en ese fotograma. */
function run(seconds: number, fn: (t: number) => FrameOver, fps = 30, t0 = 0): Evaluator {
  const e = new Evaluator();
  for (let k = 0; k <= seconds * fps; k++) {
    const t = t0 + k / fps;
    const { vehicle, road: r, ...rest } = fn(t - t0);
    e.observe({ t, vehicle: veh(vehicle), ...(r === null ? {} : { road: road(r ?? {}) }), ...rest });
  }
  return e;
}
const one = (over: FrameOver): Evaluator => run(0, () => over);
const rule = (type: RuleEventType, evidence: Record<string, number | string> = {}, connectionId?: string): RuleEvent => ({ type, vehicleId: 'player', t: 0, x: 0, y: 0, laneId: null, evidence, ...(connectionId !== undefined ? { connectionId } : {}) });
const ev = (type: RuleEventType, evidence: Record<string, number | string> = {}, extra: FrameOver = {}): Evaluator => one({ ruleEvents: [rule(type, evidence)], ...extra });
const stall = (v: Partial<VehicleSnapshot> = {}): Evaluator => one({ vehicle: v, powertrainEvents: [{ type: 'ENGINE_STALL', t: 0 } as PowertrainEvent] });
const contact = (c: Partial<ContactEvent>, v: Partial<VehicleSnapshot> = {}): Evaluator => one({ vehicle: v, contacts: [{ type: 'COLLISION', kind: 'building', obstacleId: 1, speed: 5, x: 0, y: 0, t: 0, ...c } as ContactEvent] });
const behind = { id: 'b', x: -8, y: 0, psi: 0, speed: 8, accel: 0 };
const inst = (o: Partial<NonNullable<EvaluationFrame['installation']>> = {}) => ({ seatbelt: 'ok' as const, mirrorsAdjusted: true, doorOpen: false, ...o });
const eq = (o: Partial<NonNullable<EvaluationFrame['equipment']>> = {}) => ({ lights: 'low' as const, fogLight: false, hazard: false, wipers: false, horn: false, demist: false, visor: false, ...o });
const night = { light: 'night' as const, weather: 'clear' as const };
const unlit = (lights: 'off' | 'position', s: number) => run(s, () => ({ vehicle: { speedKmh: 30 }, environment: night, equipment: eq({ lights }) }));
const weather = (w: 'rain' | 'fog' | 'mist' | 'sun' | 'clear', s: number, e: Partial<NonNullable<EvaluationFrame['equipment']>> = {}, r: Partial<RoadSnapshot> = {}) => run(s, () => ({ vehicle: { speedKmh: 30 }, environment: { light: 'day', weather: w }, equipment: eq(e), road: r }));
const examiner = (x: NonNullable<EvaluationFrame['examiner']>[number]) => one({ examiner: [x] });
const turn = (indicator: (t: number) => 'left' | 'right' | null, enterAt: number, exitAt: number, total: number, speed = 25) =>
  run(total, (t) => ({ vehicle: { speedKmh: speed, indicator: indicator(t) }, lookYawDeg: 60, road: t >= enterAt && t < exitAt ? { connectionId: 'C1', maneuver: 'left', laneId: null } : {} }));
const start = (ind: (t: number) => 'left' | 'right' | null, total: number) =>
  run(total, (t) => ({ vehicle: { speedKmh: t < 4 ? 0 : 5, indicator: ind(t) }, lookYawDeg: 0, road: { limitKmh: 30 } }));
const door = (v: Partial<VehicleSnapshot>, others: EvaluationFrame['others'] = [], look: boolean | null = null) =>
  run(2, (t) => ({ vehicle: { speedKmh: 0, ...v }, installation: inst({ doorOpen: t >= 1 }), ...(others !== undefined ? { others } : {}), ...(look === null ? {} : { lookYawDeg: look ? 40 : 0 }) }));

const GOLD: Record<string, () => Evaluator> = {
  // ---- eventos del motor de reglas
  '4.5-L1': () => ev('SPEED_EXCESS', { excessKmh: 15 }), '4.5-D1': () => ev('SPEED_EXCESS', { excessKmh: 25 }), '4.5-E3': () => ev('SPEED_EXCESS', { excessKmh: 35 }),
  '11.3-E1': () => ev('RED_LIGHT'), '11.3-D3': () => ev('AMBER_RUN'), '11.5.2-L1': () => ev('STOP_NOT_STOPPED'), '11.4-E1': () => ev('YIELD_FAILED'),
  '11.4-E2': () => ev('PROHIBITED_ENTRY'), '7.3-E1': () => ev('ROUNDABOUT_WRONG_WAY'),
  '11.5.2-E1': () => ev('PEDESTRIAN_PRIORITY', { crossing: 'z' }), '11.5.2-D1': () => ev('PEDESTRIAN_WAITING', { crossing: 'z' }), '11.5.2-L2': () => ev('STOPPED_PROHIBITED', { where: 'paso de peatones' }),
  '11.5.1-E2': () => ev('SOLID_LINE_CROSSED', { sameDirection: 0 }), '11.5.1-D1': () => ev('SOLID_LINE_CROSSED', { sameDirection: 1 }), '11.5.1-E1': () => ev('OVERTAKE_FORBIDDEN', { reasons: 'línea continua' }),
  '11.5.1-L1': () => ev('LANE_KEEPING', { line: 'dashed', side: 'left' }), '4.1-D4': () => ev('OPPOSITE_LANE_INVASION'), '13.1.7-L2': () => ev('LANE_KEEPING', { line: 'solid', side: 'right' }),
  '5.2-L1': () => ev('LANE_CHANGE_NO_SIGNAL', { indicator: 'off', side: 'left' }), '5.2-L2': () => ev('LANE_CHANGE_NO_SIGNAL', { indicator: 'right', side: 'left' }), '5.2-L3': () => ev('LANE_CHANGE_NO_SIGNAL', { indicator: 'left', side: 'left' }),
  '5.3-E3': () => ev('LANE_CHANGE_UNSAFE', { where: 'behind' }), '5.3-E4': () => ev('LANE_CHANGE_UNSAFE', { where: 'ahead' }),
  '6.4.3-E1': () => ev('OVERTAKE_ONCOMING'), '6.3-D2': () => ev('OVERTAKE_FORBIDDEN', { reasons: 'intersección' }), '11.4-D1': () => ev('PROHIBITED_TURN', { maneuver: 'left' }),
  '15.1.3-E1': () => ev('OPPOSITE_LANE_INVASION', {}, { environment: { light: 'day', weather: 'fog' } }), '4.2-D1': () => ev('TAILGATING', { level: 1 }),
  '4.3-E1': () => ev('CYCLIST_CLEARANCE', { gapM: 0.5, speedKmh: 40 }), '4.3-D1': () => ev('CYCLIST_CLEARANCE', { gapM: 1.2, speedKmh: 40 }),
  '7.2-L1': () => ev('INDICATOR_MISSING', { indicator: 'off', required: 'left' }), '7.2-L2': () => ev('INDICATOR_MISSING', { indicator: 'right', required: 'left' }), '7.2-L3': () => ev('INDICATOR_MISSING', { indicator: 'left', required: 'left' }),
  '7.5-E2': () => ev('BLOCKING_INTERSECTION'), '9.3-D1': () => ev('STOPPED_PROHIBITED', { where: 'carril bus' }), '9.3-L1': () => ev('PARKED_PROHIBITED', { where: 'acera' }),
  '9.4-L5': () => ev('PARKING_POSITION', { headingDeg: 20, maxHeadingDeg: 10, kerbGapM: 0.1, maxKerbGapM: 0.3 }), '9.4-D2': () => ev('PARKING_POSITION', { headingDeg: 1, maxHeadingDeg: 10, kerbGapM: 0.5, maxKerbGapM: 0.3 }), '9.4-E1': () => ev('PARKING_POSITION', { headingDeg: 1, maxHeadingDeg: 10, kerbGapM: 1.2, maxKerbGapM: 0.3 }),
  '11.5.3-E4': () => ev('RESERVED_LANE_USE'), '11.4-E5': () => ev('MANDATORY_DIRECTION'), '11.5.3-D2': () => ev('LANE_ARROW_VIOLATION'), '8.3-L1': () => ev('PROHIBITED_TURN', { maneuver: 'uturn' }),
  // ---- colisiones y tren motriz
  '15.1.1-E1': () => contact({ kind: 'building' }), '15.2-E1': () => contact({ kind: 'curb', speed: 1, x: 2 }), '15.2-L1': () => contact({ kind: 'curb', speed: 1, x: -1.5 }),
  '13.2.2-L1': () => stall(), '13.2.1-L2': () => stall({ brake: 0.5, clutch: 0 }), '13.1.5-L4': () => stall({ gear: 3, speedKmh: 10 }), '13.1.6-L2': () => stall({ parkingBrake: true }),
  '13.1.6-D1': () => run(3, (t) => ({ vehicle: { parkingBrake: true, speedKmh: 0 }, powertrainEvents: t === 0 || Math.abs(t - 2) < 0.01 ? [{ type: 'ENGINE_STALL', t } as PowertrainEvent] : [] })),
  '13.1.1-L1': () => one({ vehicle: { gear: 1, clutch: 0 }, powertrainEvents: [{ type: 'ENGINE_START', t: 0 } as PowertrainEvent] }),
  // ---- heurísticos
  '15.1.2-E1': () => one({ vehicle: { speedKmh: 36 }, others: [{ ...behind, accel: -6 }] }),
  '15.1.4-E1': () => run(0.6, () => ({ vehicle: { speedKmh: 50, slipAngle: 0.26 } })),
  '13.1.6-L1': () => run(3, () => ({ vehicle: { speedKmh: 25, parkingBrake: true } })),
  '13.1.5-D1': () => run(4, () => ({ vehicle: { speedKmh: 36, parkingBrake: true } })),
  // ---- mandos (13)
  '13.1.2-L1': () => run(4, () => ({ vehicle: { speedKmh: 40, clutch: 0.9, brake: 0, throttle: 0 } })),
  '13.1.3-L1': () => run(2, (t) => ({ vehicle: { speedKmh: Math.max(0, 50 - 21.6 * t), brake: 0.9 } })),
  '7.5-L1': () => run(2, (t) => ({ vehicle: { speedKmh: Math.max(0, 50 - 21.6 * t), brake: 0.9 }, road: { nextControlM: 10, control: 'stop' } })),
  '13.1.4-L1': () => run(2, (t) => ({ vehicle: { throttle: Math.floor(t / 0.2) % 2 === 0 ? 0 : 1 } })),
  '13.1.5-L1': () => run(3, () => ({ vehicle: { speedKmh: 60, rpm: 5000 } })),
  '13.1.5-L2': () => run(2, () => ({ vehicle: { speedKmh: 40, gear: 0, brake: 0.3 } })),
  '13.1.7-L3': () => run(1, (t) => ({ vehicle: { speedKmh: 40, steer: t < 0.5 ? 0 : 0.8 } })),
  '13.1.8-L1': () => run(80, () => ({ vehicle: { speedKmh: 60, rpm: 4000, gear: 3 } })),
  '13.2.1-L1': () => run(1, (t) => ({ vehicle: { speedKmh: 50, clutch: 0.8, brake: t < 0.5 ? 0 : 0.3 } })),
  '13.2.2-E1': () => run(1.5, () => ({ vehicle: { speedKmh: 1, gear: 1, longSpeed: -0.5 } })),
  '13.2.2-L2': () => run(2, () => ({ vehicle: { speedKmh: 0, gear: 0, rpm: 4000 } })),
  '13.2.2-L3': () => run(1.5, (t) => ({ vehicle: { speedKmh: t < 1 ? 0 : 8 } })),
  '13.2.3-L2': () => one({ shifts: [{ kind: 'grind', from: 2, to: 3 }] }),
  '13.2.4-L1': () => run(2, () => ({ vehicle: { speedKmh: 15, clutch: 0.8, yawRate: 0.3 } })), '13.2.4-D1': () => run(2, () => ({ vehicle: { speedKmh: 40, clutch: 0.8, yawRate: 0.3 } })),
  '13.2.5-L1': () => run(1, () => ({ vehicle: { speedKmh: 25, brake: 0.6, yawRate: 0.3 } })), '13.2.5-D1': () => run(1, () => ({ vehicle: { speedKmh: 50, brake: 0.6, yawRate: 0.3 } })),
  '13.2.6-L1': () => run(1, (t) => ({ vehicle: { speedKmh: 30, gear: t < 0.5 ? 2 : 3, clutch: 0.8, throttle: 0.6 } })),
  // ---- instalación y accesorios
  '2.3-E1': () => one({ vehicle: { speedKmh: 10 }, installation: inst({ seatbelt: 'off' }) }), '2.3-L1': () => one({ vehicle: { speedKmh: 10 }, installation: inst({ seatbelt: 'loose' }) }),
  '2.2-L1': () => one({ vehicle: { speedKmh: 10 }, installation: inst({ mirrorsAdjusted: false }) }), '14.3-L3': () => one({ vehicle: { speedKmh: 10 }, installation: inst({ doorOpen: true }) }),
  '12.2-L1': () => unlit('off', 6), '12.3-L1': () => unlit('position', 6), '12.1-E1': () => unlit('off', 22),
  '12.4-E1': () => one({ equipment: eq({ lights: 'high' }), others: [{ id: 'o', x: 30, y: 0, psi: Math.PI, speed: 8, accel: 0 }] }), '12.4-L2': () => one({ equipment: eq({ lights: 'high' }), vehicle: { speedKmh: 30 }, road: { limitKmh: 30 } }),
  '12.5-L1': () => weather('clear', 6, { fogLight: true }), '12.5-L2': () => weather('fog', 6, { fogLight: false }),
  '12.6-L1': () => run(4, () => ({ vehicle: { speedKmh: 30 }, equipment: eq({ hazard: true }) })),
  '14.1-L1': () => weather('rain', 6, { wipers: false }), '14.1-E1': () => weather('rain', 22, { wipers: false }),
  '14.4-L1': () => weather('mist', 6, { demist: false }), '14.4-E1': () => weather('mist', 22, { demist: false }),
  '14.2-L2': () => run(1, (t) => ({ equipment: eq({ horn: t > 0.3 }) })), '4.5-L2': () => run(8, () => ({ vehicle: { speedKmh: 48 }, environment: { light: 'day', weather: 'rain' }, equipment: eq({ wipers: true }), road: { limitKmh: 50 } })),
  // ---- contexto de la maniobra
  '3.1-L1': () => start(() => null, 6), '3.2-L1': () => start(() => null, 6), '3.2-L2': () => start((t) => (t >= 3 ? 'right' : null), 6), '3.2-L3': () => start((t) => (t >= 3.8 ? 'left' : null), 6), '3.2-L4': () => start((t) => (t >= 3 ? 'left' : null), 14),
  '7.2-L4': () => turn((t) => (t >= 0 ? 'left' : null), 15, 17, 18), '7.2-L5': () => turn((t) => (t >= 8 && t < 15.5 ? 'left' : null), 13, 17, 18), '7.2-L6': () => turn((t) => (t >= 8 ? 'left' : null), 13, 15, 24),
  '5.1-L1': () => run(8, (t) => ({ lookYawDeg: 0, vehicle: { speedKmh: 40, indicator: t >= 3 ? 'left' : null }, road: { nextControlM: null } })),
  '7.1-L2': () => run(8, (t) => ({ lookYawDeg: 0, vehicle: { speedKmh: 40, indicator: t >= 3 ? 'left' : null }, road: { connectionId: 'C1', maneuver: 'left', laneId: null } })),
  '4.4-L1': () => run(13, () => ({ vehicle: { speedKmh: 10 }, road: { limitKmh: 50 } })), '4.4-D1': () => run(13, () => ({ vehicle: { speedKmh: 10 }, road: { limitKmh: 50 }, others: [behind] })),
  '4.5-D4': () => run(9, (t) => ({ vehicle: { speedKmh: t < 2 ? 20 : 0 } })), '4.5-E5': () => run(9, (t) => ({ vehicle: { speedKmh: t < 2 ? 20 : 0 }, others: [behind] })),
  '11.3-L2': () => run(7, (t) => ({ vehicle: { speedKmh: t < 1 ? 10 : 0 }, road: { signal: 'green', nextControlM: 5, control: 'signal' } })),
  '11.3-D2': () => run(7, (t) => ({ vehicle: { speedKmh: t < 1 ? 10 : 0 }, road: { signal: 'green', nextControlM: 5, control: 'signal' }, others: [behind] })),
  '9.4-L4': () => run(17, () => ({ vehicle: { speedKmh: 3.6, gear: -1, longSpeed: -1 } }), 10), '9.4-D6': () => run(17, () => ({ vehicle: { speedKmh: 3.6, gear: -1, longSpeed: -1 }, others: [behind] }), 10),
  '9.4-L6': () => door({ parkingBrake: false, gear: 1, running: false }), '9.4-L7': () => door({ parkingBrake: true, gear: 0, running: false }), '9.4-L9': () => door({ parkingBrake: true, gear: 1, running: true }),
  '9.4-L10': () => door({ parkingBrake: true, gear: 1, running: false }, [], false), '9.4-E4': () => door({ parkingBrake: true, gear: 1, running: false }, [{ id: 'p', x: -3, y: 1, psi: 0, speed: 5, accel: 0 }]),
  '7.5-D1': () => run(5, (t) => ({ vehicle: { speedKmh: t < 1 ? 10 : 0 }, road: { connectionId: 'C1', maneuver: 'left', laneId: null } })),
  '7.5-E1': () => run(5, (t) => ({ vehicle: { speedKmh: t < 1 ? 10 : 0 }, road: { connectionId: 'C1', maneuver: 'left', laneId: null }, others: [behind] })),
  '7.5-L2': () => run(5, (t) => ({ vehicle: { speedKmh: t < 1 ? 10 : 0 }, road: { control: 'stop', nextControlM: 12 } })),
  '7.4-L3': () => run(5, (t) => ({ vehicle: { speedKmh: 35, indicator: 'left' }, lookYawDeg: 60, road: t >= 3 ? { connectionId: 'C1', maneuver: 'left', laneId: null } : {} })),
  '7.4-E1': () => run(5, (t) => ({ vehicle: { speedKmh: 50, indicator: 'left' }, lookYawDeg: 60, road: t >= 3 ? { connectionId: 'C1', maneuver: 'left', laneId: null } : {} })),
  // ---- examinador y agentes (la fuente llega en la Fase 6)
  '1.1-L1': () => examiner({ type: 'check-failed' }), '15.1.6-E1': () => examiner({ type: 'intervention' }),
  '15.3-E1': () => run(0, () => ({ examiner: [{ type: 'instruction-ignored' }, { type: 'instruction-ignored' }, { type: 'instruction-ignored' }] })),
  '11.1-E1': () => examiner({ type: 'agent-signal', response: 'ignored' }), '11.1-D1': () => examiner({ type: 'agent-signal', response: 'delayed-obstructing' }), '11.1-L1': () => examiner({ type: 'agent-signal', response: 'delayed' }),
  '14.2-E1': () => examiner({ type: 'unknown-control', control: 'horn' }), '14.3-E1': () => examiner({ type: 'unknown-control', control: 'safety' }),
};

const report = (id: string): ExamReport => (GOLD[id] as () => Evaluator)().finish();

describe('catálogo de faltas · cobertura con una prueba golden por falta', () => {
  const covered = DGT_2026_12.rules.filter((r) => r.coverage === 'detected' || r.coverage === 'event-driven').map((r) => r.id);

  it('hay un golden para CADA falta detectada o dirigida por eventos, y ninguno sobra', () => {
    const have = new Set(Object.keys(GOLD));
    expect({ sinGolden: covered.filter((i) => !have.has(i)), goldenSobrante: [...have].filter((i) => !covered.includes(i)) }.sinGolden).toEqual([]);
    expect([...have].filter((i) => !covered.includes(i))).toEqual([]);
  });

  it.each(covered)('%s se produce en su escenario', (id) => {
    const rep = report(id);
    expect(rep.incidents.map((i) => i.ruleId)).toContain(id);
  });

  it('el escenario limpio no produce ninguna incidencia con los mandos, el entorno y la instalación informados', () => {
    const e = run(20, () => ({ vehicle: { speedKmh: 40, throttle: 0.3, steer: 0, yawRate: 0, longSpeed: 11, rpm: 2200 }, lookYawDeg: 0, installation: inst(), environment: { light: 'day', weather: 'clear' }, equipment: eq({ lights: 'low' }), road: {} }));
    expect(e.incidents).toEqual([]);
  });
});

describe('catálogo de faltas · casos que NO deben dar falta (detectores sin falsos positivos)', () => {
  const none = (e: Evaluator, ...ids: string[]): void => {
    const got = e.finish().incidents.map((i) => i.ruleId);
    for (const id of ids) expect(got, id).not.toContain(id);
  };
  it('frenada progresiva o pedal pisado sin decelerar no es frenada brusca (13.1.3)', () => {
    none(run(3, (t) => ({ vehicle: { speedKmh: Math.max(0, 50 - 7.2 * t), brake: 0.9 } })), '13.1.3-L1');
    none(run(3, () => ({ vehicle: { speedKmh: 50, brake: 0.9 } })), '13.1.3-L1');
  });
  it('retroceder 0,3 m al arrancar no es «dejar caer» el coche (13.2.2), y 10 m de marcha atrás no superan los 15 m', () => {
    none(run(1, () => ({ vehicle: { speedKmh: 1, gear: 1, longSpeed: -0.3 } })), '13.2.2-E1');
    none(run(10, () => ({ vehicle: { speedKmh: 3.6, gear: -1, longSpeed: -1 } }), 10), '9.4-L4', '9.4-D6');
  });
  it('un cambio de marcha con el embrague pisado unos instantes no es «rodar con el embrague pisado» (13.1.2)', () => {
    none(run(2, () => ({ vehicle: { speedKmh: 40, clutch: 0.9 } }), 30), '13.1.2-L1');
  });
  it('de día, sin lluvia ni niebla, las luces y los accesorios no se califican', () => {
    const e = run(40, () => ({ vehicle: { speedKmh: 40 }, environment: { light: 'day', weather: 'clear' }, equipment: eq({ lights: 'off' }) }));
    expect(e.incidents).toEqual([]);
  });
  it('un giro bien señalizado (con 3 s de antelación, mantenido y apagado después) no da faltas de intermitente', () => {
    const e = turn((t) => (t >= 7 && t < 16 ? 'left' : null), 10, 13, 20);
    expect(e.incidents.filter((i) => i.examKey === '7.2')).toEqual([]);
  });
  it('arrancar con el intermitente izquierdo puesto 3 s antes y mirando a la izquierda no da faltas de incorporación', () => {
    const e = run(14, (t) => ({ vehicle: { speedKmh: t < 4 ? 0 : 20, indicator: t >= 1 && t < 9 ? 'left' : null }, lookYawDeg: t >= 3 && t < 3.6 ? 45 : 0, road: { limitKmh: 30 } }));
    expect(e.incidents.filter((i) => i.examKey === '3.1' || i.examKey === '3.2')).toEqual([]);
  });
  it('ir despacio con un vehículo delante a menos de 30 m o con un control próximo está justificado (4.4)', () => {
    none(run(15, () => ({ vehicle: { speedKmh: 10 }, road: { limitKmh: 50 }, others: [{ id: 'f', x: 15, y: 0, psi: 0, speed: 3, accel: 0 }] })), '4.4-L1', '4.4-D1');
    none(run(15, () => ({ vehicle: { speedKmh: 10 }, road: { limitKmh: 50, nextControlM: 20, control: 'stop' } })), '4.4-L1', '4.4-D1');
  });
  it('la parada inicial con el motor en marcha (antes de moverse) no es una parada sin causa (4.5)', () => {
    none(run(12, () => ({ vehicle: { speedKmh: 0 } })), '4.5-D4', '4.5-E5');
  });
});
