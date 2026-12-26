import type { ExamReport, Incident, Severity } from '../sim-core/index.ts';

/**
 * Informe imprimible (HTML autocontenido, sin recursos externos). Funciones puras: se prueban en Node.
 * TODO el texto variable pasa por `esc` (los textos vienen de reglas y evidencias; no se confía en ellos).
 */
export const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const SEV: Readonly<Record<Severity, string>> = { E: 'Eliminatoria', D: 'Deficiente', L: 'Leve' };
const COLOR: Readonly<Record<Severity, string>> = { E: '#b91c1c', D: '#c2410c', L: '#a16207' };
const MODE: Readonly<Record<ExamReport['mode'], string>> = { free: 'Conducción libre', practice: 'Prácticas', exam: 'Simulacro de examen' };

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Mapa de incidencias: la trayectoria y un punto por incidencia (norte arriba; el eje y de la simulación crece hacia el norte). */
export function incidentMapSvg(rep: ExamReport, size = 360): string {
  const pts = [...rep.track.map(([x, y]) => [x, y] as const), ...rep.incidents.map((i) => [i.position.x, i.position.y] as const)];
  if (pts.length === 0) return '';
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 20);
  const pad = 14;
  const k = (size - 2 * pad) / span;
  const px = (x: number): number => Math.round((pad + (x - minX) * k) * 10) / 10;
  const py = (y: number): number => Math.round((size - pad - (y - minY) * k) * 10) / 10;
  const line = rep.track.length > 1 ? `<polyline fill="none" stroke="#64748b" stroke-width="2" points="${rep.track.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')}"/>` : '';
  const dots = rep.incidents.map((i, n) => `<g><circle cx="${px(i.position.x)}" cy="${py(i.position.y)}" r="6" fill="${COLOR[i.severity]}" stroke="#fff" stroke-width="1.5"/><text x="${px(i.position.x)}" y="${py(i.position.y) + 3.5}" font-size="8" text-anchor="middle" fill="#fff" font-weight="700">${n + 1}</text></g>`).join('');
  return `<svg role="img" aria-label="Mapa de incidencias" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px">${line}${dots}</svg>`;
}

function incidentRow(i: Incident, n: number): string {
  const ev = i.evidence.map((e) => `${esc(e.kind)}: ${esc(e.value)}${e.threshold !== undefined ? ` (${esc(e.threshold)})` : ''}`).join(' · ');
  return `<tr>
<td>${n}</td><td>${mmss(i.simTime)}${i.occurrences > 1 ? ` <small>(×${i.occurrences})</small>` : ''}</td>
<td><b style="color:${COLOR[i.severity]}">${esc(i.severity)}</b> <small>${esc(SEV[i.severity])}</small></td>
<td>${esc(i.examKey)}</td>
<td>${esc(i.title)}${i.status !== 'confirmed' ? ' <span class="prov" title="Gravedad según la guía de terceros (documento DGT de 2019), no verificada contra el PDF oficial">guía 2019</span>' : ''}${i.observability === 'heuristic' ? ' <span class="prov">heurística</span>' : ''}${i.observability === 'instrumented' ? ' <span class="prov">instrumentada</span>' : ''}<br><small>${ev}</small></td>
<td><small>${esc(i.vehicleState.speedKmh)} km/h · límite ${esc(i.roadContext.limitKmh)}${i.roadContext.laneId !== null ? ` · ${esc(i.roadContext.laneId)}` : i.roadContext.connectionId !== null ? ` · ${esc(i.roadContext.connectionId)}` : ''}</small></td>
</tr>`;
}

/** Documento HTML completo del informe (con el aviso de que no es una certificación oficial). */
export function renderReportHtml(rep: ExamReport): string {
  const ok = rep.verdict === 'APTO';
  const verdictDiffers = rep.verdict !== rep.verdictConfirmedOnly;
  const rows = rep.incidents.map((i, n) => incidentRow(i, n + 1)).join('');
  const keys = rep.byKey.map((k) => `<tr><td>${esc(k.examKey)}</td><td>${k.E}</td><td>${k.D}</td><td>${k.L}</td><td>${k.total}</td></tr>`).join('');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Informe de conducción · Zaragoza DriveSim</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font:14px/1.45 system-ui,sans-serif;color:#0f172a;margin:24px auto;max-width:880px;padding:0 16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px;border-bottom:1px solid #cbd5e1;padding-bottom:4px}
.notice{border:2px solid #b91c1c;background:#fef2f2;padding:10px 12px;border-radius:6px;font-weight:600}
.verdict{display:inline-block;font-size:22px;font-weight:800;padding:6px 16px;border-radius:6px;color:#fff;background:${ok ? '#15803d' : '#b91c1c'}}
.counts span{display:inline-block;margin-right:16px;font-size:16px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f5f9}
.prov{font-size:11px;border:1px solid #94a3b8;border-radius:3px;padding:0 4px;color:#475569;white-space:nowrap}
small{color:#475569}ul{margin:4px 0 0 18px;padding:0}
@media print{body{margin:0}.noprint{display:none}}
</style></head><body>
<p class="notice" role="note">${esc(rep.notice)}</p>
<h1>Informe de conducción</h1>
<p><small>${esc(MODE[rep.mode])} · criterios ${esc(rep.rulesVersion)} (${esc(rep.rulesSource.documentVersion)}) · transcripción ${rep.rulesSource.transcription === 'partial' ? 'PARCIAL' : 'completa'} · duración ${mmss(rep.durationSeconds)} ${rep.meetsMinimumDuration ? '' : `(menos del mínimo de ${mmss(rep.minimumDurationSeconds)} de la prueba oficial)`}</small></p>
<p><span class="verdict">${esc(rep.verdict)}</span> <small>estimación${rep.baremoTrigger !== null ? `: ${esc(rep.baremoTrigger)}` : ''}</small></p>
${verdictDiffers ? `<p><small>Contando solo las incidencias cuya gravedad coincide con el documento oficial del proyecto el resultado sería <b>${esc(rep.verdictConfirmedOnly)}</b>: ${rep.provisionalIncidents} incidencia(s) usan la gravedad de una guía de terceros (documento DGT de 2019) aún no verificada contra el PDF oficial.</small></p>` : ''}
<p><small>Cobertura del catálogo de ${rep.coverage.total} faltas: ${rep.coverage.detected} detectadas por el simulador, ${rep.coverage.eventDriven} dependen del examinador virtual, ${rep.coverage.notApplicable} no aplican al permiso B y ${rep.coverage.unsupported} aún no se pueden detectar.</small></p>
<p class="counts"><span><b style="color:${COLOR.E}">${rep.counts.E}</b> eliminatorias</span><span><b style="color:${COLOR.D}">${rep.counts.D}</b> deficientes</span><span><b style="color:${COLOR.L}">${rep.counts.L}</b> leves</span></p>
<small>Baremo (documento oficial): NO APTO con 1 eliminatoria, 2 deficientes, 1 deficiente + 5 leves o 10 leves.</small>
<h2>Incidencias (${rep.incidents.length})</h2>
${rep.incidents.length === 0 ? '<p>No se ha registrado ninguna incidencia.</p>' : `<table><thead><tr><th>#</th><th>Tiempo</th><th>Falta</th><th>Clave</th><th>Descripción y evidencias</th><th>Contexto</th></tr></thead><tbody>${rows}</tbody></table>`}
<h2>Mapa</h2>
${incidentMapSvg(rep)}
${rep.byKey.length > 0 ? `<h2>Resumen por clave DGT</h2><table><thead><tr><th>Clave</th><th>E</th><th>D</th><th>L</th><th>Total</th></tr></thead><tbody>${keys}</tbody></table>` : ''}
<h2>Recomendaciones</h2>
<ul>${rep.recommendations.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
<h2>Qué no se ha evaluado</h2>
<ul>${rep.notEvaluated.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
<p class="noprint"><button onclick="window.print()">Imprimir</button></p>
</body></html>
`;
}
