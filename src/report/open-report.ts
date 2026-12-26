import type { ExamReport } from '../sim-core/index.ts';
import { renderReportHtml } from './report-html.ts';

/** Abre el informe imprimible en una pestaña nueva (Blob local: no sale ningún dato del navegador). */
export function openReportWindow(rep: ExamReport): void {
  const url = URL.createObjectURL(new Blob([renderReportHtml(rep)], { type: 'text/html;charset=utf-8' }));
  const w = window.open(url, '_blank');
  if (w === null) {
    // ventanas emergentes bloqueadas: se descarga el HTML
    downloadUrl(url, `informe-${rep.rulesVersion}.html`);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Descarga el informe como JSON (copia de seguridad / análisis). */
export function downloadReportJson(rep: ExamReport): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' }));
  downloadUrl(url, `informe-${rep.rulesVersion}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function downloadUrl(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Descarga un texto (copia de seguridad en JSON). */
export function downloadText(name: string, text: string, mime = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  downloadUrl(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
