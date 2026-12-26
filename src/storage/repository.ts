import { mergeData } from './backup.ts';
import type { MergePolicy, MergeSummary } from './backup.ts';
import { COLLECTIONS, emptyData } from './schema.ts';
import type { BackupData, Collection, ExamRecord, IncidentRecord, LessonProgress, SessionRecord } from './schema.ts';
import type { Store } from './store.ts';
import type { Incident } from '../sim-core/index.ts';

/** Operaciones de la aplicación sobre un `Store` (historial, exámenes, lecciones, copia de seguridad). */
export class Repository {
  constructor(readonly store: Store, private readonly now: () => Date = () => new Date()) {}

  private iso(): string {
    return this.now().toISOString();
  }

  async saveSession(s: Omit<SessionRecord, 'updatedAt'>): Promise<SessionRecord> {
    const rec: SessionRecord = { ...s, updatedAt: this.iso() };
    await this.store.put('sessions', rec);
    return rec;
  }

  /** Guarda sesión, incidencias y examen juntos (si algo falla a medias, `importData` y el id estable permiten reintentar). */
  async saveExamResult(session: Omit<SessionRecord, 'updatedAt'>, exam: Omit<ExamRecord, 'updatedAt'>, incidents: readonly Incident[]): Promise<void> {
    const at = this.iso();
    await this.store.put('sessions', { ...session, updatedAt: at });
    await this.store.putMany('incidents', incidents.map((i): IncidentRecord => ({ ...i, key: `${session.id}/${i.id}`, sessionId: session.id, updatedAt: at })));
    await this.store.put('exams', { ...exam, updatedAt: at });
  }

  async listSessions(): Promise<SessionRecord[]> {
    return (await this.store.getAll('sessions')).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  async listExams(): Promise<ExamRecord[]> {
    return (await this.store.getAll('exams')).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  async getExam(id: string): Promise<ExamRecord | undefined> {
    return this.store.get('exams', id);
  }
  async incidentsOf(sessionId: string): Promise<IncidentRecord[]> {
    return (await this.store.incidentsOf(sessionId)).sort((a, b) => a.simTime - b.simTime);
  }

  async listLessonProgress(): Promise<LessonProgress[]> {
    return this.store.getAll('lessonProgress');
  }
  /** Anota un intento: sube `attempts`, conserva la mejor puntuación y el estado `passed` una vez logrado. */
  async recordLessonAttempt(lessonId: string, o: { passed: boolean; score: number }): Promise<LessonProgress> {
    const prev = await this.store.get('lessonProgress', lessonId);
    const at = this.iso();
    const passed = prev?.state === 'passed' || o.passed;
    const rec: LessonProgress = {
      lessonId,
      state: passed ? 'passed' : 'in-progress',
      bestScore: Math.max(prev?.bestScore ?? 0, Math.round(o.score)),
      attempts: (prev?.attempts ?? 0) + 1,
      ...(passed ? { passedAt: prev?.passedAt ?? (o.passed ? at : prev?.passedAt ?? at) } : {}),
      lastAttemptAt: at,
      updatedAt: at,
    };
    await this.store.put('lessonProgress', rec);
    return rec;
  }

  async deleteSession(id: string): Promise<void> {
    for (const i of await this.store.incidentsOf(id)) await this.store.delete('incidents', i.key);
    for (const e of (await this.store.getAll('exams')).filter((x) => x.sessionId === id)) await this.store.delete('exams', e.id);
    await this.store.delete('sessions', id);
  }

  async exportData(): Promise<BackupData> {
    const d = emptyData();
    for (const c of COLLECTIONS) (d[c] as unknown[]) = (await this.store.getAll(c as Collection)) as unknown[];
    return d;
  }

  /** Importa datos ya validados fusionando por clave. Devuelve el resumen por colección. */
  async importData(incoming: BackupData, policy: MergePolicy = 'newest'): Promise<Record<Collection, MergeSummary>> {
    const { data, summary } = mergeData(await this.exportData(), incoming, policy);
    for (const c of COLLECTIONS) await this.store.putMany(c, data[c] as never);
    return summary;
  }

  async wipe(): Promise<void> {
    await this.store.clear();
  }
}
