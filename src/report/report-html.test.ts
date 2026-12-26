import { describe, expect, it } from 'vitest';
import { DGT_2026_12, Evaluator, OFFICIAL_NOTICE } from '../sim-core/index.ts';
import type { EvaluationFrame, RuleEvent } from '../sim-core/index.ts';
import { esc, incidentMapSvg, renderReportHtml } from './report-html.ts';

const frame = (t: number, extra: Partial<EvaluationFrame> = {}): EvaluationFrame => ({ t, vehicle: { x: t, y: 0, psi: 0, speedKmh: 40, rpm: 2000, gear: 3, clutch: 0, brake: 0, parkingBrake: false, running: true }, ...extra });
const red: RuleEvent = { type: 'RED_LIGHT', vehicleId: 'player', t: 5, x: 5, y: 0, laneId: 'L1', evidence: { group: 'A', color: 'red', speedKmh: 40 }, connectionId: 'C1' };

function report(mode: 'exam' | 'free' = 'exam') {
  const e = new Evaluator(DGT_2026_12, { mode });
  for (let k = 0; k <= 20; k++) e.observe(frame(k, k === 5 ? { ruleEvents: [red] } : {}));
  return e.finish(20);
}

describe('informe imprimible', () => {
  it('muestra el aviso no oficial, el veredicto, los recuentos y la incidencia', () => {
    const html = renderReportHtml(report());
    expect(html).toContain(esc(OFFICIAL_NOTICE));
    expect(html).toContain('<span class="verdict">NO APTO</span>');
    expect(html).toContain('semáforo en rojo');
    expect(html).toContain('Simulacro de examen');
    expect(html).toContain('PARCIAL');
    expect(html).toContain('menos del mínimo');
    expect(html).toMatch(/<b style="color:#b91c1c">1<\/b> eliminatorias/);
  });

  it('es autocontenido: sin recursos externos (scripts, hojas, imágenes remotas)', () => {
    const html = renderReportHtml(report());
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link/i);
    expect(html).not.toMatch(/src=["']https?:/i);
    expect(html).not.toMatch(/href=["']https?:/i);
  });

  it('escapa el texto variable (no se confía en evidencias ni títulos)', () => {
    const e = new Evaluator(DGT_2026_12);
    e.observe(frame(1, { ruleEvents: [{ ...red, evidence: { group: '<img src=x onerror=alert(1)>', color: 'red', speedKmh: 1 } }] }));
    const html = renderReportHtml(e.finish(2));
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(esc(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });

  it('un recorrido limpio dice APTO y que no hay incidencias', () => {
    const e = new Evaluator(DGT_2026_12);
    for (let k = 0; k <= 5; k++) e.observe(frame(k));
    const html = renderReportHtml(e.finish(5));
    expect(html).toContain('<span class="verdict">APTO</span>');
    expect(html).not.toContain('<span class="verdict">NO APTO</span>');
    expect(html).toContain('No se ha registrado ninguna incidencia');
  });

  it('avisa cuando el veredicto cambia al contar solo las reglas confirmadas', () => {
    const e = new Evaluator(DGT_2026_12);
    const mk = (type: RuleEvent['type'], t: number): RuleEvent => ({ ...red, type, t, evidence: {} });
    e.observe(frame(1, { ruleEvents: [mk('LANE_ARROW_VIOLATION', 1), { ...mk('OVERTAKE_FORBIDDEN', 1), evidence: { reasons: 'intersección' } }] })); // 2 D solo de la guía
    const rep = e.finish(2);
    expect(rep.verdict).toBe('NO APTO');
    expect(rep.verdictConfirmedOnly).toBe('APTO');
    expect(renderReportHtml(rep)).toContain('Contando solo las incidencias cuya gravedad coincide con el documento oficial');
  });

  it('el mapa dibuja la trayectoria y un punto numerado por incidencia', () => {
    const svg = incidentMapSvg(report());
    expect(svg).toContain('<polyline');
    expect(svg.match(/<circle/g)?.length).toBe(1);
    expect(incidentMapSvg({ ...report(), track: [], incidents: [] })).toBe('');
  });
});
