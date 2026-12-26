import type { Incident } from '../sim-core/index.ts';
import { SPEED_FAULTS } from './lessons.ts';
import type { Criterion, Lesson, Metric } from './lessons.ts';

/** Lo que el corredor de lecciones ve en cada fotograma (acumulados desde el inicio de la SESIÓN; el corredor resta la línea base). */
export interface LessonFrame {
  readonly t: number;
  readonly speedKmh: number;
  readonly running: boolean;
  readonly stalls: number;
  readonly shiftsOk: number;
  readonly shiftsFailed: number;
  readonly road?: { readonly connectionId: string | null; readonly control: string | null; readonly nextControlM: number | null; readonly signal: 'green' | 'amber' | 'red' | null; readonly onRing: boolean };
  readonly incidents: readonly Incident[];
}

export interface CriterionStatus {
  readonly id: string;
  readonly label: string;
  readonly met: boolean;
  readonly current: number;
  readonly target: string;
}

export interface LessonStatus {
  readonly criteria: readonly CriterionStatus[];
  readonly passed: boolean;
  readonly timedOut: boolean;
  readonly score: number;
  readonly seconds: number;
}

const PENALTY = { L: 3, D: 10, E: 25 } as const;
const SPEED_SET = new Set<string>(SPEED_FAULTS);

/** Mide una lección. Puro: se alimenta con `LessonFrame` y no sabe nada de React ni del simulador. */
export class LessonRunner {
  private t0: number | null = null;
  private last: LessonFrame | null = null;
  private base = { stalls: 0, ok: 0, fail: 0 };
  private m: Record<Metric, number> = { starts: 0, stalls: 0, shiftsOk: 0, shiftFails: 0, stopsFromSpeed: 0, stopsAtStop: 0, greenCrossings: 0, roundaboutExits: 0, metersDriven: 0, secondsDriven: 0, cleanSecondsSpeed: 0 };
  private stopped = true;
  private armed = false;
  private ringSince: number | null = null;
  private lastRoad: LessonFrame['road'];
  private speedFaultCount = 0;
  private passedAt: number | null = null;
  private incidents: readonly Incident[] = [];

  constructor(readonly lesson: Lesson) {}

  update(f: LessonFrame): LessonStatus {
    if (this.t0 === null) {
      this.t0 = f.t;
      this.base = { stalls: f.stalls, ok: f.shiftsOk, fail: f.shiftsFailed };
    }
    const dt = this.last === null ? 0 : Math.max(0, f.t - this.last.t);
    const v = f.speedKmh;
    const moving = v > 3;
    this.incidents = f.incidents;
    this.m.stalls = f.stalls - this.base.stalls;
    this.m.shiftsOk = f.shiftsOk - this.base.ok;
    this.m.shiftFails = f.shiftsFailed - this.base.fail;
    if (this.stopped && moving && f.running) {
      this.m.starts++;
      this.stopped = false;
    }
    if (v >= 15) this.armed = true;
    if (!this.stopped && v < 1) {
      this.stopped = true;
      if (this.armed) this.m.stopsFromSpeed++;
      this.armed = false;
      if (f.road?.control === 'stop' && f.road.nextControlM !== null && f.road.nextControlM < 8) this.m.stopsAtStop++;
    }
    if (moving) {
      this.m.secondsDriven += dt;
      this.m.metersDriven += (v / 3.6) * dt;
      this.m.cleanSecondsSpeed += dt;
    }
    const sf = f.incidents.filter((i) => SPEED_SET.has(i.ruleId)).reduce((a, i) => a + i.occurrences, 0);
    if (sf > this.speedFaultCount) this.m.cleanSecondsSpeed = 0;
    this.speedFaultCount = sf;
    const r = f.road;
    if (r !== undefined) {
      if (this.lastRoad !== undefined && this.lastRoad.connectionId === null && r.connectionId !== null && this.lastRoad.control === 'signal' && this.lastRoad.signal === 'green') this.m.greenCrossings++;
      if (r.onRing) this.ringSince ??= f.t;
      else {
        if (this.ringSince !== null && f.t - this.ringSince >= 1) this.m.roundaboutExits++;
        this.ringSince = null;
      }
      this.lastRoad = r;
    }
    this.last = f;
    const st = this.status();
    if (st.passed && this.passedAt === null) this.passedAt = f.t;
    return st;
  }

  private value(metric: Metric): number {
    return this.m[metric];
  }

  private evaluate(c: Criterion): CriterionStatus {
    if (c.kind === 'noFaults') {
      const n = this.incidents.filter((i) => c.ruleIds.includes(i.ruleId)).length;
      return { id: c.id, label: c.label, met: n === 0, current: n, target: '0' };
    }
    const cur = Math.round(this.value(c.metric) * 10) / 10;
    return { id: c.id, label: c.label, met: c.kind === 'atLeast' ? cur >= c.value : cur <= c.value, current: cur, target: `${c.kind === 'atLeast' ? '≥' : '≤'} ${c.value}` };
  }

  status(): LessonStatus {
    const criteria = this.lesson.criteria.map((c) => this.evaluate(c));
    const seconds = this.last === null || this.t0 === null ? 0 : this.last.t - this.t0;
    // «superada» = todos los criterios a la vez y los topes (calados, fallos) sin romper en algún momento: se vigila con el estado actual
    const passed = this.passedAt !== null || (criteria.length > 0 && criteria.every((c) => c.met) && this.m.secondsDriven > 0);
    const timedOut = !passed && seconds >= this.lesson.maxSeconds;
    const penalty = this.incidents.reduce((a, i) => a + PENALTY[i.severity] * Math.min(i.occurrences, 3), 0);
    return { criteria, passed, timedOut, score: Math.max(0, Math.min(100, 100 - penalty)), seconds: Math.round(seconds * 10) / 10 };
  }

  get finished(): boolean {
    const s = this.status();
    return s.passed || s.timedOut;
  }
}
