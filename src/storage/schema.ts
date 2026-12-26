import type { ExamReport, Incident } from '../sim-core/index.ts';

/** Esquema de los datos del usuario (ADR-0007/0017). v1 es el primer esquema: aún no hay migraciones reales (ver `migrations.ts`). */
export const SCHEMA_VERSION = 1;
export const DB_NAME = 'zgz-drivesim';
export const BACKUP_FORMAT = 'zgz-drivesim-backup';

export type StoredMode = 'free' | 'practice' | 'exam';
export type StoredScenario = 'flat' | 'town' | 'grid';
/** Por qué terminó un examen: recorrido completado, falta eliminatoria, abandono o tiempo máximo. */
export type ExamEndReason = 'route-complete' | 'eliminatory' | 'aborted' | 'time-limit';

export interface SessionRecord {
  readonly id: string;
  readonly mode: StoredMode;
  readonly scenario: StoredScenario;
  /** Inicio (reloj de pared, ISO 8601), duración y distancia SIMULADAS. */
  readonly startedAt: string;
  readonly durationSeconds: number;
  readonly distanceM: number;
  readonly appVersion: string;
  readonly dataVersion: string;
  readonly rulesVersion: string;
  readonly seed: number | null;
  readonly lessonId?: string;
  readonly routeId?: string;
  readonly updatedAt: string;
}

export interface IncidentRecord extends Incident {
  /** Clave de almacén: `${sessionId}/${incident.id}`. */
  readonly key: string;
  readonly sessionId: string;
  readonly updatedAt: string;
}

export interface ExamRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly routeId: string;
  readonly endReason: ExamEndReason;
  readonly completedRoute: boolean;
  readonly verdict: 'APTO' | 'NO APTO';
  readonly verdictConfirmedOnly: 'APTO' | 'NO APTO';
  readonly counts: { readonly E: number; readonly D: number; readonly L: number };
  readonly durationSeconds: number;
  readonly meetsMinimumDuration: boolean;
  /** Informe completo serializado (se puede volver a abrir y a imprimir). */
  readonly report: ExamReport;
  readonly startedAt: string;
  readonly updatedAt: string;
}

export interface LessonProgress {
  readonly lessonId: string;
  readonly state: 'available' | 'in-progress' | 'passed';
  readonly bestScore: number;
  readonly attempts: number;
  readonly passedAt?: string;
  readonly lastAttemptAt: string;
  readonly updatedAt: string;
}

export interface ProfileRecord {
  readonly id: 'local';
  readonly displayName?: string;
  readonly updatedAt: string;
}

export const COLLECTIONS = ['sessions', 'incidents', 'exams', 'lessonProgress', 'profile'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export interface RecordMap {
  sessions: SessionRecord;
  incidents: IncidentRecord;
  exams: ExamRecord;
  lessonProgress: LessonProgress;
  profile: ProfileRecord;
}
export type RecordOf<C extends Collection> = RecordMap[C];

/** Campo que hace de clave de cada colección. */
export const KEY_FIELD: Readonly<Record<Collection, string>> = { sessions: 'id', incidents: 'key', exams: 'id', lessonProgress: 'lessonId', profile: 'id' };

export interface BackupData {
  sessions: SessionRecord[];
  incidents: IncidentRecord[];
  exams: ExamRecord[];
  lessonProgress: LessonProgress[];
  profile: ProfileRecord[];
}

export const emptyData = (): BackupData => ({ sessions: [], incidents: [], exams: [], lessonProgress: [], profile: [] });

export function keyOf<C extends Collection>(c: C, rec: RecordOf<C>): string {
  return String((rec as unknown as Record<string, unknown>)[KEY_FIELD[c]]);
}
