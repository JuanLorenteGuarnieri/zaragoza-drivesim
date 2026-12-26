import { useCallback, useEffect, useState } from 'react';
import { APP_VERSION } from '../app/version.ts';
import { useRepository } from '../app/useRepository.ts';
import '../lab/lab.css';
import { LESSONS } from '../practice/lessons.ts';
import { downloadText, openReportWindow } from '../report/open-report.ts';
import { createBackup, parseBackup } from '../storage/backup.ts';
import type { MergePolicy } from '../storage/backup.ts';
import { formatBytes, getStorageStatus, requestPersistence } from '../storage/quota.ts';
import type { StorageStatus } from '../storage/quota.ts';
import type { ExamRecord, LessonProgress, SessionRecord } from '../storage/schema.ts';
import { computeStats, formatDuration } from './stats.ts';
import type { Stats } from './stats.ts';
import { END_REASON_TEXT } from '../exam/save.ts';

const dateText = (iso: string): string => (iso === '' ? '' : new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }));

function Sparkline({ points }: { points: readonly number[] }) {
  if (points.length < 2) return <p className="lab-unit">Se necesitan al menos dos exámenes para ver la evolución.</p>;
  const w = 300, h = 60;
  const xs = (i: number): number => (i * (w - 8)) / (points.length - 1) + 4;
  const ys = (v: number): number => h - 4 - (v * (h - 8)) / 100;
  return (
    <svg role="img" aria-label={`Evolución de la puntuación orientativa: ${points.join(', ')}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 6 }}>
      <polyline fill="none" stroke="currentColor" strokeWidth={2} points={points.map((v, i) => `${xs(i)},${ys(v)}`).join(' ')} />
      {points.map((v, i) => <circle key={i} cx={xs(i)} cy={ys(v)} r={3} fill="currentColor" />)}
    </svg>
  );
}

/** Historial (RO-03): resultados, estadísticas, progreso, copias de seguridad (RS-02) y estado del almacenamiento (S-10). Todo es local a este navegador. */
export default function HistoryPage() {
  const { repo, kind, error } = useRepository();
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [lessons, setLessons] = useState<LessonProgress[]>([]);
  const [msg, setMsg] = useState<string[]>([]);
  const [policy, setPolicy] = useState<MergePolicy>('newest');
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    if (repo === null) return;
    setExams(await repo.listExams());
    setSessions(await repo.listSessions());
    setLessons(await repo.listLessonProgress());
    setStorage(await getStorageStatus());
  }, [repo]);
  useEffect(() => { void reload(); }, [reload]);

  const stats: Stats = computeStats(sessions, exams, lessons);
  const run = async (f: () => Promise<void>): Promise<void> => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setMsg([`Error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(false);
    }
  };

  const exportBackup = (): Promise<void> => run(async () => {
    if (repo === null) return;
    const file = await createBackup(await repo.exportData(), { appVersion: APP_VERSION });
    downloadText(`zgz-drivesim-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file, null, 1));
    setMsg([`Copia exportada: ${file.data.sessions.length} sesiones, ${file.data.exams.length} exámenes. Guárdala en un sitio seguro: los datos no se sincronizan entre dispositivos.`]);
  });

  const importBackup = (f: File | undefined): Promise<void> => run(async () => {
    if (repo === null || f === undefined) return;
    const parsed = await parseBackup(await f.text());
    if (!parsed.ok) return void setMsg([parsed.message, ...(parsed.details ?? [])]);
    const sum = await repo.importData(parsed.data, policy);
    setMsg([`Copia importada${parsed.migrated ? ` (migrada desde el esquema v${parsed.fromVersion})` : ''}: sesiones +${sum.sessions.added}/${sum.sessions.updated} actualizadas, exámenes +${sum.exams.added}/${sum.exams.updated}, lecciones +${sum.lessonProgress.added}/${sum.lessonProgress.updated}.`]);
    await reload();
  });

  return (
    <main className="lab">
      <div className="lab-top">
        <h1>Historial y progreso</h1>
        <a href="#/">← Portada</a> · <a href="#/exam">Simulacro de examen</a> · <a href="#/practice">Prácticas</a>
      </div>
      <p className="lab-unit">Los datos se guardan solo en este navegador (IndexedDB). No hay cuenta ni sincronización: haz copias de seguridad.</p>
      {error !== null && <p className="lab-badge warn">No se pudo abrir IndexedDB ({error}). Se usa la memoria del navegador: lo que veas aquí se perderá al recargar.</p>}
      <div className="lab-grid">
        <section className="lab-card" aria-label="Estadísticas" style={{ gridColumn: '1 / -1' }}>
          <h2>Estadísticas</h2>
          <div className="lab-row" style={{ flexWrap: 'wrap' }}>
            <span className="lab-badge">Sesiones {stats.sessions}</span>
            <span className="lab-badge">Exámenes {stats.exams} ({stats.examsPassed} APTO / {stats.examsFailed} NO APTO)</span>
            <span className="lab-badge">Tasa de aprobados {stats.passRate === null ? '—' : `${Math.round(stats.passRate * 100)} %`}</span>
            <span className="lab-badge">Racha {stats.streak}</span>
            <span className="lab-badge">Conducido {formatDuration(stats.drivingSeconds)} · {(stats.distanceM / 1000).toFixed(1)} km</span>
            <span className="lab-badge">Lecciones {stats.lessons.passed}/{stats.lessons.total}{stats.lessons.averageBest === null ? '' : ` · media ${stats.lessons.averageBest}`}</span>
          </div>
          {stats.avgFaults !== null && <p>Faltas por examen (media): <b>{stats.avgFaults.E}</b> eliminatorias · <b>{stats.avgFaults.D}</b> deficientes · <b>{stats.avgFaults.L}</b> leves.</p>}
          <Sparkline points={stats.progress.map((p) => p.score)} />
          <h3>Faltas más frecuentes</h3>
          {stats.topFaults.length === 0 ? <p className="lab-unit">Todavía no hay datos.</p> : (
            <ol>{stats.topFaults.map((f) => <li key={f.ruleId}>{f.examKey} · {f.title} <small>({f.severity}, {f.count} vez/veces)</small></li>)}</ol>
          )}
          <p className="lab-unit">Puntuación orientativa (no oficial): 100 − 40 por eliminatoria − 15 por deficiente − 5 por leve.</p>
        </section>

        <section className="lab-card" aria-label="Exámenes" style={{ gridColumn: '1 / -1' }}>
          <h2>Exámenes ({exams.length})</h2>
          {exams.length === 0 ? <p className="lab-unit">Aún no has hecho ningún simulacro. <a href="#/exam">Empezar uno →</a></p> : (
            <table>
              <thead><tr><th>Fecha</th><th>Ruta</th><th>Resultado (estimación)</th><th>E / D / L</th><th>Duración</th><th>Final</th><th /></tr></thead>
              <tbody>
                {exams.map((e) => (
                  <tr key={e.id}>
                    <td>{dateText(e.startedAt)}</td><td>{e.routeId}</td>
                    <td><b>{e.verdict}</b>{e.verdict !== e.verdictConfirmedOnly ? <small> (solo confirmadas: {e.verdictConfirmedOnly})</small> : null}</td>
                    <td>{e.counts.E} / {e.counts.D} / {e.counts.L}</td>
                    <td>{formatDuration(e.durationSeconds)}{e.meetsMinimumDuration ? '' : ' (< 25 min)'}</td>
                    <td>{END_REASON_TEXT[e.endReason]}</td>
                    <td>
                      <button type="button" onClick={() => openReportWindow(e.report)}>Informe</button>{' '}
                      <button type="button" disabled={busy} onClick={() => void run(async () => { await repo?.deleteSession(e.sessionId); await reload(); })}>Borrar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="lab-card" aria-label="Lecciones">
          <h2>Lecciones</h2>
          <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
            {LESSONS.map((l) => {
              const p = lessons.find((x) => x.lessonId === l.id);
              return <li key={l.id}>{p?.state === 'passed' ? '✔' : '○'} {l.title} <small>{p === undefined ? 'sin intentos' : `${p.attempts} intento(s), mejor ${p.bestScore}`}</small></li>;
            })}
          </ul>
        </section>

        <section className="lab-card" aria-label="Copias de seguridad">
          <h2>Copias de seguridad</h2>
          <div className="lab-row">
            <button type="button" disabled={busy || repo === null} onClick={() => void exportBackup()}>Exportar copia (JSON)</button>
          </div>
          <div className="lab-row">
            <label>Importar <input type="file" accept="application/json,.json" disabled={busy || repo === null} onChange={(e) => { void importBackup(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
            <label>Si hay conflictos:{' '}
              <select value={policy} onChange={(e) => setPolicy(e.currentTarget.value as MergePolicy)}>
                <option value="newest">conservar lo más reciente</option>
                <option value="keep-existing">conservar lo que ya hay</option>
                <option value="overwrite">sobrescribir con la copia</option>
              </select>
            </label>
          </div>
          {msg.length > 0 && <ul role="status">{msg.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          <p className="lab-unit">La copia lleva un checksum SHA-256: si el archivo se modifica o se daña, se rechaza. Una copia de una versión más nueva de la app no se abre.</p>
        </section>

        <section className="lab-card" aria-label="Almacenamiento">
          <h2>Almacenamiento</h2>
          <p>Motor: <b>{kind === 'indexeddb' ? 'IndexedDB' : kind === 'memory' ? 'memoria (no persistente)' : '…'}</b></p>
          {storage !== null && <p>Persistente: <b>{storage.persisted === null ? 'no informado' : storage.persisted ? 'sí' : 'no'}</b> · Uso: {formatBytes(storage.usageBytes)} de {formatBytes(storage.quotaBytes)}</p>}
          <div className="lab-row">
            <button type="button" onClick={() => void run(async () => { const r = await requestPersistence(); setMsg([r.granted === null ? 'Este navegador no permite pedir almacenamiento persistente.' : r.granted ? 'Almacenamiento persistente concedido.' : 'El navegador no ha concedido almacenamiento persistente: puede borrar los datos si le falta espacio.']); await reload(); })}>Pedir almacenamiento persistente</button>
          </div>
          <h3>Borrar todos los datos</h3>
          {!confirmWipe ? <button type="button" onClick={() => setConfirmWipe(true)}>Borrar todo…</button> : (
            <div className="lab-row">
              <button type="button" disabled={busy} onClick={() => void run(async () => { await repo?.wipe(); setConfirmWipe(false); setMsg(['Datos borrados.']); await reload(); })}>Confirmar: borrar todo</button>
              <button type="button" onClick={() => setConfirmWipe(false)}>Cancelar</button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
