import { useState } from 'react';
import '../lab/lab.css';
import { DEFAULT_CASES, runBench } from './runner.ts';
import type { BenchResult } from './runner.ts';

const SECONDS = 8;

/** Banco S-05: mide latencia main↔worker, antigüedad del estado y coste del paso en este navegador. */
export default function BenchPage() {
  const [results, setResults] = useState<BenchResult[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [report, setReport] = useState('');

  const runAll = async (): Promise<void> => {
    setResults([]);
    setReport('');
    const out: BenchResult[] = [];
    for (const c of DEFAULT_CASES) {
      setRunning(c.label);
      out.push(await runBench(c, SECONDS));
      setResults([...out]);
    }
    setRunning(null);
    const payload = {
      bench: 'zgz-s05-worker',
      version: 1,
      date: new Date().toISOString(),
      environment: { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, crossOriginIsolated: self.crossOriginIsolated },
      physicsHz: 120,
      results: out,
    };
    const text = JSON.stringify(payload, null, 2);
    setReport(text);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };

  return (
    <main className="lab">
      <div className="lab-top">
        <div>
          <h1>Banco S-05 · simulación en worker</h1>
          <span className="lab-unit">Modelo propio de chasis a 120 Hz. Mantén esta pestaña visible y en primer plano durante las pruebas ({SECONDS} s por caso).</span>
        </div>
        <a href="#/">← Portada</a>
      </div>
      <div className="lab-card" style={{ maxWidth: 1200, margin: '0 auto' }}>
        <div className="lab-row">
          <button type="button" className="primary" disabled={running !== null} onClick={() => void runAll()}>
            {running === null ? 'Ejecutar las 4 pruebas' : `Ejecutando: ${running}…`}
          </button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Caso</th>
                <th>Fotograma p50/p95/máx (ms)</th>
                <th>Latencia entrada→estado p50/p95/p99 (ms)</th>
                <th>Edad del estado p50/p95 (ms)</th>
                <th>Coste del paso medio/máx (µs)</th>
                <th>Fotogramas &gt; 25 ms</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.label}>
                  <td style={{ textAlign: 'left' }}>{r.label}</td>
                  <td>{r.frameP50Ms} / {r.frameP95Ms} / {r.frameMaxMs}</td>
                  <td>{r.mode === 'worker' ? `${r.inputLatencyP50Ms} / ${r.inputLatencyP95Ms} / ${r.inputLatencyP99Ms}` : '— (sin mensajes)'}</td>
                  <td>{r.mode === 'worker' ? `${r.stateAgeP50Ms} / ${r.stateAgeP95Ms}` : '—'}</td>
                  <td>{r.simStepMicrosAvg} / {r.simStepMicrosMax}</td>
                  <td>{r.longFrames}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="lab-unit">Criterio de S-05: latencia entrada→estado p95 ≤ 1 fotograma (≈16,7 ms a 60 Hz) y sin fotogramas largos atribuibles al worker.</p>
        {report !== '' && <textarea readOnly rows={12} value={report} onFocus={(e) => e.currentTarget.select()} aria-label="Resumen para pegar en el chat" />}
      </div>
    </main>
  );
}
