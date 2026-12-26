import type { RoadNetwork } from '../sim-core/road/network.ts';
import type { ExamReport, ExaminerEvent, Incident } from '../sim-core/index.ts';
import type { ExamEndReason } from '../storage/schema.ts';
import type { ExamRouteSpec } from './exam-route.ts';
import { VirtualExaminer } from './examiner.ts';
import type { ExaminerMessage, ExaminerObs, ExaminerOut, ExaminerPhase, ExamOptions } from './examiner.ts';
import { gradeChecks, pickChecks } from './prechecks.ts';
import type { PreCheck } from './prechecks.ts';
import type { SpeechOutput } from './speech.ts';

/** Lo que el controlador necesita del simulador. Lo implementan `LabSession` (UI) y el arnés de pruebas. */
export interface ExamHost {
  observation(): ExaminerObs | null;
  incidents(): readonly Incident[];
  queueExaminerEvents(events: readonly ExaminerEvent[]): void;
  /** Empieza (o reinicia) la evaluación en modo examen, a cero. */
  beginEvaluation(): void;
  finishReport(): ExamReport | null;
  simTime(): number;
  distanceM(): number;
}

export interface ExamResult {
  readonly routeId: string;
  readonly endReason: ExamEndReason;
  readonly completedRoute: boolean;
  readonly report: ExamReport;
  readonly durationSeconds: number;
  readonly distanceM: number;
  readonly startedAt: string;
  readonly seed: number;
}

export interface ExamDeps {
  readonly speech: SpeechOutput;
  readonly now?: () => Date;
  readonly seed: number;
  readonly options?: ExamOptions;
  readonly onMessage?: (m: ExaminerMessage) => void;
}

/** Orquesta un examen: comprobaciones previas → conducción con examinador → informe. Sin React ni DOM. */
export class ExamController {
  readonly examiner: VirtualExaminer;
  readonly checks: PreCheck[];
  private readonly now: () => Date;
  private startedAt = '';
  private startDist = 0;
  private startSim = 0;
  private resultValue: ExamResult | null = null;
  failedChecks = 0;

  constructor(private readonly host: ExamHost, net: RoadNetwork, readonly spec: ExamRouteSpec, private readonly deps: ExamDeps) {
    this.examiner = new VirtualExaminer(net, spec, deps.options);
    this.checks = pickChecks(deps.seed);
    this.now = deps.now ?? (() => new Date());
  }

  get phase(): ExaminerPhase {
    return this.examiner.phase;
  }
  get messages(): readonly ExaminerMessage[] {
    return this.examiner.messages;
  }
  result(): ExamResult | null {
    return this.resultValue;
  }

  private emit(out: ExaminerOut): void {
    if (out.events.length > 0) this.host.queueExaminerEvents(out.events);
    for (const m of out.messages) {
      this.deps.onMessage?.(m);
      if (m.kind !== 'info' || this.examiner.phase === 'briefing') this.deps.speech.speak(m.text);
    }
    if (out.ended) this.finalize();
  }

  begin(): void {
    this.emit(this.examiner.start(this.host.simTime()));
  }

  /** `answers[i]` = opción elegida para `checks[i]` (null = sin contestar). */
  submitChecks(answers: readonly (number | null)[]): void {
    if (this.examiner.phase !== 'briefing') return;
    this.failedChecks = gradeChecks(this.checks, answers).length;
    this.host.beginEvaluation();
    this.startedAt = this.now().toISOString();
    this.startDist = this.host.distanceM();
    this.startSim = this.host.simTime();
    this.emit(this.examiner.beginDriving(this.host.simTime(), this.failedChecks));
  }

  /** Llamar en cada fotograma (o a ≥ 5 Hz). */
  tick(): void {
    if (this.examiner.phase !== 'driving' && this.examiner.phase !== 'finishing') return;
    const obs = this.host.observation();
    if (obs === null) return;
    this.emit(this.examiner.update(obs, this.host.incidents()));
  }

  abort(): void {
    if (this.examiner.phase === 'idle') return;
    if (this.examiner.phase === 'briefing') {
      this.host.beginEvaluation();
      this.startedAt = this.now().toISOString();
      this.startSim = this.host.simTime();
      this.startDist = this.host.distanceM();
    }
    this.emit(this.examiner.abort(this.host.simTime()));
  }

  private finalize(): void {
    if (this.resultValue !== null || this.examiner.end === null) return;
    const report = this.host.finishReport();
    if (report === null) return;
    this.deps.speech.cancel();
    this.resultValue = {
      routeId: this.spec.id,
      endReason: this.examiner.end.reason,
      completedRoute: this.examiner.end.completedRoute,
      report,
      durationSeconds: Math.round((this.host.simTime() - this.startSim) * 10) / 10,
      distanceM: Math.round(this.host.distanceM() - this.startDist),
      startedAt: this.startedAt,
      seed: this.deps.seed,
    };
  }
}
