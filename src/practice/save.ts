import { APP_VERSION, DATA_VERSION } from '../app/version.ts';
import type { Repository } from '../storage/repository.ts';
import type { LessonProgress, SessionRecord } from '../storage/schema.ts';
import type { Lesson } from './lessons.ts';
import type { LessonStatus } from './runner.ts';

/** Guarda una sesión de práctica y anota el intento de la lección (mejor puntuación, estado «superada»). */
export async function saveLessonAttempt(repo: Repository, lesson: Lesson, st: LessonStatus, o: { id: string; startedAt: string; distanceM: number; rulesVersion: string }): Promise<LessonProgress> {
  const session: Omit<SessionRecord, 'updatedAt'> = { id: o.id, mode: 'practice', scenario: lesson.scenario, startedAt: o.startedAt, durationSeconds: st.seconds, distanceM: Math.round(o.distanceM), appVersion: APP_VERSION, dataVersion: DATA_VERSION, rulesVersion: o.rulesVersion, seed: null, lessonId: lesson.id };
  await repo.saveSession(session);
  return repo.recordLessonAttempt(lesson.id, { passed: st.passed, score: st.score });
}
