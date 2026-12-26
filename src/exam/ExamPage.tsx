import { useEffect, useRef, useState } from 'react';
import { newId } from '../app/id.ts';
import { useRepository } from '../app/useRepository.ts';
import LabPage from '../lab/LabPage.tsx';
import type { DriveExtension } from '../lab/LabPage.tsx';
import { townViewAssets } from '../lab/session.ts';
import type { LabSession } from '../lab/session.ts';
import '../lab/lab.css';
import { downloadReportJson, openReportWindow } from '../report/open-report.ts';
import { loadPrefs, savePrefs } from '../storage/prefs.ts';
import type { Prefs } from '../storage/prefs.ts';
import { ExamController } from './controller.ts';
import { EXAM_MIN_SECONDS, EXAM_ROUTES, examRouteById } from './exam-route.ts';
import { END_REASON_TEXT, saveExam } from './save.ts';
import { createSpeech } from './speech.ts';
import type { SpeechOutput } from './speech.ts';

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Simulacro de examen (Fase 6): examinador virtual con voz y texto, recorrido por la malla con tráfico y peatones, informe al terminar. Formativo, NO oficial. */
export default function ExamPage() {
  const { repo, kind, error } = useRepository();
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const speechRef = useRef<SpeechOutput | null>(null);
  speechRef.current ??= createSpeech();
  const sessionRef = useRef<LabSession | null>(null);
  const ctlRef = useRef<ExamController | null>(null);
  const [routeId, setRouteId] = useState(prefs.lastRoute);
  const [, setTick] = useState(0);
  const lastTick = useRef(0);
  const [saved, setSaved] = useState<string>('idle');
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const savingRef = useRef(false);
  const repoRef = useRef(repo);
  repoRef.current = repo;
  const [confirmAbort, setConfirmAbort] = useState(false);

  useEffect(() => {
    speechRef.current?.configure({ enabled: prefs.speech, volume: prefs.volume, rate: prefs.speechRate });
  }, [prefs]);

  const update = (p: Partial<Prefs>): void => setPrefs(savePrefs(p).prefs);

  const start = (): void => {
    const session = sessionRef.current;
    if (session === null) return;
    const spec = examRouteById(routeId) ?? (EXAM_ROUTES[0] as (typeof EXAM_ROUTES)[number]);
    session.reset(true);
    const ctl = new ExamController(session, townViewAssets(true).network, spec, { speech: speechRef.current as SpeechOutput, seed: Date.now() % 100000, onMessage: () => setTick((t) => t + 1) });
    ctlRef.current = ctl;
    savingRef.current = false;
    setSaved('idle');
    setConfirmAbort(false);
    setAnswers(ctl.checks.map(() => null));
    update({ lastRoute: spec.id });
    ctl.begin();
    setTick((t) => t + 1);
  };

  const persist = async (): Promise<void> => {
    const r = ctlRef.current?.result();
    if (r === null || r === undefined) return;
    const rp = repoRef.current;
    if (rp === null) return void setSaved('No hay almacenamiento disponible: el resultado no se ha guardado.');
    setSaved('saving');
    try {
      await saveExam(rp, r, { session: newId('s'), exam: newId('e') });
      setSaved('saved');
    } catch (e) {
      setSaved(`No se pudo guardar: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const extension: DriveExtension = {
    title: 'Simulacro de examen práctico (formativo, no oficial)',
    settings: { grid: true, town: false, circuit: false, trafficVehicles: 40, trafficPedestrians: 20, environment: 'day', gradePercent: 0 },
    hideEvaluation: true,
    hideSettings: true,
    attach: (s) => void (sessionRef.current = s),
    onFrame: () => {
      const c = ctlRef.current;
      if (c === null) return;
      c.tick();
      const now = performance.now();
      if (now - lastTick.current > 250) {
        lastTick.current = now;
        setTick((t) => t + 1);
      }
      if (c.result() !== null && !savingRef.current) {
        savingRef.current = true;
        void persist();
      }
    },
    panel: renderPanel(),
  };

  function renderPanel() {
    const c = ctlRef.current;
    const phase = c?.phase ?? 'idle';
    const result = c?.result() ?? null;
    const speech = speechRef.current as SpeechOutput;
    const last = c?.messages.filter((m) => m.kind !== 'info' || phase === 'briefing').at(-1);
    const p = c?.examiner.progress();
    return (
      <section className="lab-card" aria-label="Examinador virtual">
        <h2>Examinador virtual</h2>
        <p className="lab-notice" role="note" style={{ border: '2px solid #b91c1c', background: '#fef2f2', color: '#7f1d1d', padding: '6px 10px', borderRadius: 6, fontWeight: 600 }}>
          Prueba formativa. No es un examen oficial ni sustituye a un examinador de tráfico. Las gravedades de las faltas proceden de una guía de terceros y no están verificadas contra el PDF de la DGT.
        </p>
        {error !== null && <p className="lab-badge warn">No se pudo abrir IndexedDB ({error}). Se usará la memoria del navegador: el historial se perderá al recargar.</p>}
        {(phase === 'idle' || phase === 'done') && result === null && (
          <>
            <label className="lab-row">
              <span>Recorrido:</span>
              <select value={routeId} onChange={(e) => setRouteId(e.currentTarget.value)}>
                {EXAM_ROUTES.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </label>
            <div className="lab-row">
              <label><input type="checkbox" checked={prefs.speech} onChange={(e) => update({ speech: e.currentTarget.checked })} /> Voz del examinador</label>
              <label>Volumen <input type="range" min={0} max={1} step={0.1} value={prefs.volume} onChange={(e) => update({ volume: e.currentTarget.valueAsNumber })} /></label>
              <label>Velocidad <input type="range" min={0.5} max={2} step={0.1} value={prefs.speechRate} onChange={(e) => update({ speechRate: e.currentTarget.valueAsNumber })} /></label>
            </div>
            <p className="lab-unit">{speech.available ? 'Voz en español disponible.' : 'No se ha encontrado una voz en español en este navegador: las indicaciones se mostrarán solo como texto.'} Los recorridos oficiales duran al menos {mmss(EXAM_MIN_SECONDS)} min.</p>
            <button type="button" onClick={start}>Empezar examen</button>
          </>
        )}
        {phase === 'briefing' && c !== null && (
          <>
            <p aria-live="polite"><b>{last?.text}</b></p>
            {c.checks.map((q, i) => (
              <fieldset key={q.id} style={{ margin: '8px 0' }}>
                <legend>{i + 1}. {q.question}</legend>
                {q.options.map((o, j) => (
                  <label key={o} style={{ display: 'block' }}>
                    <input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} /> {o}
                  </label>
                ))}
              </fieldset>
            ))}
            <div className="lab-row">
              <button type="button" onClick={() => { c.submitChecks(answers); setTick((t) => t + 1); }}>Confirmar respuestas y empezar a conducir</button>
              <button type="button" onClick={() => { c.abort(); setTick((t) => t + 1); }}>Cancelar</button>
            </div>
          </>
        )}
        {(phase === 'driving' || phase === 'finishing') && c !== null && p !== undefined && (
          <>
            <p aria-live="polite" style={{ fontSize: '1.3rem' }}><b>{last?.text}</b></p>
            <div className="lab-row">
              <span className="lab-badge">Tiempo {mmss(p.elapsedS)} / {mmss(c.examiner.opts.minSeconds)}</span>
              <span className="lab-badge">Cruces {p.junctionsPassed} / {p.junctionsTotal}</span>
              <button type="button" onClick={() => last !== undefined && speech.speak(last.text)}>Repetir indicación</button>
              {!confirmAbort ? (
                <button type="button" onClick={() => setConfirmAbort(true)}>Terminar prueba</button>
              ) : (
                <>
                  <button type="button" onClick={() => { c.abort(); setConfirmAbort(false); setTick((t) => t + 1); }}>Confirmar: abandonar y ver el informe</button>
                  <button type="button" onClick={() => setConfirmAbort(false)}>Seguir</button>
                </>
              )}
            </div>
            <ul className="lab-log" aria-label="Indicaciones recientes">
              {c.messages.filter((m) => m.kind !== 'info').slice(-6).reverse().map((m) => <li key={m.id}>{mmss(Math.max(0, m.t - (c.messages.find((x) => x.kind === 'instruction')?.t ?? 0)))} · {m.text}</li>)}
            </ul>
          </>
        )}
        {result !== null && (
          <>
            <h3>Resultado (estimación formativa)</h3>
            <div className="lab-row">
              <span className={`lab-badge ${result.report.verdict === 'APTO' ? 'ok' : 'bad'}`}>{result.report.verdict}</span>
              <span>{END_REASON_TEXT[result.endReason]}</span>
              <span><b>{result.report.counts.E}</b> eliminatorias · <b>{result.report.counts.D}</b> deficientes · <b>{result.report.counts.L}</b> leves</span>
              <span className="lab-badge">Duración {mmss(result.durationSeconds)}{result.report.meetsMinimumDuration ? '' : ' (menos de 25 min)'}</span>
            </div>
            <p className="lab-unit">{saved === 'saving' ? 'Guardando en este navegador…' : saved === 'saved' ? 'Guardado en el historial de este navegador.' : saved === 'idle' ? '' : saved}</p>
            <div className="lab-row">
              <button type="button" onClick={() => openReportWindow(result.report)}>Ver informe imprimible</button>
              <button type="button" onClick={() => downloadReportJson(result.report)}>Descargar informe (JSON)</button>
              <a href="#/history">Ir al historial →</a>
              <button type="button" onClick={() => { ctlRef.current = null; setTick((t) => t + 1); }}>Nuevo examen</button>
            </div>
          </>
        )}
        {kind === 'memory' && <p className="lab-unit">Almacenamiento: memoria (no persistente).</p>}
      </section>
    );
  }

  return <LabPage extension={extension} />;
}
