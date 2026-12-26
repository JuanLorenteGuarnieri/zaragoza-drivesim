import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { renderReportHtml } from '../report/report-html.ts';
import { DGT_2026_12, Evaluator } from '../sim-core/index.ts';
import type { ExamReport, ExaminerEvent, Incident } from '../sim-core/index.ts';
import type { Route } from '../sim-core/road/route.ts';
import { gridWorld } from '../sim-core/traffic/testing.ts';
import { IdbStore } from '../storage/idb-store.ts';
import { Repository } from '../storage/repository.ts';
import { ExamController } from './controller.ts';
import type { ExamHost } from './controller.ts';
import { EXAM_MIN_SECONDS, EXAM_ROUTES, examRouteById, generateExamRoute } from './exam-route.ts';
import type { ExamRouteSpec } from './exam-route.ts';
import { VirtualExaminer } from './examiner.ts';
import type { ExaminerObs } from './examiner.ts';
import { PRECHECK_BANK, gradeChecks, pickChecks } from './prechecks.ts';
import { BrowserSpeech, NullSpeech, createSpeech, pickSpanishVoice } from './speech.ts';
import type { SpeechOutput, SynthLike, UtteranceLike } from './speech.ts';
import { KinematicHarness, SimpleDriver, runExam } from './testing.ts';

const { net, sig } = gridWorld();
const spec = (o: Partial<ExamRouteSpec> = {}): ExamRouteSpec => ({ id: 't', title: 't', seed: 11, minSeconds: 120, startLane: 'H1_2f', official: false, ...o });

describe('Rutas de examen generadas', () => {
  it('las rutas oficiales duran al menos 25 min (estimado) y la corta unos 5', () => {
    for (const s of EXAM_ROUTES) {
      const r = generateExamRoute(net, s);
      expect(r.estimatedSeconds, s.id).toBeGreaterThanOrEqual(s.minSeconds);
      expect(r.route.ids[0]).toBe(s.startLane);
      if (s.official) expect(s.minSeconds).toBe(EXAM_MIN_SECONDS);
    }
    expect(EXAM_ROUTES.filter((r) => r.official).length).toBe(3);
    expect(examRouteById('grid-mini')?.official).toBe(false);
    expect(examRouteById('x')).toBeUndefined();
  });

  it('son deterministas, distintas entre semillas, sin cambios de sentido y con giros a izquierda, derecha y recto', () => {
    const a = generateExamRoute(net, EXAM_ROUTES[0] as ExamRouteSpec);
    const a2 = generateExamRoute(net, EXAM_ROUTES[0] as ExamRouteSpec);
    const b = generateExamRoute(net, EXAM_ROUTES[1] as ExamRouteSpec);
    expect(a.route.ids).toEqual(a2.route.ids);
    expect(a.route.ids).not.toEqual(b.route.ids);
    const m = new Set(a.junctions.map((j) => j.maneuver));
    expect([...m].sort()).toEqual(['left', 'right', 'straight']);
    expect(a.junctions.every((j) => j.maneuver !== 'uturn')).toBe(true);
    expect(a.junctions.length).toBeGreaterThan(40);
  });

  it('cada movimiento enlaza el carril anterior con el siguiente y los puntos de decisión están ordenados', () => {
    const r = generateExamRoute(net, EXAM_ROUTES[2] as ExamRouteSpec);
    const ids = r.route.ids;
    ids.forEach((id, i) => {
      const c = net.connections.get(id);
      if (c !== undefined) {
        expect(ids[i - 1]).toBe(c.fromLane.data.id);
        expect(ids[i + 1]).toBe(c.toLane.data.id);
      }
    });
    const s = r.junctions.map((j) => j.startS);
    expect([...s].sort((x, y) => x - y)).toEqual(s);
  });

  it('permite continuar desde otro carril y rechaza un carril desconocido', () => {
    const r = generateExamRoute(net, spec(), { lane: 'H1_3f', minSeconds: 100, salt: 1 });
    expect(r.route.ids[0]).toBe('H1_3f');
    expect(() => generateExamRoute(net, spec({ startLane: 'nope' }))).toThrow(/desconocido/);
  });
});

describe('Preguntas previas', () => {
  it('cada pregunta tiene 4 opciones distintas y una respuesta correcta válida', () => {
    for (const q of PRECHECK_BANK) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.correct).toBeGreaterThanOrEqual(0);
      expect(q.correct).toBeLessThan(4);
    }
    expect(new Set(PRECHECK_BANK.map((q) => q.id)).size).toBe(PRECHECK_BANK.length);
  });
  it('se eligen de forma determinista y sin repetir; sin contestar cuenta como fallada', () => {
    const a = pickChecks(5, 3);
    expect(a.map((q) => q.id)).toEqual(pickChecks(5, 3).map((q) => q.id));
    expect(new Set(a.map((q) => q.id)).size).toBe(3);
    expect(pickChecks(1, 99).length).toBe(PRECHECK_BANK.length);
    const p = pickChecks(9, 2);
    expect(gradeChecks(p, p.map((q) => q.correct))).toEqual([]);
    expect(gradeChecks(p, [p[0]!.correct, null]).length).toBe(1);
    expect(gradeChecks(p, []).length).toBe(2);
  });
});

describe('Voz del examinador', () => {
  const fake = (voices: Array<{ lang: string; name: string }>) => {
    const spoken: UtteranceLike[] = [];
    let cancelled = 0;
    const synth: SynthLike = { speak: (u) => void spoken.push(u), cancel: () => void cancelled++, getVoices: () => voices };
    return { synth, spoken, cancelled: () => cancelled, make: (text: string): UtteranceLike => ({ text, lang: '', volume: 0, rate: 0, voice: null }) };
  };
  it('prefiere es-ES, luego es-*, y no elige nada si no hay español', () => {
    expect(pickSpanishVoice([{ lang: 'en-US', name: 'a' }, { lang: 'es_MX', name: 'b' }, { lang: 'es-ES', name: 'c' }])?.name).toBe('c');
    expect(pickSpanishVoice([{ lang: 'es-AR', name: 'x' }])?.name).toBe('x');
    expect(pickSpanishVoice([{ lang: 'en-GB', name: 'y' }])).toBeNull();
  });
  it('habla con el volumen y la velocidad configurados y se calla si está desactivada o sin volumen', () => {
    const f = fake([{ lang: 'es-ES', name: 'Voz' }]);
    const s = new BrowserSpeech(f.synth, f.make);
    expect(s.available).toBe(true);
    s.configure({ enabled: true, volume: 0.5, rate: 9 });
    s.speak('Hola');
    expect(f.spoken[0]).toMatchObject({ text: 'Hola', lang: 'es-ES', volume: 0.5, rate: 2 });
    s.configure({ enabled: false, volume: 1, rate: 1 });
    s.speak('no');
    s.configure({ enabled: true, volume: 0, rate: 1 });
    s.speak('no');
    expect(f.spoken.length).toBe(1);
  });
  it('sin voz en español no habla y available es false; los errores no se propagan', () => {
    const f = fake([{ lang: 'en-US', name: 'x' }]);
    const s = new BrowserSpeech(f.synth, f.make);
    s.speak('x');
    expect(f.spoken).toEqual([]);
    expect(s.available).toBe(false);
    const boom = new BrowserSpeech({ speak: () => { throw new Error('x'); }, cancel: () => { throw new Error('y'); }, getVoices: () => [{ lang: 'es-ES', name: 'a' }] }, f.make);
    expect(() => { boom.speak('a'); boom.cancel(); }).not.toThrow();
  });
  it('createSpeech devuelve una voz nula sin speechSynthesis', () => {
    expect(createSpeech({})).toBeInstanceOf(NullSpeech);
    expect(createSpeech({}).available).toBe(false);
  });
});

/** Obs del examinador a lo largo de una ruta (a `s` metros), con el id del tramo en que está. */
function obsAt(route: Route, t: number, s: number, speedKmh = 30): ExaminerObs {
  let k = 0;
  for (let i = 0; i < route.ids.length; i++) if ((route.starts[i] as number) <= s) k = i;
  const id = route.ids[k] as string;
  const p = route.pose(s);
  return { t, x: p.x, y: p.y, speedKmh, laneId: net.lanes.has(id) ? id : null, connectionId: net.connections.has(id) ? id : null };
}
const inc = (ruleId: string, severity: 'E' | 'D' | 'L', id = 'inc-1'): Incident => ({ id, ruleId, examKey: ruleId.split('-')[0] as string, keyLevel: 'exact', rulesVersion: 'x', title: 't', severity, status: 'guide', observability: 'state', simTime: 0, lastSimTime: 0, occurrences: 1, position: { x: 0, y: 0, z: 0 }, roadContext: { laneId: null, connectionId: null, limitKmh: 50, zone30: false, control: null }, vehicleState: { speedKmh: 0, rpm: 0, gear: 0, clutch: 0, brake: 0, parkingBrake: false, indicators: 'off' }, evidence: [], source: 'T' });

describe('Examinador virtual', () => {
  const driving = (s = spec(), o = {}): VirtualExaminer => {
    const e = new VirtualExaminer(net, s, o);
    e.start(0);
    e.beginDriving(0, 0);
    return e;
  };
  const texts = (e: VirtualExaminer): string[] => e.messages.map((m) => m.text);

  it('saluda, advierte de que no es oficial, y da la primera indicación al empezar a conducir', () => {
    const e = new VirtualExaminer(net, spec());
    const a = e.start(0);
    expect(e.phase).toBe('briefing');
    expect(a.messages[0]?.text).toMatch(/formativa, no oficial/);
    const b = e.beginDriving(1, 0);
    expect(e.phase).toBe('driving');
    expect(b.messages[0]?.text).toMatch(/incorpórese/);
    expect(b.events).toEqual([]);
    expect(e.beginDriving(2, 1).events).toEqual([{ type: 'check-failed' }]);
  });

  it('anuncia cada cruce una vez a ≤ 90 m y repite «ahora» a ≤ 30 m en los giros', () => {
    const e = driving();
    const r = e.route.route;
    const j = e.route.junctions.find((x) => x.maneuver === 'left' || x.maneuver === 'right')!;
    for (let s = Math.max(0, j.startS - 200); s < j.startS - 40; s += 2) e.update(obsAt(r, s / 10, s), []);
    const announce = texts(e).filter((t) => t.startsWith('En el próximo cruce'));
    expect(announce.length).toBeGreaterThanOrEqual(1);
    const before = e.messages.length;
    for (let s = j.startS - 40; s < j.startS - 25; s += 2) e.update(obsAt(r, 100 + s / 10, s), []);
    const now = e.messages.slice(before).map((m) => m.text);
    expect(now).toEqual([j.maneuver === 'left' ? 'Ahora, gire a la izquierda.' : 'Ahora, gire a la derecha.']);
    // no se repite
    const n = e.messages.length;
    e.update(obsAt(r, 200, j.startS - 26), []);
    expect(e.messages.length).toBe(n);
  });

  it('desobedecer una indicación (tomar otro movimiento) da UN evento y rehace la ruta en el carril nuevo', () => {
    const e = driving();
    const j = e.route.junctions[0]!;
    const alt = net.connectionsFrom(j.fromLane).find((c) => c.data.id !== j.connId)!;
    const r = e.route.route;
    e.update(obsAt(r, 1, j.startS - 5), []);
    const o1 = e.update({ t: 2, x: 0, y: 0, speedKmh: 20, laneId: null, connectionId: alt.data.id }, []);
    expect(o1.events).toEqual([{ type: 'instruction-ignored' }]);
    expect(e.update({ t: 3, x: 0, y: 0, speedKmh: 20, laneId: null, connectionId: alt.data.id }, []).events).toEqual([]);
    const old = e.route;
    const o2 = e.update({ t: 4, x: alt.toLane.line.pointAt(5)[0], y: alt.toLane.line.pointAt(5)[1], speedKmh: 20, laneId: alt.toLane.data.id, connectionId: null }, []);
    expect(e.route).not.toBe(old);
    expect(e.route.route.ids[0]).toBe(alt.toLane.data.id);
    expect(o2.messages[0]?.text).toMatch(/Continúe/);
  });

  it('una falta eliminatoria suspende la prueba tras el retraso; con endOnEliminatory=false no', () => {
    const e = driving();
    const out = e.update(obsAt(e.route.route, 10, 30), [inc('11.3-E1', 'E')]);
    expect(out.messages[0]?.text).toMatch(/eliminatoria/);
    expect(e.phase).toBe('finishing');
    expect(e.update(obsAt(e.route.route, 12, 32), [inc('11.3-E1', 'E')]).ended).toBe(false);
    const done = e.update(obsAt(e.route.route, 13.5, 34), [inc('11.3-E1', 'E')]);
    expect(done.ended).toBe(true);
    expect(e.end).toEqual({ reason: 'eliminatory', completedRoute: false });
    const f = driving(spec(), { endOnEliminatory: false });
    f.update(obsAt(f.route.route, 10, 30), [inc('11.3-E1', 'E')]);
    f.update(obsAt(f.route.route, 20, 60), [inc('11.3-E1', 'E')]);
    expect(f.phase).toBe('driving');
  });

  it('interviene (evento) ante pérdida de dominio o maniobra evasiva, una sola vez por incidencia', () => {
    const e = driving(spec(), { endOnEliminatory: false });
    const o = e.update(obsAt(e.route.route, 1, 10), [inc('15.1.4-E1', 'E', 'a'), inc('15.1.2-E1', 'E', 'b')]);
    expect(o.events).toEqual([{ type: 'intervention' }, { type: 'intervention' }]);
    expect(e.update(obsAt(e.route.route, 2, 12), [inc('15.1.4-E1', 'E', 'a')]).events).toEqual([]);
  });

  it('pide el mando que falta (luces, limpiaparabrisas…) y no insiste antes de 30 s', () => {
    const e = driving();
    const a = e.update(obsAt(e.route.route, 1, 10), [inc('12.3-L1', 'L', 'x')]);
    expect(a.messages.some((m) => m.kind === 'request' && /luces de cruce/.test(m.text))).toBe(true);
    const b = e.update(obsAt(e.route.route, 5, 12), [inc('12.3-L1', 'L', 'y')]);
    expect(b.messages.filter((m) => m.kind === 'request')).toEqual([]);
    const c = e.update(obsAt(e.route.route, 40, 14), [inc('12.3-L1', 'L', 'z')]);
    expect(c.messages.filter((m) => m.kind === 'request').length).toBe(1);
  });

  it('termina al completar el recorrido tras el tiempo mínimo y detenerse; antes de ese tiempo alarga la ruta', () => {
    const e = driving(spec({ minSeconds: 30 }));
    const r = e.route.route;
    const end = r.length;
    e.update(obsAt(r, 1, end - 3), []);
    expect(e.phase).toBe('driving'); // aún no han pasado 30 s: se alarga
    expect(e.route.route).not.toBe(r);
    const f = driving(spec({ minSeconds: 30 }));
    const r2 = f.route.route;
    f.update(obsAt(r2, 31, r2.length - 3), []);
    expect(f.phase).toBe('finishing');
    expect(f.messages.at(-1)?.text).toMatch(/terminado el recorrido/);
    f.update(obsAt(r2, 32, r2.length - 1, 0), []);
    const last = f.update(obsAt(r2, 35, r2.length - 1, 0), []);
    expect(last.ended).toBe(true);
    expect(f.end).toEqual({ reason: 'route-complete', completedRoute: true });
  });

  it('abandonar y agotar el tiempo tienen su motivo; fuera de la conducción no hace nada', () => {
    const idle = new VirtualExaminer(net, spec());
    expect(idle.update({ t: 1, x: 0, y: 0, speedKmh: 0, laneId: 'H1_2f', connectionId: null }, []).messages).toEqual([]);
    const e = driving();
    const o = e.abort(50);
    expect(o.ended).toBe(true);
    expect(e.end).toEqual({ reason: 'aborted', completedRoute: false });
    expect(e.abort(60).messages).toEqual([]);
    const t = driving(spec(), { maxSeconds: 10 });
    expect(t.update(obsAt(t.route.route, 11, 10), []).ended).toBe(true);
    expect(t.end?.reason).toBe('time-limit');
  });
});

/** Anfitrión sin movimiento: el evaluador real recibe un fotograma por llamada a `frame()`. */
class FakeHost implements ExamHost {
  t = 0;
  evaluator = new Evaluator(DGT_2026_12);
  obs: ExaminerObs | null = null;
  private queue: ExaminerEvent[] = [];
  observation = () => this.obs;
  incidents = () => this.evaluator.incidents;
  queueExaminerEvents = (e: readonly ExaminerEvent[]) => void this.queue.push(...e);
  beginEvaluation = () => { this.evaluator = new Evaluator(DGT_2026_12, { mode: 'exam' }); this.evaluator.start(this.t); };
  finishReport = (): ExamReport => this.evaluator.finish(this.t);
  simTime = () => this.t;
  distanceM = () => 0;
  frame(): void {
    this.t += 0.1;
    const examiner = this.queue;
    this.queue = [];
    this.evaluator.observe({ t: this.t, vehicle: { x: 0, y: 0, psi: 0, speedKmh: 0, rpm: 900, gear: 0, clutch: 0, brake: 0, parkingBrake: true, running: true }, examiner });
  }
}
const recSpeech = (): SpeechOutput & { said: string[]; cancelled: number } => {
  const s = { said: [] as string[], cancelled: 0, available: true, speak: (t: string) => void s.said.push(t), cancel: () => void s.cancelled++, configure: () => {} };
  return s;
};

describe('Controlador del examen (con un anfitrión simulado)', () => {
  const make = (seed = 3, o = {}) => {
    const host = new FakeHost();
    const speech = recSpeech();
    const c = new ExamController(host, net, spec({ minSeconds: 60 }), { speech, seed, now: () => new Date('2026-12-20T10:00:00Z'), options: o });
    return { host, speech, c };
  };

  it('fallar una pregunta previa anota UNA falta leve 1.1; acertarlas, ninguna', () => {
    for (const wrong of [true, false]) {
      const { host, c } = make();
      c.begin();
      expect(c.phase).toBe('briefing');
      c.submitChecks(c.checks.map((q) => (wrong ? (q.correct + 1) % 4 : q.correct)));
      host.frame();
      host.frame();
      expect(host.evaluator.incidents.filter((i) => i.ruleId === '1.1-L1').length).toBe(wrong ? 1 : 0);
      expect(c.failedChecks).toBe(wrong ? c.checks.length : 0);
      expect(c.phase).toBe('driving');
    }
  });

  it('tres indicaciones desobedecidas son la falta eliminatoria 15.3 y el examen termina por falta eliminatoria', () => {
    const { host, c } = make();
    c.begin();
    c.submitChecks(c.checks.map((q) => q.correct));
    for (let k = 0; k < 3 && c.phase === 'driving'; k++) {
      const j = c.examiner.route.junctions[0]!;
      const alt = net.connectionsFrom(j.fromLane).find((x) => x.data.id !== j.connId)!;
      host.t += 1;
      host.obs = obsAt(c.examiner.route.route, host.t, j.startS - 5);
      c.tick();
      host.obs = { t: host.t + 0.1, x: 0, y: 0, speedKmh: 20, laneId: null, connectionId: alt.data.id };
      c.tick();
      host.frame();
      host.obs = { t: host.t + 0.2, x: alt.toLane.line.pointAt(5)[0], y: alt.toLane.line.pointAt(5)[1], speedKmh: 20, laneId: alt.toLane.data.id, connectionId: null };
      c.tick();
      host.frame();
    }
    host.frame();
    expect(host.evaluator.incidents.map((i) => i.ruleId)).toContain('15.3-E1');
    for (let k = 0; k < 50; k++) {
      host.frame();
      host.obs = { t: host.t, x: 0, y: 0, speedKmh: 0, laneId: 'H1_2f', connectionId: null };
      c.tick();
    }
    expect(c.phase).toBe('done');
    expect(c.result()?.endReason).toBe('eliminatory');
    expect(c.result()?.report.verdict).toBe('NO APTO');
  });

  it('las indicaciones se dicen en voz alta pero los avisos informativos del examen no; al terminar se corta la voz', () => {
    const { host, speech, c } = make();
    c.begin();
    expect(speech.said[0]).toMatch(/examinador virtual/);
    c.submitChecks(c.checks.map((q) => q.correct));
    expect(speech.said.at(-1)).toMatch(/incorpórese/);
    host.frame();
    c.abort();
    expect(speech.said.at(-1)).toMatch(/interrumpida/);
    expect(speech.cancelled).toBe(1);
    expect(c.result()).toMatchObject({ endReason: 'aborted', completedRoute: false, routeId: 't', startedAt: '2026-12-20T10:00:00.000Z' });
  });

  it('abandonar durante las preguntas también produce un resultado', () => {
    const { host, c } = make();
    c.begin();
    host.frame();
    c.abort();
    expect(c.result()?.endReason).toBe('aborted');
    expect(c.result()?.report.meetsMinimumDuration).toBe(false);
  });

  it('submitChecks fuera de las preguntas se ignora', () => {
    const { c } = make();
    c.submitChecks([0, 0]);
    expect(c.phase).toBe('idle');
  });
});

describe('Examen completo con el motor de reglas y el evaluador reales (arnés cinemático, sin tráfico)', () => {
  const setup = (s: ExamRouteSpec, opts = {}, driverOpts = {}) => {
    const probe = new VirtualExaminer(net, s, opts);
    const h = new KinematicHarness(net, sig, probe.route.route);
    const speech = recSpeech();
    const c = new ExamController(h, net, s, { speech, seed: 1, options: opts, now: () => new Date('2026-12-20T09:00:00Z') });
    const driver = new SimpleDriver(h, c.examiner, driverOpts);
    c.begin();
    c.submitChecks(c.checks.map((q) => q.correct));
    const tick = () => {
      if (h.route !== c.examiner.route.route && c.examiner.route.route.ids.length > 1) h.setRoute(c.examiner.route.route);
      c.tick();
    };
    return { h, c, driver, tick, speech };
  };
  const brief = (rep: ExamReport): string => JSON.stringify(rep.incidents.map((i) => `${i.ruleId}@${Math.round(i.simTime)}s ${i.title.slice(0, 40)}`));

  it('un examen limpio de ≥ 25 min termina al completar el recorrido, es APTO y cumple el tiempo mínimo', () => {
    const { h, c, driver, tick } = setup(EXAM_ROUTES[0] as ExamRouteSpec);
    const secs = runExam(h, driver, tick, () => c.phase === 'done', 4000);
    const r = c.result();
    expect(r, `terminó tras ${Math.round(secs)} s`).not.toBeNull();
    expect(r!.endReason).toBe('route-complete');
    expect(r!.completedRoute).toBe(true);
    expect(r!.durationSeconds).toBeGreaterThanOrEqual(EXAM_MIN_SECONDS);
    expect(r!.report.meetsMinimumDuration).toBe(true);
    expect(brief(r!.report)).toBe('[]');
    expect(r!.report.verdict).toBe('APTO');
    expect(r!.distanceM).toBeGreaterThan(5000);
    expect(c.messages.some((m) => /terminado el recorrido/.test(m.text))).toBe(true);
  }, 240_000);

  it('el resultado se guarda en IndexedDB, se recupera y el informe se vuelve a imprimir', async () => {
    const { h, c, driver, tick } = setup(EXAM_ROUTES[3] as ExamRouteSpec);
    runExam(h, driver, tick, () => c.phase === 'done', 1500);
    const r = c.result()!;
    expect(r).not.toBeNull();
    const repo = new Repository(await IdbStore.open(new IDBFactory()));
    await repo.saveExamResult(
      { id: 'sx', mode: 'exam', scenario: 'grid', startedAt: r.startedAt, durationSeconds: r.durationSeconds, distanceM: r.distanceM, appVersion: 'test', dataVersion: 'synthetic-1', rulesVersion: r.report.rulesVersion, seed: r.seed, routeId: r.routeId },
      { id: 'ex', sessionId: 'sx', routeId: r.routeId, endReason: r.endReason, completedRoute: r.completedRoute, verdict: r.report.verdict, verdictConfirmedOnly: r.report.verdictConfirmedOnly, counts: r.report.counts, durationSeconds: r.durationSeconds, meetsMinimumDuration: r.report.meetsMinimumDuration, report: r.report, startedAt: r.startedAt },
      r.report.incidents,
    );
    const back = await repo.getExam('ex');
    expect(back?.report).toEqual(JSON.parse(JSON.stringify(r.report)));
    expect(renderReportHtml(back!.report)).toContain('Informe de conducción');
    expect(back?.meetsMinimumDuration).toBe(false); // recorrido corto: no cumple los 25 min
  }, 120_000);

  it('saltarse un semáforo en rojo es una falta eliminatoria: el examinador suspende la prueba y es NO APTO', () => {
    const { h, c, driver, tick } = setup(EXAM_ROUTES[0] as ExamRouteSpec, {}, { ignoreSignals: true, cruiseKmh: 40 });
    runExam(h, driver, tick, () => c.phase === 'done', 2000);
    const r = c.result()!;
    expect(r.endReason).toBe('eliminatory');
    expect(r.completedRoute).toBe(false);
    expect(r.report.verdict).toBe('NO APTO');
    expect(r.report.incidents.some((i) => i.ruleId === '11.3-E1')).toBe(true);
    expect(r.durationSeconds).toBeLessThan(EXAM_MIN_SECONDS);
    expect(r.report.meetsMinimumDuration).toBe(false);
  }, 120_000);

  it('abandonar a los 2 minutos da un informe «aborted» que no cumple el tiempo mínimo', () => {
    const { h, c, driver, tick } = setup(EXAM_ROUTES[0] as ExamRouteSpec);
    runExam(h, driver, tick, () => false, 120);
    c.abort();
    const r = c.result()!;
    expect(r.endReason).toBe('aborted');
    expect(r.durationSeconds).toBeGreaterThanOrEqual(119);
    expect(r.report.meetsMinimumDuration).toBe(false);
    expect(r.report.mode).toBe('exam');
  }, 60_000);

  it('el tiempo mínimo manda sobre la ruta: si el recorrido es más corto, se alarga hasta cumplirlo', () => {
    const { h, c, driver, tick } = setup(EXAM_ROUTES[3] as ExamRouteSpec, { minSeconds: 600 });
    const secs = runExam(h, driver, tick, () => c.phase === 'done', 2500);
    const r = c.result();
    expect(r, `${Math.round(secs)} s`).not.toBeNull();
    expect(r!.endReason).toBe('route-complete');
    expect(r!.durationSeconds).toBeGreaterThanOrEqual(600);
  }, 120_000);
});
