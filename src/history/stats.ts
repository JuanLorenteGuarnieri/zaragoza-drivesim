import type { ExamRecord, LessonProgress, SessionRecord } from '../storage/schema.ts';
import { LESSONS } from '../practice/lessons.ts';

/** Puntuación orientativa de un examen: 100 − 40 por eliminatoria − 15 por deficiente − 5 por leve (mínimo 0). No es una nota oficial. */
export const examScore = (c: { E: number; D: number; L: number }): number => Math.max(0, 100 - 40 * c.E - 15 * c.D - 5 * c.L);

export interface FaultFrequency {
  readonly ruleId: string;
  readonly examKey: string;
  readonly title: string;
  readonly severity: 'E' | 'D' | 'L';
  readonly count: number;
}

export interface Stats {
  readonly sessions: number;
  readonly exams: number;
  readonly examsPassed: number;
  readonly examsFailed: number;
  readonly passRate: number | null;
  readonly drivingSeconds: number;
  readonly distanceM: number;
  readonly avgFaults: { readonly E: number; readonly D: number; readonly L: number } | null;
  readonly topFaults: readonly FaultFrequency[];
  /** Exámenes de más antiguo a más reciente, para dibujar la evolución. */
  readonly progress: ReadonlyArray<{ readonly startedAt: string; readonly score: number; readonly verdict: 'APTO' | 'NO APTO' }>;
  /** Exámenes aprobados seguidos contando desde el más reciente. */
  readonly streak: number;
  readonly lessons: { readonly passed: number; readonly total: number; readonly averageBest: number | null };
}

/** Estadísticas del historial (RO-03). Puras y deterministas. Los exámenes «abandonados» cuentan en el total pero no en la tasa de aprobados. */
export function computeStats(sessions: readonly SessionRecord[], exams: readonly ExamRecord[], lessons: readonly LessonProgress[], topN = 5): Stats {
  const done = exams.filter((e) => e.endReason !== 'aborted');
  const passed = done.filter((e) => e.verdict === 'APTO').length;
  const freq = new Map<string, FaultFrequency>();
  for (const e of exams)
    for (const i of e.report.incidents) {
      const prev = freq.get(i.ruleId);
      freq.set(i.ruleId, { ruleId: i.ruleId, examKey: i.examKey, title: i.title, severity: i.severity, count: (prev?.count ?? 0) + i.occurrences });
    }
  const sum = { E: 0, D: 0, L: 0 };
  for (const e of exams) {
    sum.E += e.counts.E;
    sum.D += e.counts.D;
    sum.L += e.counts.L;
  }
  const ordered = [...exams].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  let streak = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const e = ordered[i] as ExamRecord;
    if (e.endReason === 'aborted') continue;
    if (e.verdict === 'APTO') streak++;
    else break;
  }
  const best = lessons.filter((l) => l.bestScore > 0).map((l) => l.bestScore);
  const sevOrder = { E: 3, D: 2, L: 1 } as const;
  return {
    sessions: sessions.length,
    exams: exams.length,
    examsPassed: passed,
    examsFailed: done.length - passed,
    passRate: done.length === 0 ? null : Math.round((100 * passed) / done.length) / 100,
    drivingSeconds: Math.round(sessions.reduce((a, s) => a + s.durationSeconds, 0)),
    distanceM: Math.round(sessions.reduce((a, s) => a + s.distanceM, 0)),
    avgFaults: exams.length === 0 ? null : { E: round2(sum.E / exams.length), D: round2(sum.D / exams.length), L: round2(sum.L / exams.length) },
    topFaults: [...freq.values()].sort((a, b) => b.count - a.count || sevOrder[b.severity] - sevOrder[a.severity] || a.ruleId.localeCompare(b.ruleId)).slice(0, topN),
    progress: ordered.map((e) => ({ startedAt: e.startedAt, score: examScore(e.counts), verdict: e.verdict })),
    streak,
    lessons: { passed: lessons.filter((l) => l.state === 'passed').length, total: LESSONS.length, averageBest: best.length === 0 ? null : Math.round(best.reduce((a, b) => a + b, 0) / best.length) },
  };
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

export const formatDuration = (s: number): string => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min ${Math.floor(s % 60)} s`;
};
