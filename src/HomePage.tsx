import { useEffect, useState } from 'react';
import { runProbes, type ProbeResult } from './app/probe';

const COLORS: Record<ProbeResult['status'], string> = { ok: '#1a7f37', warn: '#9a6700', fail: '#cf222e', info: '#57606a' };

/** Hito M0: despliegue vacío + sondeo de capacidades. Aquí NO hay simulador todavía. */
export default function HomePage() {
  const [results, setResults] = useState<ProbeResult[] | null>(null);
  useEffect(() => {
    void runProbes().then(setResults);
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 820, margin: '2rem auto', padding: '0 1rem' }}>
      <h1>Zaragoza DriveSim</h1>
      <p>Hito M0 · verificación de despliegue y capacidades del navegador. Simulador no implementado aún.</p>
      <p>
        <a href="#/city">Mapa 3D de Zaragoza →</a> exploración libre con datos de OpenStreetMap
      </p>
      <p>
        <a href="#/exam">Simulacro de examen →</a> examinador virtual, recorrido de ≥ 25 min e informe (formativo, no oficial)
        <br />
        <a href="#/practice">Prácticas guiadas →</a> lecciones con criterios medibles
        <br />
        <a href="#/history">Historial y copias de seguridad →</a> resultados, estadísticas y progreso (todo queda en este navegador)
        <br />
        <a href="#/lab">Banco de pruebas de conducción (S-06) →</a> para probar el embrague, el calado y el arranque en pendiente con el teclado.
      </p>
      <p>
        <a href="#/bench">Banco S-05 (simulación en worker) →</a> para medir latencia y coste de la física en este navegador.
      </p>
      {!results && <p>Ejecutando sondeos…</p>}
      {results && (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <tbody>
            {results.map((r) => (
              <tr key={r.id} style={{ borderBottom: '1px solid #d0d7de' }}>
                <td style={{ padding: '6px 8px', fontWeight: 600 }}>{r.label}</td>
                <td style={{ padding: '6px 8px', color: COLORS[r.status], whiteSpace: 'nowrap' }}>{r.status.toUpperCase()}</td>
                <td style={{ padding: '6px 8px', fontSize: 13 }}>{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
