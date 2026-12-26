import { APP_VERSION, DATA_VERSION } from '../app/version.ts';
import type { Repository } from '../storage/repository.ts';
import type { ExamRecord, SessionRecord } from '../storage/schema.ts';
import type { ExamResult } from './controller.ts';

/** Convierte el resultado de un examen en los registros que se guardan y los persiste. Devuelve los ids. */
export async function saveExam(repo: Repository, r: ExamResult, ids: { session: string; exam: string }): Promise<{ session: SessionRecord['id']; exam: ExamRecord['id'] }> {
  const session: Omit<SessionRecord, 'updatedAt'> = { id: ids.session, mode: 'exam', scenario: 'grid', startedAt: r.startedAt, durationSeconds: r.durationSeconds, distanceM: r.distanceM, appVersion: APP_VERSION, dataVersion: DATA_VERSION, rulesVersion: r.report.rulesVersion, seed: r.seed, routeId: r.routeId };
  const exam: Omit<ExamRecord, 'updatedAt'> = { id: ids.exam, sessionId: ids.session, routeId: r.routeId, endReason: r.endReason, completedRoute: r.completedRoute, verdict: r.report.verdict, verdictConfirmedOnly: r.report.verdictConfirmedOnly, counts: r.report.counts, durationSeconds: r.durationSeconds, meetsMinimumDuration: r.report.meetsMinimumDuration, report: r.report, startedAt: r.startedAt };
  await repo.saveExamResult(session, exam, r.report.incidents);
  return { session: ids.session, exam: ids.exam };
}

export const END_REASON_TEXT: Readonly<Record<ExamRecord['endReason'], string>> = {
  'route-complete': 'Recorrido completado',
  eliminatory: 'Suspendido por una falta eliminatoria',
  aborted: 'Abandonado por el aspirante',
  'time-limit': 'Tiempo máximo agotado',
};
