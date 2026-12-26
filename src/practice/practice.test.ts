import { describe, expect, it } from 'vitest';
import { DGT_2026_12 } from '../sim-core/index.ts';
import type { Incident } from '../sim-core/index.ts';
import { LESSONS, lessonById } from './lessons.ts';
import type { Lesson } from './lessons.ts';
import { LessonRunner } from './runner.ts';
import type { LessonFrame } from './runner.ts';

const inc = (ruleId: string, severity: 'E' | 'D' | 'L' = 'L', occurrences = 1): Incident => ({ id: `i-${ruleId}`, ruleId, examKey: ruleId.split('-')[0] as string, keyLevel: 'exact', rulesVersion: 'x', title: 't', severity, status: 'guide', observability: 'state', simTime: 0, lastSimTime: 0, occurrences, position: { x: 0, y: 0, z: 0 }, roadContext: { laneId: null, connectionId: null, limitKmh: 50, zone30: false, control: null }, vehicleState: { speedKmh: 0, rpm: 0, gear: 0, clutch: 0, brake: 0, parkingBrake: false, indicators: 'off' }, evidence: [], source: 'T' });
const fr = (t: number, speedKmh: number, o: Partial<LessonFrame> = {}): LessonFrame => ({ t, speedKmh, running: true, stalls: 0, shiftsOk: 0, shiftsFailed: 0, incidents: [], ...o });
const lesson = (criteria: Lesson['criteria'], maxSeconds = 100): Lesson => ({ id: 'x', title: 'x', objective: 'x', scenario: 'flat', steps: [], criteria, maxSeconds, tips: [] });
/** Reproduce velocidades (km/h) a 10 Hz. */
function play(r: LessonRunner, speeds: readonly number[], o: (t: number, k: number) => Partial<LessonFrame> = () => ({})): ReturnType<LessonRunner['update']> {
  let st = r.status();
  speeds.forEach((v, k) => (st = r.update(fr(k / 10, v, o(k / 10, k)))));
  return st;
}
const ramp = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);

describe('Lecciones: definiciones', () => {
  it('hay 8, con ids únicos, criterios, pasos y topes de tiempo', () => {
    expect(LESSONS.length).toBe(8);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(8);
    for (const l of LESSONS) {
      expect(l.criteria.length, l.id).toBeGreaterThan(0);
      expect(l.steps.length, l.id).toBeGreaterThan(0);
      expect(l.maxSeconds, l.id).toBeGreaterThan(60);
      expect(['flat', 'town']).toContain(l.scenario);
      expect(new Set(l.criteria.map((c) => c.id)).size, l.id).toBe(l.criteria.length);
    }
    expect(lessonById('pendiente')?.gradePercent).toBe(8);
    expect(lessonById('nada')).toBeUndefined();
  });

  it('TODAS las faltas que vigilan las lecciones existen en el catálogo', () => {
    const ids = new Set(DGT_2026_12.rules.map((r) => r.id));
    for (const l of LESSONS) for (const c of l.criteria) if (c.kind === 'noFaults') for (const id of c.ruleIds) expect(ids.has(id), `${l.id}: ${id}`).toBe(true);
  });

  it('las lecciones de tráfico (STOP, semáforos, glorieta) son del pueblo y las de mandos, del llano', () => {
    expect(LESSONS.filter((l) => l.scenario === 'town').map((l) => l.id)).toEqual(['stop', 'semaforos', 'glorieta', 'velocidad']);
  });
});

describe('LessonRunner · métricas', () => {
  const R = (c: Lesson['criteria']) => new LessonRunner(lesson(c));
  it('cuenta los arranques desde parado (y no los de un coche con el motor calado)', () => {
    const r = R([{ id: 'a', label: 'a', kind: 'atLeast', metric: 'starts', value: 3 }]);
    const st = play(r, [0, 0, ...ramp(0, 12, 5), ...ramp(12, 0, 5), 0, ...ramp(0, 12, 5), ...ramp(12, 0, 5), 0, ...ramp(0, 12, 5)]);
    expect(st.criteria[0]).toMatchObject({ current: 3, met: true });
    const q = R([{ id: 'a', label: 'a', kind: 'atLeast', metric: 'starts', value: 1 }]);
    q.update(fr(0, 0, { running: false }));
    expect(q.update(fr(1, 10, { running: false })).criteria[0]?.current).toBe(0);
  });

  it('los calados y los cambios se miden desde el inicio de la lección, no de la sesión', () => {
    const r = R([{ id: 'c', label: 'c', kind: 'atMost', metric: 'stalls', value: 0 }, { id: 'o', label: 'o', kind: 'atLeast', metric: 'shiftsOk', value: 2 }, { id: 'f', label: 'f', kind: 'atMost', metric: 'shiftFails', value: 0 }]);
    r.update(fr(0, 0, { stalls: 5, shiftsOk: 10, shiftsFailed: 3 }));
    const st = r.update(fr(1, 5, { stalls: 6, shiftsOk: 12, shiftsFailed: 3 }));
    expect(st.criteria.map((c) => [c.current, c.met])).toEqual([[1, false], [2, true], [0, true]]);
  });

  it('una parada completa cuenta solo si venía de ≥ 15 km/h', () => {
    const r = R([{ id: 's', label: 's', kind: 'atLeast', metric: 'stopsFromSpeed', value: 2 }]);
    const st = play(r, [0, ...ramp(0, 20, 5), ...ramp(20, 0, 8), 0, ...ramp(0, 10, 5), ...ramp(10, 0, 5), 0, ...ramp(0, 30, 5), ...ramp(30, 0, 8), 0]);
    expect(st.criteria[0]?.current).toBe(2);
  });

  it('las paradas ante un STOP cuentan solo con control «stop» a menos de 8 m', () => {
    const r = R([{ id: 's', label: 's', kind: 'atLeast', metric: 'stopsAtStop', value: 1 }]);
    const road = (control: string, d: number) => ({ road: { connectionId: null, control, nextControlM: d, signal: null, onRing: false } });
    play(r, [0, ...ramp(0, 15, 5), ...ramp(15, 0, 5), 0], () => road('signal', 3));
    expect(r.status().criteria[0]?.current).toBe(0);
    const q = R([{ id: 's', label: 's', kind: 'atLeast', metric: 'stopsAtStop', value: 1 }]);
    play(q, [0, ...ramp(0, 15, 5), ...ramp(15, 0, 5), 0], () => road('stop', 3));
    expect(q.status().criteria[0]?.current).toBe(1);
  });

  it('cuenta cruces con el semáforo en verde al entrar en el movimiento, no con rojo', () => {
    const run = (color: 'green' | 'red'): number => {
      const r = R([{ id: 'g', label: 'g', kind: 'atLeast', metric: 'greenCrossings', value: 1 }]);
      r.update(fr(0, 20, { road: { connectionId: null, control: 'signal', nextControlM: 12, signal: color, onRing: false } }));
      r.update(fr(1, 20, { road: { connectionId: 'c1', control: null, nextControlM: null, signal: null, onRing: false } }));
      return r.status().criteria[0]?.current ?? -1;
    };
    expect(run('green')).toBe(1);
    expect(run('red')).toBe(0);
  });

  it('cuenta una glorieta al salir tras ≥ 1 s dentro', () => {
    const run = (ringSeconds: number): number => {
      const r = R([{ id: 'r', label: 'r', kind: 'atLeast', metric: 'roundaboutExits', value: 1 }]);
      const road = (onRing: boolean) => ({ connectionId: null, control: null, nextControlM: null, signal: null, onRing });
      r.update(fr(0, 20, { road: road(false) }));
      for (let k = 1; k <= ringSeconds * 10; k++) r.update(fr(k / 10, 20, { road: road(true) }));
      r.update(fr(ringSeconds + 0.1, 20, { road: road(false) }));
      return r.status().criteria[0]?.current ?? -1;
    };
    expect(run(2)).toBe(1);
    expect(run(0.5)).toBe(0);
  });

  it('los segundos sin exceso de velocidad se reinician con cada nueva falta de velocidad', () => {
    const r = R([{ id: 'v', label: 'v', kind: 'atLeast', metric: 'cleanSecondsSpeed', value: 10 }]);
    let st = play(r, Array(80).fill(30));
    expect(st.criteria[0]?.current).toBeCloseTo(7.9, 1);
    r.update(fr(8, 30, { incidents: [inc('4.5-L1')] }));
    st = r.update(fr(8.1, 30, { incidents: [inc('4.5-L1')] }));
    expect(st.criteria[0]?.current).toBeCloseTo(0.1, 1);
    st = r.update(fr(8.2, 30, { incidents: [inc('4.5-L1', 'L', 2)] })); // otra ocurrencia de la misma incidencia
    expect(st.criteria[0]?.current).toBe(0);
  });

  it('las faltas vigiladas impiden aprobar; las otras no', () => {
    const r = R([{ id: 'f', label: 'f', kind: 'noFaults', ruleIds: ['13.2.2-L3'] }]);
    play(r, [0, 5, 10]);
    expect(r.status().criteria[0]?.met).toBe(true);
    expect(r.update(fr(1, 10, { incidents: [inc('4.2-D1')] })).criteria[0]?.met).toBe(true);
    expect(r.update(fr(2, 10, { incidents: [inc('13.2.2-L3')] })).criteria[0]).toMatchObject({ met: false, current: 1 });
  });
});

describe('LessonRunner · resultado', () => {
  it('supera la lección cuando se cumplen todos los criterios y NO la «des-supera» después', () => {
    const r = new LessonRunner(lessonById('arranque') as Lesson);
    const sp = [0, 0, ...ramp(0, 12, 5), ...ramp(12, 0, 5), 0, ...ramp(0, 12, 5), ...ramp(12, 0, 5), 0, ...ramp(0, 12, 5)];
    expect(play(r, sp).passed).toBe(true);
    expect(r.update(fr(10, 10, { stalls: 4 })).passed).toBe(true);
    expect(r.finished).toBe(true);
  });

  it('agota el tiempo si no se cumplen los criterios', () => {
    const r = new LessonRunner(lesson([{ id: 'a', label: 'a', kind: 'atLeast', metric: 'starts', value: 9 }], 30));
    r.update(fr(0, 0));
    const st = r.update(fr(31, 0));
    expect(st.timedOut).toBe(true);
    expect(st.passed).toBe(false);
    expect(r.finished).toBe(true);
  });

  it('la puntuación resta por gravedad (máx. 3 repeticiones por falta) y no baja de 0', () => {
    const r = new LessonRunner(lesson([{ id: 'a', label: 'a', kind: 'atLeast', metric: 'starts', value: 9 }]));
    expect(r.update(fr(0, 0, { incidents: [inc('x-L1', 'L'), inc('y-D1', 'D'), inc('z-E1', 'E', 9)] })).score).toBe(100 - 3 - 10 - 75 < 0 ? 0 : 100 - 3 - 10 - 75);
    expect(new LessonRunner(lesson([])).update(fr(0, 0, { incidents: [inc('a-E1', 'E', 3), inc('b-E1', 'E', 3), inc('c-E1', 'E', 3), inc('d-E1', 'E', 3)] })).score).toBe(0);
    expect(new LessonRunner(lesson([])).update(fr(0, 0)).score).toBe(100);
  });

  it('una lección sin criterios no se supera sola', () => {
    expect(new LessonRunner(lesson([])).update(fr(0, 5)).passed).toBe(false);
  });
});
