import type { RoadNetwork } from '../sim-core/road/network.ts';
import type { ExaminerEvent, Incident } from '../sim-core/index.ts';
import type { ExamEndReason } from '../storage/schema.ts';
import { generateExamRoute } from './exam-route.ts';
import type { ExamRoute, ExamRouteSpec } from './exam-route.ts';
import { ABORT_TEXT, ANNOUNCE_M, ELIMINATORY_TEXT, END_TEXT, GREETING, junctionInstruction, KEEP_GOING, NOW_M, REQUESTS, START_TEXT, TIME_LIMIT_TEXT } from './instructions.ts';

export type ExaminerPhase = 'idle' | 'briefing' | 'driving' | 'finishing' | 'done';

export interface ExaminerMessage {
  readonly id: number;
  /** Tiempo de simulación (s). */
  readonly t: number;
  readonly kind: 'instruction' | 'request' | 'info' | 'result';
  readonly text: string;
}

/** Lo que el examinador ve del coche en cada fotograma. */
export interface ExaminerObs {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly speedKmh: number;
  readonly laneId: string | null;
  readonly connectionId: string | null;
}

export interface ExamOptions {
  /** Duración mínima (s) antes de poder terminar por recorrido completado (por defecto la de la ruta). */
  readonly minSeconds?: number;
  readonly maxSeconds?: number;
  /** Una falta eliminatoria suspende la prueba (por defecto sí; la prueba real se suspende en cuanto el examinador lo decide). */
  readonly endOnEliminatory?: boolean;
  /** Segundos entre la falta eliminatoria y el fin de la prueba. */
  readonly suspendDelayS?: number;
}

export interface ExamEnd {
  readonly reason: ExamEndReason;
  readonly completedRoute: boolean;
}

export interface ExaminerOut {
  readonly messages: ExaminerMessage[];
  readonly events: ExaminerEvent[];
  readonly ended: boolean;
}

/** Faltas por las que el examinador tendría que intervenir (15.1.6): pérdida de dominio y maniobra evasiva ajena. */
const INTERVENTION_IDS = new Set(['15.1.4-E1', '15.1.2-E1']);
const REQUEST_COOLDOWN_S = 30;
const FINISH_STOP_KMH = 1;

/**
 * Examinador virtual (Fase 6). Máquina de estados puramente lógica (sin DOM ni voz): da las instrucciones del recorrido, detecta que el aspirante
 * ha desobedecido una (evento `instruction-ignored`, que el evaluador convierte en 15.3 al tercero), pide los mandos que faltan, decide cuándo
 * termina la prueba y por qué. Los eventos que devuelve alimentan al evaluador (`EvaluationFrame.examiner`).
 */
export class VirtualExaminer {
  phase: ExaminerPhase = 'idle';
  readonly messages: ExaminerMessage[] = [];
  end: ExamEnd | null = null;
  route: ExamRoute;
  readonly opts: Required<ExamOptions>;
  private idx = 0;
  private announced = new Set<number>();
  private nowSaid = new Set<number>();
  private ignored = new Set<string>();
  private handled = new Set<string>();
  private lastRequest = new Map<string, number>();
  private routeVersion = 0;
  private pendingEnd: ExamEnd | null = null;
  private suspendAt: number | null = null;
  private routeEndedAt: number | null = null;
  private stoppedSince: number | null = null;
  private startT = 0;
  private lastT = 0;
  private seq = 0;
  private lastS = 0;

  constructor(readonly net: RoadNetwork, readonly spec: ExamRouteSpec, opts: ExamOptions = {}) {
    this.opts = { minSeconds: opts.minSeconds ?? spec.minSeconds, maxSeconds: opts.maxSeconds ?? Math.max(3600, spec.minSeconds * 2), endOnEliminatory: opts.endOnEliminatory ?? true, suspendDelayS: opts.suspendDelayS ?? 3 };
    this.route = generateExamRoute(net, spec);
  }

  private say(out: ExaminerOut, t: number, kind: ExaminerMessage['kind'], text: string): void {
    const m: ExaminerMessage = { id: ++this.seq, t, kind, text };
    this.messages.push(m);
    out.messages.push(m);
  }
  private empty(): ExaminerOut {
    return { messages: [], events: [], ended: this.phase === 'done' };
  }

  start(t: number): ExaminerOut {
    const out = this.empty();
    this.phase = 'briefing';
    this.say(out, t, 'info', GREETING);
    return out;
  }

  /** Termina las comprobaciones previas: `failed` > 0 anota UNA falta leve (1.1) y empieza la conducción. */
  beginDriving(t: number, failed: number): ExaminerOut {
    const out = this.empty();
    if (failed > 0) out.events.push({ type: 'check-failed' });
    this.phase = 'driving';
    this.startT = t;
    this.lastT = t;
    this.say(out, t, 'instruction', START_TEXT);
    return out;
  }

  get elapsed(): number {
    return Math.max(0, this.lastT - this.startT);
  }

  /** Un fotograma. `incidents` son TODAS las incidencias del evaluador (el examinador filtra las que ya vio). */
  update(obs: ExaminerObs, incidents: readonly Incident[]): ExaminerOut {
    const out = this.empty();
    if (this.phase !== 'driving' && this.phase !== 'finishing') return out;
    this.lastT = obs.t;
    this.stoppedSince = obs.speedKmh < FINISH_STOP_KMH ? (this.stoppedSince ?? obs.t) : null;

    for (const inc of incidents) {
      const key = `${inc.id}:${inc.severity}`;
      if (this.handled.has(key)) continue;
      this.handled.add(key);
      if (INTERVENTION_IDS.has(inc.ruleId) && !this.handled.has(`int:${inc.id}`)) {
        this.handled.add(`int:${inc.id}`);
        out.events.push({ type: 'intervention' });
      }
      const req = REQUESTS[inc.ruleId];
      if (req !== undefined && obs.t - (this.lastRequest.get(inc.ruleId) ?? -Infinity) >= REQUEST_COOLDOWN_S) {
        this.lastRequest.set(inc.ruleId, obs.t);
        this.say(out, obs.t, 'request', req);
      }
      if (inc.severity === 'E' && this.opts.endOnEliminatory && this.suspendAt === null && this.pendingEnd === null) {
        this.suspendAt = obs.t + this.opts.suspendDelayS;
        this.pendingEnd = { reason: 'eliminatory', completedRoute: false };
        this.phase = 'finishing';
        this.say(out, obs.t, 'result', ELIMINATORY_TEXT);
      }
    }
    if (this.suspendAt !== null && obs.t >= this.suspendAt) return this.finish(out, obs.t, { reason: 'eliminatory', completedRoute: false });
    if (this.elapsed >= this.opts.maxSeconds) {
      this.say(out, obs.t, 'result', TIME_LIMIT_TEXT);
      return this.finish(out, obs.t, { reason: 'time-limit', completedRoute: false });
    }
    if (this.phase === 'driving') this.track(obs, out);
    else if (this.pendingEnd !== null && this.pendingEnd.reason === 'route-complete') {
      const waited = obs.t - (this.routeEndedAt ?? obs.t);
      if ((this.stoppedSince !== null && obs.t - this.stoppedSince >= 2) || waited > 20) return this.finish(out, obs.t, this.pendingEnd);
    }
    return { ...out, ended: this.end !== null };
  }

  private finish(out: ExaminerOut, t: number, end: ExamEnd): ExaminerOut {
    this.end = end;
    this.phase = 'done';
    void t;
    return { ...out, ended: true };
  }

  abort(t: number): ExaminerOut {
    const out = this.empty();
    if (this.phase === 'done') return out;
    this.lastT = Math.max(this.lastT, t);
    this.say(out, t, 'result', ABORT_TEXT);
    return this.finish(out, t, { reason: 'aborted', completedRoute: false });
  }

  private replan(from: string, t: number, out: ExaminerOut | null): void {
    this.routeVersion++;
    const remaining = Math.max(120, this.opts.minSeconds - this.elapsed + 120);
    this.route = generateExamRoute(this.net, this.spec, { lane: from, minSeconds: remaining, salt: this.routeVersion });
    this.idx = 0;
    this.announced = new Set();
    this.nowSaid = new Set();
    this.lastS = 0;
    if (out !== null) this.say(out, t, 'instruction', KEEP_GOING);
  }

  private track(obs: ExaminerObs, out: ExaminerOut): void {
    const id = obs.connectionId ?? obs.laneId;
    if (id === null) return;
    const ids = this.route.route.ids;
    let k = -1;
    for (let j = this.idx; j < Math.min(ids.length, this.idx + 6); j++) {
      if (ids[j] === id) {
        k = j;
        break;
      }
    }
    if (k < 0) {
      // fuera de la ruta: si entra en un movimiento que no es el indicado, ha desobedecido; en cuanto esté en un carril nuevo se rehace la ruta
      if (obs.connectionId !== null) {
        const c = this.net.connections.get(obs.connectionId);
        const key = `${this.routeVersion}:${c?.fromLane.data.id ?? obs.connectionId}`;
        if (!this.ignored.has(key)) {
          this.ignored.add(key);
          out.events.push({ type: 'instruction-ignored' });
          this.say(out, obs.t, 'info', 'No ha seguido la indicación.');
        }
      } else if (obs.laneId !== null) this.replan(obs.laneId, obs.t, out);
      return;
    }
    this.idx = k;
    const el = this.net.lanes.get(id) ?? this.net.connections.get(id);
    if (el === undefined) return;
    const s = (this.route.route.starts[k] as number) + Math.min(el.line.length, Math.max(0, el.line.project(obs.x, obs.y).s));
    this.lastS = s;
    for (let ji = 0; ji < this.route.junctions.length; ji++) {
      const j = this.route.junctions[ji] as ExamRoute['junctions'][number];
      const dist = j.startS - s;
      if (dist < -2) continue;
      if (dist <= ANNOUNCE_M && !this.announced.has(ji)) {
        this.announced.add(ji);
        const text = junctionInstruction(j.maneuver, 'announce');
        if (text !== null) this.say(out, obs.t, 'instruction', text);
      }
      if (dist <= NOW_M && !this.nowSaid.has(ji)) {
        this.nowSaid.add(ji);
        const text = junctionInstruction(j.maneuver, 'now');
        if (text !== null) this.say(out, obs.t, 'instruction', text);
      }
      break;
    }
    if (k === ids.length - 1 && this.route.route.length - s < 8) {
      if (this.elapsed >= this.opts.minSeconds) {
        this.phase = 'finishing';
        this.pendingEnd = { reason: 'route-complete', completedRoute: true };
        this.routeEndedAt = obs.t;
        this.say(out, obs.t, 'result', END_TEXT);
      } else this.replan(id, obs.t, null);
    }
  }

  progress(): { elapsedS: number; junctionsPassed: number; junctionsTotal: number } {
    return { elapsedS: this.elapsed, junctionsPassed: this.route.junctions.filter((j) => j.startS < this.lastS).length, junctionsTotal: this.route.junctions.length };
  }
}
