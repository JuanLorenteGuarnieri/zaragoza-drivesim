import { OFFICIAL_NOTICE } from '../sim-core/index.ts';
import type { ExamHud } from './session.ts';

const SEV_NAME = { E: 'Eliminatoria', D: 'Deficiente', L: 'Leve' } as const;
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Props {
  readonly exam: ExamHud;
  readonly indicator: 'left' | 'right' | null;
  readonly lookYawDeg: number;
  readonly equipment: { readonly lights: string; readonly fogLight: boolean; readonly hazard: boolean; readonly wipers: boolean; readonly demist: boolean };
  readonly installation: { readonly seatbelt: string; readonly mirrorsAdjusted: boolean; readonly doorOpen: boolean };
  readonly onReport: () => void;
  readonly onDownload: () => void;
  readonly onRestart: () => void;
}

/** Evaluación de conducción en tiempo real (Fase 5): recuento E/D/L, estimación según el baremo e incidencias recientes. */
export function ExamPanel({ exam, indicator, lookYawDeg, equipment, installation, onReport, onDownload, onRestart }: Props) {
  return (
    <section className="lab-card" aria-label="Evaluación de conducción" style={{ gridColumn: '1 / -1' }}>
      <h2>Evaluación de conducción · criterios dgt-2026-12</h2>
      <p className="lab-notice" role="note" style={{ border: '2px solid #b91c1c', background: '#fef2f2', color: '#7f1d1d', padding: '6px 10px', borderRadius: 6, fontWeight: 600 }}>
        {OFFICIAL_NOTICE}
      </p>
      <div className="lab-row">
        <span className={`lab-badge ${exam.verdict === 'APTO' ? 'ok' : 'bad'}`} aria-label={`Estimación: ${exam.verdict}`}>{exam.verdict} (estimación)</span>
        <span><b>{exam.counts.E}</b> eliminatorias · <b>{exam.counts.D}</b> deficientes · <b>{exam.counts.L}</b> leves</span>
        <span className={`lab-badge ${indicator === null ? '' : 'warn'}`}>Intermitente: {indicator === null ? 'apagado' : indicator === 'left' ? '← izquierdo' : 'derecho →'}</span>
        <span className="lab-badge">Mirada: {lookYawDeg > 0 ? '← izquierda' : lookYawDeg < 0 ? 'derecha →' : 'al frente'}</span>
      </div>
      <div className="lab-row">
        <span className="lab-badge">Luces: {({ off: 'apagadas', position: 'posición', low: 'cruce', high: 'carretera' } as Record<string, string>)[equipment.lights] ?? equipment.lights}{equipment.fogLight ? ' + antiniebla' : ''}{equipment.hazard ? ' + emergencia' : ''}</span>
        <span className="lab-badge">Limpiaparabrisas: {equipment.wipers ? 'sí' : 'no'} · Desempañado: {equipment.demist ? 'sí' : 'no'}</span>
        <span className={`lab-badge ${installation.seatbelt === 'ok' ? '' : 'warn'}`}>Cinturón: {installation.seatbelt === 'ok' ? 'abrochado' : 'sin abrochar'} · Espejos: {installation.mirrorsAdjusted ? 'regulados' : 'sin regular'} · Puerta: {installation.doorOpen ? 'abierta' : 'cerrada'}</span>
      </div>
      {exam.recent.length === 0 ? (
        <p className="lab-unit">Sin incidencias. Conduce por la vía respetando señales y semáforos; usa Z/X para el intermitente y J/L para mirar antes de maniobrar.</p>
      ) : (
        <table>
          <thead><tr><th>Tiempo</th><th>Falta</th><th>Descripción</th></tr></thead>
          <tbody>
            {exam.recent.map((i) => (
              <tr key={i.id}>
                <td>{mmss(i.t)}</td>
                <td>{i.severity} · {SEV_NAME[i.severity]}</td>
                <td>{i.title}{i.occurrences > 1 ? ` (×${i.occurrences})` : ''}{i.provisional ? ' · gravedad según la guía (no verificada)' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="lab-unit">{exam.total} incidencia(s) en total. Las gravedades proceden de una guía de terceros (DGT, 2019) y no se han verificado contra el PDF oficial (S-12).</p>
      <div className="lab-row">
        <button type="button" onClick={onReport}>Ver informe imprimible</button>
        <button type="button" onClick={onDownload}>Descargar informe (JSON)</button>
        <button type="button" onClick={onRestart}>Nueva evaluación</button>
      </div>
    </section>
  );
}
