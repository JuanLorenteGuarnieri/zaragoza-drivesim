import { Route } from '../sim-core/road/route.ts';
import { RuleEngine } from '../sim-core/road/rules.ts';
import type { RoadContext } from '../sim-core/road/rules.ts';
import type { RoadNetwork } from '../sim-core/road/network.ts';
import type { SignalSystem } from '../sim-core/road/signal.ts';
import { DGT_2026_12, Evaluator, roadSnapshot } from '../sim-core/index.ts';
import type { ExamReport, ExaminerEvent, Incident } from '../sim-core/index.ts';
import type { ExamHost } from './controller.ts';
import type { ExaminerObs } from './examiner.ts';
import type { VirtualExaminer } from './examiner.ts';

/**
 * Arnés de PRUEBAS (no forma parte del producto): un coche cinemático que recorre una ruta por la red con el `RuleEngine` y el `Evaluator` reales,
 * y un conductor sencillo que respeta límites, semáforos, STOP, ceda e intermitentes. Sirve para ejecutar un examen completo de ≥ 25 min de
 * simulación en Node con las mismas piezas que la aplicación (sin física del vehículo ni tráfico).
 */
export class KinematicHarness implements ExamHost {
  readonly rules: RuleEngine;
  evaluator: Evaluator;
  t = 0;
  dist = 0;
  speed = 0;
  x = 0;
  y = 0;
  psi = 0;
  indicator: 'left' | 'right' | null = null;
  look = 0;
  ctx: RoadContext | null = null;
  private queue: ExaminerEvent[] = [];
  private follow: Route;
  private s: number;
  readonly dt: number;

  constructor(readonly net: RoadNetwork, readonly sig: SignalSystem, start: Route, opts: { s0?: number; dt?: number } = {}) {
    this.rules = new RuleEngine(net, sig);
    this.evaluator = new Evaluator(DGT_2026_12, { mode: 'free' });
    this.follow = start;
    this.s = opts.s0 ?? 20;
    this.dt = opts.dt ?? 1 / 20;
    const p = start.pose(this.s);
    this.x = p.x;
    this.y = p.y;
    this.psi = p.psi;
  }

  // ---- ExamHost
  observation(): ExaminerObs | null {
    const loc = this.ctx?.location ?? null;
    return { t: this.t, x: this.x, y: this.y, speedKmh: this.speed * 3.6, laneId: loc !== null && loc.kind === 'lane' ? loc.id : null, connectionId: loc !== null && loc.kind === 'connection' ? loc.id : null };
  }
  incidents(): readonly Incident[] {
    return this.evaluator.incidents;
  }
  queueExaminerEvents(events: readonly ExaminerEvent[]): void {
    this.queue.push(...events);
  }
  beginEvaluation(): void {
    this.evaluator = new Evaluator(DGT_2026_12, { mode: 'exam' });
    this.evaluator.start(this.t);
  }
  finishReport(): ExamReport | null {
    return this.evaluator.finish(this.t);
  }
  simTime(): number {
    return this.t;
  }
  distanceM(): number {
    return this.dist;
  }

  // ---- movimiento
  get route(): Route {
    return this.follow;
  }
  get routeS(): number {
    return this.s;
  }
  /** Cambia la ruta que sigue el coche conservando su posición (proyectada sobre el primer tramo de la nueva ruta). */
  setRoute(route: Route): void {
    const first = route.ids[0] as string;
    const el = this.net.lanes.get(first) ?? this.net.connections.get(first);
    this.follow = route;
    this.s = el === undefined ? 0 : Math.min(el.line.length, Math.max(0, el.line.project(this.x, this.y).s));
  }

  advance(targetMs: number, indicator: 'left' | 'right' | null, look: number): void {
    const dt = this.dt;
    const dv = targetMs - this.speed;
    this.speed = Math.max(0, this.speed + Math.max(-2.6 * dt, Math.min(1.3 * dt, dv)));
    this.s = Math.min(this.follow.length - 0.01, this.s + this.speed * dt);
    this.dist += this.speed * dt;
    const p = this.follow.pose(this.s);
    this.x = p.x;
    this.y = p.y;
    this.psi = p.psi;
    this.t += dt;
    this.indicator = indicator;
    this.look = look;
    const r = this.rules.update('player', this.t, { x: this.x, y: this.y, psi: this.psi, speed: this.speed, intent: this.follow.ids, indicator });
    this.ctx = r.context;
    const examiner = this.queue;
    this.queue = [];
    this.evaluator.observe({
      t: this.t,
      vehicle: { x: this.x, y: this.y, psi: this.psi, speedKmh: this.speed * 3.6, rpm: 2200, gear: this.speed < 0.5 ? 1 : 3, clutch: 0, brake: 0, parkingBrake: false, running: true, indicator },
      road: roadSnapshot(r.context, this.net),
      lookYawDeg: look,
      ruleEvents: r.events,
      installation: { seatbelt: 'ok', mirrorsAdjusted: true, doorOpen: false },
      environment: { light: 'day', weather: 'clear' },
      equipment: { lights: 'low', fogLight: false, hazard: false, wipers: false, horn: false, demist: false, visor: false },
      examiner,
    });
  }
}

export interface DriverOptions {
  readonly cruiseKmh?: number;
  readonly turnKmh?: number;
  /** Ignora los semáforos en rojo (conductor que se salta el rojo). */
  readonly ignoreSignals?: boolean;
}

const brakeSpeed = (distM: number, decel: number): number => Math.sqrt(Math.max(0, 2 * decel * Math.max(0, distM)));

/** Conductor sencillo: velocidad prudente, frena para semáforos/STOP/ceda, señaliza y mira antes de girar. */
export class SimpleDriver {
  private served = new Set<string>();
  private stoppedAt: number | null = null;
  private servedLane = '';

  constructor(private readonly h: KinematicHarness, private readonly examiner: VirtualExaminer, private readonly o: DriverOptions = {}) {}

  step(): void {
    const h = this.h;
    const ctx = h.ctx;
    const limit = ctx?.limitKmh ?? 30;
    const cruise = Math.min(this.o.cruiseKmh ?? 36, limit - 6);
    let v = cruise / 3.6;
    const loc = ctx?.location ?? null;
    const conn = loc !== null && loc.kind === 'connection' ? h.net.connections.get(loc.id) : undefined;
    const route = this.examiner.route;
    let ind: 'left' | 'right' | null = null;
    let look = 0;
    // próximo movimiento de la ruta del examinador (para señalizar y reducir antes de girar)
    const ids = h.route.ids;
    const s = h.routeS;
    for (let i = 0; i < ids.length; i++) {
      const c = h.net.connections.get(ids[i] as string);
      if (c === undefined) continue;
      const start = h.route.starts[i] as number;
      const end = start + c.line.length;
      if (end < s - 8) continue;
      const turn = c.data.maneuver === 'left' || c.data.maneuver === 'right' ? c.data.maneuver : null;
      if (turn !== null && start - s < 45) {
        ind = turn;
        if (start - s > 20) v = Math.min(v, (this.o.turnKmh ?? 18) / 3.6 + brakeSpeed(start - s - 20, 2.0) * 0);
        if (start - s < 25) v = Math.min(v, (this.o.turnKmh ?? 18) / 3.6);
        if ((start - s < 52 && start - s > 40) || (start - s < 14 && start - s > 2)) look = turn === 'left' ? 50 : -50;
      }
      if (turn !== null && s >= start && s < end + 8) {
        ind = turn;
        v = Math.min(v, (this.o.turnKmh ?? 18) / 3.6);
      }
      break;
    }
    void route;
    if (conn !== undefined && (conn.data.maneuver === 'left' || conn.data.maneuver === 'right')) v = Math.min(v, (this.o.turnKmh ?? 18) / 3.6);
    const nx = ctx?.next ?? null;
    // una parada servida solo vale mientras se está en ese carril (una ruta larga pasa varias veces por el mismo STOP)
    const laneNow = loc?.id ?? '';
    if (laneNow !== this.servedLane) {
      this.served.clear();
      this.stoppedAt = null;
      this.servedLane = laneNow;
    }
    if (nx !== null && nx.distanceToStopLine > -1) {
      const d = nx.distanceToStopLine;
      if (nx.kind === 'signal' && !this.o.ignoreSignals) {
        const col = nx.signal?.color ?? 'green';
        if (col === 'red' || (col === 'amber' && d > h.speed * h.speed / 5)) v = Math.min(v, brakeSpeed(d - 1.2, 2.0));
      } else if (nx.kind === 'stop') {
        // la clave es el carril de aproximación (estable mientras se espera): una parada completa de 1,6 s la «sirve»
        const lane = `${loc?.id ?? ''}:stop`;
        if (!this.served.has(lane)) {
          v = Math.min(v, d < 1.3 ? 0 : brakeSpeed(d - 1.0, 1.8));
          if (h.speed < 0.1 && d < 3) {
            this.stoppedAt ??= h.t;
            if (h.t - this.stoppedAt >= 1.6) this.served.add(lane);
          }
        } else v = Math.min(v, 10 / 3.6);
      } else if (nx.kind === 'yield') {
        if (d < 25) v = Math.min(v, 14 / 3.6);
      }
    }
    if (nx === null || nx.distanceToStopLine > 6) this.stoppedAt = null;
    h.advance(v, ind, look);
  }
}

/** Ejecuta el examen hasta que termina (o se agota `maxSeconds`). Devuelve los segundos simulados. */
export function runExam(h: KinematicHarness, driver: SimpleDriver, tick: () => void, isDone: () => boolean, maxSeconds: number): number {
  const t0 = h.t;
  while (!isDone() && h.t - t0 < maxSeconds) {
    driver.step();
    tick();
  }
  return h.t - t0;
}
