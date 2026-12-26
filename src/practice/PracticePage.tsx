import { useEffect, useRef, useState } from 'react';
import { newId } from '../app/id.ts';
import { useRepository } from '../app/useRepository.ts';
import LabPage from '../lab/LabPage.tsx';
import type { DriveExtension } from '../lab/LabPage.tsx';
import type { LabSession } from '../lab/session.ts';
import '../lab/lab.css';
import type { LessonProgress } from '../storage/schema.ts';
import { LESSONS, lessonById } from './lessons.ts';
import type { Lesson } from './lessons.ts';
import { LessonRunner } from './runner.ts';
import type { LessonStatus } from './runner.ts';
import { saveLessonAttempt } from './save.ts';

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Prácticas guiadas (Fase 6): lecciones con criterios medibles; el progreso se guarda en este navegador. */
export default function PracticePage() {
  const { repo, error } = useRepository();
  const sessionRef = useRef<LabSession | null>(null);
  const runnerRef = useRef<LessonRunner | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [status, setStatus] = useState<LessonStatus | null>(null);
  const [progress, setProgress] = useState<Record<string, LessonProgress>>({});
  const [msg, setMsg] = useState('');
  const savedRef = useRef(false);
  const startRef = useRef({ at: '', odo: 0 });
  const lastTick = useRef(0);
  const repoRef = useRef(repo);
  repoRef.current = repo;
  const lessonRef = useRef<Lesson | null>(null);
  lessonRef.current = lessonId === null ? null : lessonById(lessonId) ?? null;

  const reload = async (): Promise<void> => {
    if (repoRef.current === null) return;
    const all = await repoRef.current.listLessonProgress();
    setProgress(Object.fromEntries(all.map((p) => [p.lessonId, p])));
  };
  useEffect(() => { void reload(); }, [repo]);

  const finish = async (st: LessonStatus): Promise<void> => {
    const lesson = lessonRef.current;
    const session = sessionRef.current;
    if (lesson === null || session === null || savedRef.current) return;
    savedRef.current = true;
    if (repoRef.current === null) return void setMsg('No hay almacenamiento: el intento no se ha guardado.');
    try {
      await saveLessonAttempt(repoRef.current, lesson, st, { id: newId('s'), startedAt: startRef.current.at, distanceM: session.distanceM() - startRef.current.odo, rulesVersion: 'dgt-2026-12' });
      setMsg(st.passed ? '¡Lección superada! Guardada en tu progreso.' : st.timedOut ? 'Se agotó el tiempo. Intento guardado; puedes reintentar.' : 'Intento guardado.');
      await reload();
    } catch (e) {
      setMsg(`No se pudo guardar: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const begin = (l: Lesson): void => {
    const session = sessionRef.current;
    if (session === null) return;
    setLessonId(l.id);
    lessonRef.current = l;
    session.reset(true);
    session.restartEvaluation('practice');
    runnerRef.current = new LessonRunner(l);
    startRef.current = { at: new Date().toISOString(), odo: session.distanceM() };
    savedRef.current = false;
    setMsg('');
    setStatus(runnerRef.current.status());
  };

  const lesson = lessonRef.current;
  const extension: DriveExtension = {
    title: 'Prácticas guiadas',
    settings: lesson === null ? {} : lesson.scenario === 'town' ? { town: true, grid: false, circuit: false, gradePercent: 0, environment: 'day' } : { town: false, grid: false, circuit: false, gradePercent: lesson.gradePercent ?? 0, environment: 'day' },
    hideSettings: true,
    attach: (s) => void (sessionRef.current = s),
    onFrame: (s) => {
      const r = runnerRef.current;
      if (r === null || savedRef.current) return;
      const st = r.update(s.lessonFrame());
      const now = performance.now();
      if (now - lastTick.current > 250 || r.finished) {
        lastTick.current = now;
        setStatus(st);
      }
      if (r.finished) void finish(st);
    },
    panel: (
      <section className="lab-card" aria-label="Lecciones">
        <h2>Lecciones</h2>
        {error !== null && <p className="lab-badge warn">No se pudo abrir IndexedDB ({error}): el progreso se perderá al recargar.</p>}
        <div className="lab-row" style={{ flexWrap: 'wrap', alignItems: 'stretch' }}>
          {LESSONS.map((l) => {
            const p = progress[l.id];
            return (
              <button key={l.id} type="button" onClick={() => begin(l)} aria-pressed={lessonId === l.id} style={{ textAlign: 'left', maxWidth: 220 }}>
                <b>{l.title}</b>
                <br />
                <small>{p?.state === 'passed' ? `✔ superada · mejor ${p.bestScore}` : p !== undefined ? `en curso · ${p.attempts} intento(s) · mejor ${p.bestScore}` : 'disponible'}</small>
              </button>
            );
          })}
        </div>
        {lesson !== null && status !== null && (
          <>
            <h3>{lesson.title}</h3>
            <p>{lesson.objective}</p>
            <ol>{lesson.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <ul aria-label="Criterios de superación" style={{ listStyle: 'none', paddingLeft: 0 }}>
              {status.criteria.map((c) => <li key={c.id}>{c.met ? '✔' : '○'} {c.label}: <b>{c.current}</b> / {c.target}</li>)}
            </ul>
            <div className="lab-row">
              <span className="lab-badge">Tiempo {mmss(status.seconds)} / {mmss(lesson.maxSeconds)}</span>
              <span className={`lab-badge ${status.passed ? 'ok' : ''}`}>{status.passed ? 'SUPERADA' : status.timedOut ? 'TIEMPO AGOTADO' : 'en curso'}</span>
              <span className="lab-badge">Puntuación {status.score}</span>
              {!status.passed && !status.timedOut && <button type="button" onClick={() => void finish(runnerRef.current?.status() ?? status)}>Terminar ahora</button>}
              <button type="button" onClick={() => begin(lesson)}>Reintentar</button>
            </div>
            <ul className="lab-unit">{lesson.tips.map((t) => <li key={t}>{t}</li>)}</ul>
            {msg !== '' && <p role="status">{msg}</p>}
          </>
        )}
        {lesson === null && <p className="lab-unit">Elige una lección para empezar. Cada una mide criterios concretos (arranques sin calar, paradas completas, cruces en verde…).</p>}
      </section>
    ),
  };

  return <LabPage extension={extension} />;
}
