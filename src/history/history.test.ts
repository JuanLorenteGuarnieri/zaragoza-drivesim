import { describe, expect, it } from 'vitest';
import { DGT_2026_12, Evaluator } from '../sim-core/index.ts';
import type { ExamReport } from '../sim-core/index.ts';
import type { ExamRecord, LessonProgress, SessionRecord } from '../storage/schema.ts';
import { computeStats, examScore, formatDuration } from './stats.ts';

const rep = (rules: string[]): ExamReport => {
  const e = new Evaluator(DGT_2026_12, { mode: 'exam' });
  const ev = (type: string) => ({ type, vehicleId: 'p', t: 0, x: 0, y: 0, laneId: null, evidence: type === 'SPEED_EXCESS' ? { excessKmh: 15 } : {} }) as never;
  rules.forEach((r, i) => e.observe({ t: i * 20, vehicle: { x: 0, y: 0, psi: 0, speedKmh: 30, rpm: 2000, gear: 3, clutch: 0, brake: 0, parkingBrake: false, running: true }, ruleEvents: [ev(r)] }));
  return e.finish(1600);
};
const exam = (i: number, endReason: ExamRecord['endReason'], rules: string[]): ExamRecord => {
  const report = rep(rules);
  return { id: `e${i}`, sessionId: `s${i}`, routeId: 'grid-a', endReason, completedRoute: endReason === 'route-complete', verdict: report.verdict, verdictConfirmedOnly: report.verdictConfirmedOnly, counts: report.counts, durationSeconds: 1600, meetsMinimumDuration: true, report, startedAt: `2026-12-0${i}T10:00:00.000Z`, updatedAt: 'x' };
};
const sess = (i: number, d = 600, m = 3000): SessionRecord => ({ id: `s${i}`, mode: 'exam', scenario: 'grid', startedAt: `2026-12-0${i}T10:00:00.000Z`, durationSeconds: d, distanceM: m, appVersion: 'x', dataVersion: 'x', rulesVersion: 'dgt-2026-12', seed: 1, updatedAt: 'x' });
const les = (id: string, state: LessonProgress['state'], best: number): LessonProgress => ({ lessonId: id, state, bestScore: best, attempts: 1, lastAttemptAt: 'x', updatedAt: 'x' });

describe('Estadísticas del historial', () => {
  it('sin datos: ceros y nulos, sin dividir por cero', () => {
    expect(computeStats([], [], [])).toMatchObject({ sessions: 0, exams: 0, passRate: null, avgFaults: null, streak: 0, topFaults: [], progress: [], lessons: { passed: 0, total: 8, averageBest: null } });
  });

  it('tasa de aprobados sin contar los abandonados; racha desde el más reciente', () => {
    const exams = [exam(1, 'route-complete', []), exam(2, 'eliminatory', ['RED_LIGHT']), exam(3, 'route-complete', []), exam(4, 'aborted', ['RED_LIGHT']), exam(5, 'route-complete', [])];
    const s = computeStats([], exams, []);
    expect(s.exams).toBe(5);
    expect(s.examsPassed).toBe(3);
    expect(s.examsFailed).toBe(1);
    expect(s.passRate).toBe(0.75);
    expect(s.streak).toBe(2); // e5 y e3 (e4 abandonado no corta la racha); e2 la corta
    expect(s.progress.map((p) => p.score)).toEqual([100, 60, 100, 60, 100]);
  });

  it('frecuencia de faltas ordenada por repeticiones, luego gravedad; media por examen', () => {
    const exams = [exam(1, 'route-complete', ['RED_LIGHT', 'SPEED_EXCESS']), exam(2, 'route-complete', ['SPEED_EXCESS']), exam(3, 'route-complete', ['SPEED_EXCESS', 'RED_LIGHT'])];
    const s = computeStats([], exams, [], 2);
    expect(s.topFaults.map((f) => [f.ruleId, f.count])).toEqual([['4.5-L1', 3], ['11.3-E1', 2]]);
    expect(s.avgFaults).toEqual({ E: 0.67, D: 0, L: 1 });
  });

  it('suma tiempo y distancia de las sesiones y resume las lecciones', () => {
    const s = computeStats([sess(1, 600, 3000), sess(2, 90.4, 500)], [], [les('arranque', 'passed', 90), les('stop', 'in-progress', 50), les('cambios', 'available', 0)]);
    expect(s.drivingSeconds).toBe(690);
    expect(s.distanceM).toBe(3500);
    expect(s.lessons).toEqual({ passed: 1, total: 8, averageBest: 70 });
  });

  it('la puntuación orientativa y el formato de duración', () => {
    expect(examScore({ E: 0, D: 0, L: 0 })).toBe(100);
    expect(examScore({ E: 1, D: 1, L: 1 })).toBe(40);
    expect(examScore({ E: 3, D: 0, L: 0 })).toBe(0);
    expect(formatDuration(75)).toBe('1 min 15 s');
    expect(formatDuration(3700)).toBe('1 h 1 min');
  });
});
