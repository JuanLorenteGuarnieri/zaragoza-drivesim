import { baremoTrigger, verdictOf } from './baremo.ts';
import { controlsDetector } from './detect-controls.ts';
import { contextDetector } from './detect-context.ts';
import { equipmentDetector, examinerDetector, installationDetector } from './detect-environment.ts';
import { eventsDetector, heuristicsDetector } from './detect-events.ts';
import { EVALUATOR_THRESHOLDS, round1 } from './detector.ts';
import type { Detector, DetectorCtx, EvaluatorThresholds } from './detector.ts';
import { DGT_2026_12 } from './dgt-2026-12.ts';
import { notEvaluatedList, recommendationsFor } from './report-text.ts';
import { ruleIndex } from './table.ts';
import type { Counts, DgtRule, Evidence, EvaluationFrame, ExamReport, Incident, KeySummary, RuleTable, SessionMode, Severity } from './types.ts';
import { OFFICIAL_NOTICE } from './types.ts';

export { EVALUATOR_THRESHOLDS } from './detector.ts';
export type { EvaluatorThresholds } from './detector.ts';

export interface EvaluatorOptions {
  readonly mode?: SessionMode;
  readonly thresholds?: EvaluatorThresholds;
  /** Periodo (s) de muestreo de la trayectoria del informe. */
  readonly trackEverySeconds?: number;
  readonly maxTrackPoints?: number;
}

type Writable<T> = { -readonly [K in keyof T]: T[K] };
type MutableIncident = Writable<Incident>;

const ORDER: Readonly<Record<Severity, number>> = { L: 1, D: 2, E: 3 };

/**
 * Evaluador de conducción (Fases 5, ADR-0015/0016). Recibe una `EvaluationFrame` por fotograma (estado del coche, vía, mirada, mandos, entorno y los
 * eventos del motor de reglas, del tren motriz, de las colisiones y del examinador), los pasa por los DETECTORES, los convierte en INCIDENCIAS del
 * catálogo de 322 faltas, agrupa las repeticiones y aplica el baremo. Determinista y sin reloj propio; sin DOM ni motor físico.
 */
export class Evaluator {
  readonly table: RuleTable;
  readonly mode: SessionMode;
  private readonly rules: ReadonlyMap<string, DgtRule>;
  private readonly th: EvaluatorThresholds;
  private readonly detectors: Detector[];
  private list: MutableIncident[] = [];
  private lastByKey = new Map<string, MutableIncident>();
  private seq = 0;
  private startedAt: number | null = null;
  private lastT = 0;
  private last: EvaluationFrame | null = null;
  private prev: EvaluationFrame | null = null;
  private sawLook = false;
  private sawIndicator = false;
  private sawControls = false;
  private sawEnvironment = false;
  private sawInstallation = false;
  private accel = 0;
  private stoppedSince: number | null = null;
  private track: Array<[number, number]> = [];
  private trackPeriod: number;
  private nextTrackAt = 0;
  private readonly maxTrack: number;

  constructor(table: RuleTable = DGT_2026_12, options: EvaluatorOptions = {}) {
    this.table = table;
    this.rules = ruleIndex(table);
    this.mode = options.mode ?? 'free';
    this.th = options.thresholds ?? EVALUATOR_THRESHOLDS;
    this.trackPeriod = options.trackEverySeconds ?? 2;
    this.maxTrack = options.maxTrackPoints ?? 1500;
    this.detectors = [eventsDetector(), heuristicsDetector(), controlsDetector(), contextDetector(), installationDetector(), equipmentDetector(), examinerDetector()];
  }

  /** Marca el inicio de la prueba (si no se llama, es el instante del primer fotograma). */
  start(t: number): void {
    this.startedAt = t;
    this.nextTrackAt = t;
  }

  get incidents(): readonly Incident[] {
    return this.list;
  }

  counts(onlyConfirmed = false): Counts {
    const c = { E: 0, D: 0, L: 0 };
    for (const i of this.list) if (!onlyConfirmed || i.status === 'confirmed') c[i.severity]++;
    return c;
  }

  /** Procesa un fotograma. Devuelve las incidencias NUEVAS o ESCALADAS en él. */
  observe(f: EvaluationFrame): readonly Incident[] {
    if (this.startedAt === null) this.start(f.t);
    const dt = this.prev === null ? 0 : Math.max(0, f.t - this.prev.t);
    const v = f.vehicle.speedKmh / 3.6;
    if (this.prev !== null && dt > 0) {
      const raw = (v - this.prev.vehicle.speedKmh / 3.6) / dt;
      this.accel += (raw - this.accel) * Math.min(1, dt / 0.15);
    }
    if (v < 0.3) this.stoppedSince ??= f.t;
    else this.stoppedSince = null;
    this.last = f;
    this.lastT = f.t;
    if (f.lookYawDeg !== undefined) this.sawLook = true;
    if (f.vehicle.indicator !== undefined) this.sawIndicator = true;
    if (f.vehicle.throttle !== undefined && f.vehicle.yawRate !== undefined) this.sawControls = true;
    if (f.environment !== undefined && f.equipment !== undefined) this.sawEnvironment = true;
    if (f.installation !== undefined) this.sawInstallation = true;
    const touched = new Set<MutableIncident>();
    const raise = (id: string, source: string, evidence: Evidence[], disc = ''): void => {
      touched.add(this.raise(id, f, source, evidence, disc));
    };
    this.sampleTrack(f);
    const ctx: DetectorCtx = { f, dt, v, accel: this.accel, stoppedFor: this.stoppedSince === null ? 0 : f.t - this.stoppedSince, th: this.th, raise };
    for (const d of this.detectors) d.step(ctx);
    this.prev = f;
    return [...touched];
  }

  private raise(ruleId: string, f: EvaluationFrame, source: string, evidence: Evidence[], disc: string): MutableIncident {
    const rule = this.rules.get(ruleId);
    if (rule === undefined) throw new Error(`Falta desconocida en la tabla ${this.table.rulesVersion}: ${ruleId}`);
    const key = `${rule.group}|${disc}`;
    const open = this.lastByKey.get(key);
    if (open !== undefined && rule.mergeSeconds > 0 && f.t - open.lastSimTime <= rule.mergeSeconds) {
      open.lastSimTime = f.t;
      open.occurrences++;
      if (ORDER[rule.severity] > ORDER[open.severity]) {
        open.ruleId = rule.id;
        open.examKey = rule.examKey;
        open.keyLevel = rule.keyLevel;
        open.title = rule.title;
        open.severity = rule.severity;
        open.status = rule.status;
        open.observability = rule.observability;
        open.evidence = evidence;
        open.source = source;
        if (rule.note !== undefined) open.note = rule.note;
        else delete open.note;
      }
      return open;
    }
    const v = f.vehicle;
    const r = f.road;
    const inc: MutableIncident = {
      id: `inc-${String(++this.seq).padStart(3, '0')}`,
      ruleId: rule.id,
      examKey: rule.examKey,
      keyLevel: rule.keyLevel,
      rulesVersion: this.table.rulesVersion,
      title: rule.title,
      severity: rule.severity,
      status: rule.status,
      observability: rule.observability,
      simTime: f.t,
      lastSimTime: f.t,
      occurrences: 1,
      position: { x: round1(v.x), y: round1(v.y), z: 0 },
      roadContext: { laneId: r?.laneId ?? null, connectionId: r?.connectionId ?? null, limitKmh: r?.limitKmh ?? 0, zone30: r?.zone30 ?? false, control: r?.control ?? null },
      vehicleState: { speedKmh: round1(v.speedKmh), rpm: Math.round(v.rpm), gear: v.gear, clutch: Math.round(v.clutch * 100) / 100, brake: Math.round(v.brake * 100) / 100, parkingBrake: v.parkingBrake, indicators: v.indicator === undefined ? 'n/d' : v.indicator === null ? 'off' : v.indicator },
      evidence,
      source,
      ...(rule.note !== undefined ? { note: rule.note } : {}),
    };
    this.list.push(inc);
    this.lastByKey.set(key, inc);
    return inc;
  }

  private sampleTrack(f: EvaluationFrame): void {
    if (f.t < this.nextTrackAt) return;
    this.nextTrackAt = f.t + this.trackPeriod;
    this.track.push([round1(f.vehicle.x), round1(f.vehicle.y)]);
    if (this.track.length > this.maxTrack) {
      this.track = this.track.filter((_, i) => i % 2 === 0);
      this.trackPeriod *= 2;
    }
  }

  // ------------------------------------------------------------------ informe
  finish(t: number = this.lastT): ExamReport {
    // las faltas «de final de prueba» (conducción eficiente) se anotan una sola vez al terminar; finish() puede llamarse varias veces, así que no
    // se guardan en el estado: se calculan cada vez sobre una copia.
    const extra: Incident[] = [];
    for (const d of this.detectors) d.finish?.(t, (id, source, evidence) => { if (!extra.some((x) => x.ruleId === id)) extra.push(this.raiseAtEnd(id, t, source, evidence)); }, this.last);
    const incidents = [...this.list.map((i) => ({ ...i })), ...extra];
    const started = this.startedAt ?? t;
    const duration = Math.max(0, t - started);
    const counts = Evaluator.countsOf(incidents, false);
    const confirmed = Evaluator.countsOf(incidents, true);
    const byKey = new Map<string, { E: number; D: number; L: number }>();
    for (const i of incidents) {
      const k = byKey.get(i.examKey) ?? { E: 0, D: 0, L: 0 };
      k[i.severity]++;
      byKey.set(i.examKey, k);
    }
    const keys: KeySummary[] = [...byKey.entries()].map(([examKey, c]) => ({ examKey, ...c, total: c.E + c.D + c.L })).sort((a, b) => a.examKey.localeCompare(b.examKey, 'es', { numeric: true }));
    const cov = { total: 0, detected: 0, eventDriven: 0, notApplicable: 0, unsupported: 0 };
    for (const r of this.table.rules) {
      cov.total++;
      if (r.coverage === 'detected') cov.detected++;
      else if (r.coverage === 'event-driven') cov.eventDriven++;
      else if (r.coverage === 'not-applicable') cov.notApplicable++;
      else cov.unsupported++;
    }
    return {
      kind: 'zgz-driving-report',
      schema: 1,
      rulesVersion: this.table.rulesVersion,
      rulesSource: { documentVersion: this.table.source.documentVersion, url: this.table.source.url, transcription: this.table.source.transcription },
      mode: this.mode,
      startedAt: started,
      endedAt: t,
      durationSeconds: Math.round(duration * 10) / 10,
      minimumDurationSeconds: this.table.minDrivingSeconds,
      meetsMinimumDuration: duration >= this.table.minDrivingSeconds,
      verdict: verdictOf(counts, this.table.baremo),
      verdictConfirmedOnly: verdictOf(confirmed, this.table.baremo),
      counts,
      confirmedCounts: confirmed,
      provisionalIncidents: incidents.filter((i) => i.status !== 'confirmed').length,
      coverage: cov,
      baremoTrigger: baremoTrigger(counts, this.table.baremo),
      incidents,
      byKey: keys,
      notEvaluated: notEvaluatedList({ sawLook: this.sawLook, sawIndicator: this.sawIndicator, sawControls: this.sawControls, sawEnvironment: this.sawEnvironment, sawInstallation: this.sawInstallation, unsupported: cov.unsupported, eventDriven: cov.eventDriven }),
      track: this.track.map(([x, y]) => [x, y] as const),
      recommendations: recommendationsFor(incidents, this.rules),
      notice: OFFICIAL_NOTICE,
    };
  }

  private static countsOf(list: readonly Incident[], onlyConfirmed: boolean): Counts {
    const c = { E: 0, D: 0, L: 0 };
    for (const i of list) if (!onlyConfirmed || i.status === 'confirmed') c[i.severity]++;
    return c;
  }

  private raiseAtEnd(id: string, t: number, source: string, evidence: Evidence[]): Incident {
    const rule = this.rules.get(id);
    if (rule === undefined) throw new Error(`Falta desconocida en la tabla ${this.table.rulesVersion}: ${id}`);
    const f = this.last;
    const v = f?.vehicle;
    return {
      id: `inc-end-${id}`, ruleId: rule.id, examKey: rule.examKey, keyLevel: rule.keyLevel, rulesVersion: this.table.rulesVersion, title: rule.title, severity: rule.severity,
      status: rule.status, observability: rule.observability, simTime: t, lastSimTime: t, occurrences: 1,
      position: { x: round1(v?.x ?? 0), y: round1(v?.y ?? 0), z: 0 }, roadContext: { laneId: f?.road?.laneId ?? null, connectionId: f?.road?.connectionId ?? null, limitKmh: f?.road?.limitKmh ?? 0, zone30: f?.road?.zone30 ?? false, control: f?.road?.control ?? null },
      vehicleState: { speedKmh: round1(v?.speedKmh ?? 0), rpm: Math.round(v?.rpm ?? 0), gear: v?.gear ?? 0, clutch: 0, brake: 0, parkingBrake: v?.parkingBrake ?? false, indicators: 'n/d' },
      evidence, source, ...(rule.note !== undefined ? { note: rule.note } : {}),
    };
  }
}
