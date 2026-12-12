import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import type { CoupledInput } from '../vehicle/coupled.ts';
import type { ContactEvent } from '../world/collision.ts';
import { DEFAULT_HOST_CONFIG } from './protocol.ts';
import type { FromSim, HostConfig, HostFrame, ToSim } from './protocol.ts';
import { SimulationService } from './service.ts';
import { wallClockMs } from './time.ts';
import { interpolateSnapshots, SNAP } from './snapshot.ts';

/**
 * `SimulationHost`: la interfaz que ve el render/UI (ADR-0004 enmendado, ADR-0011). Dos implementaciones intercambiables:
 *  · `InlineHost`: ejecuta el servicio en el hilo principal (latencia 0; el coche del jugador mientras el mundo sea barato);
 *  · `WorkerHost`: el servicio vive en un Worker; se le envía una orden `tick` por fotograma de pantalla, con CONTRAPRESIÓN
 *    (un solo tick en vuelo; el tiempo de los fotogramas intermedios se acumula y se envía junto).
 */
export interface HostStats {
  readonly mode: 'inline' | 'worker';
  framesReceived: number;
  /** Ticks que no se enviaron porque había uno en vuelo (su tiempo se sumó al siguiente). */
  ticksCoalesced: number;
  /** Media móvil del viaje de ida y vuelta de un tick (ms); 0 en inline. */
  roundTripMs: number;
  /** Microsegundos por paso de física del último fotograma. */
  stepMicros: number;
}

export interface SimulationHost {
  readonly mode: 'inline' | 'worker';
  readonly stats: HostStats;
  setInput(input: CoupledInput): void;
  /** Avanza `frameSeconds` de tiempo real. */
  tick(frameSeconds: number): void;
  reset(x: number, y: number, psi: number): void;
  /** Último fotograma recibido, o `null` si todavía no hay. */
  latest(): HostFrame | null;
  /** Instantánea interpolada lista para dibujar (o `null` si aún no hay fotograma). */
  interpolated(out?: Float64Array): Float64Array | null;
  /** Eventos acumulados desde la última llamada. */
  drainEvents(): { engine: PowertrainEvent[]; collisions: ContactEvent[] };
  dispose(): void;
}

abstract class BaseHost {
  protected frame: HostFrame | null = null;
  protected engineEvents: PowertrainEvent[] = [];
  protected collisionEvents: ContactEvent[] = [];
  private readonly scratch = new Float64Array(SNAP.length);

  protected accept(frame: HostFrame): void {
    this.frame = frame;
    for (const e of frame.engineEvents) this.engineEvents.push(e);
    for (const e of frame.collisions) this.collisionEvents.push(e);
  }

  latest(): HostFrame | null {
    return this.frame;
  }

  interpolated(out: Float64Array = this.scratch): Float64Array | null {
    const f = this.frame;
    if (f === null) return null;
    return interpolateSnapshots(f.prev, f.curr, f.alpha, out);
  }

  drainEvents(): { engine: PowertrainEvent[]; collisions: ContactEvent[] } {
    const out = { engine: this.engineEvents, collisions: this.collisionEvents };
    this.engineEvents = [];
    this.collisionEvents = [];
    return out;
  }
}

export class InlineHost extends BaseHost implements SimulationHost {
  readonly mode = 'inline' as const;
  readonly stats: HostStats = { mode: 'inline', framesReceived: 0, ticksCoalesced: 0, roundTripMs: 0, stepMicros: 0 };
  readonly service: SimulationService;
  private seq = 0;

  constructor(config: Partial<HostConfig> = {}) {
    super();
    this.service = new SimulationService(config);
    // Fotograma inicial para que el render tenga algo que dibujar antes del primer tick
    this.accept(this.service.tick(0));
  }

  setInput(input: CoupledInput): void {
    this.service.setInput(++this.seq, input);
  }

  tick(frameSeconds: number): void {
    const frame = this.service.tick(frameSeconds);
    this.stats.framesReceived++;
    this.stats.stepMicros = frame.stepMicros;
    this.accept(frame);
  }

  reset(x: number, y: number, psi: number): void {
    this.service.reset(x, y, psi);
    this.accept(this.service.tick(0));
  }

  dispose(): void {
    /* nada que liberar */
  }
}

/** Lo mínimo que se necesita de un Worker (el real o uno falso en las pruebas). */
export interface WorkerLike {
  postMessage(message: ToSim, transfer?: ArrayBuffer[]): void;
  onmessage: ((event: { data: FromSim }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}

const MAX_PENDING_SECONDS = 0.25;

export class WorkerHost extends BaseHost implements SimulationHost {
  readonly mode = 'worker' as const;
  readonly stats: HostStats = { mode: 'worker', framesReceived: 0, ticksCoalesced: 0, roundTripMs: 0, stepMicros: 0 };
  /** Último error del worker (mensaje), si lo hubo. */
  lastError: string | null = null;
  private readonly worker: WorkerLike;
  private ready = false;
  private outstanding = false;
  private pendingDt = 0;
  private tickSeq = 0;
  private inputSeq = 0;
  private sentAt = 0;
  private readonly now: () => number;
  private queuedInput: CoupledInput | null = null;

  constructor(worker: WorkerLike, config: Partial<HostConfig> = {}, now: () => number = wallClockMs) {
    super();
    this.worker = worker;
    this.now = now;
    worker.onmessage = (ev) => this.onMessage(ev.data);
    worker.onerror = (ev) => {
      this.lastError = ev.message ?? 'error del worker';
    };
    worker.postMessage({ type: 'init', config: { ...DEFAULT_HOST_CONFIG, ...config } });
  }

  private onMessage(msg: FromSim): void {
    switch (msg.type) {
      case 'ready':
        this.ready = true;
        if (this.queuedInput !== null) {
          this.worker.postMessage({ type: 'input', seq: ++this.inputSeq, input: this.queuedInput });
          this.queuedInput = null;
        }
        return;
      case 'frame': {
        this.outstanding = false;
        const rtt = this.now() - this.sentAt;
        this.stats.roundTripMs = this.stats.roundTripMs === 0 ? rtt : this.stats.roundTripMs * 0.9 + rtt * 0.1;
        this.stats.framesReceived++;
        this.stats.stepMicros = msg.frame.stepMicros;
        this.accept(msg.frame);
        return;
      }
      case 'error':
        this.lastError = msg.message;
        this.outstanding = false;
        return;
    }
  }

  setInput(input: CoupledInput): void {
    if (!this.ready) {
      this.queuedInput = input; // el worker aún no ha contestado `ready`: se envía al llegar
      return;
    }
    this.worker.postMessage({ type: 'input', seq: ++this.inputSeq, input });
  }

  tick(frameSeconds: number): void {
    this.pendingDt = Math.min(this.pendingDt + Math.max(frameSeconds, 0), MAX_PENDING_SECONDS);
    if (!this.ready || this.outstanding) {
      if (this.ready) this.stats.ticksCoalesced++;
      return;
    }
    const dt = this.pendingDt;
    this.pendingDt = 0;
    this.outstanding = true; // antes de enviar: una respuesta síncrona (pruebas) no debe quedar pisada
    this.sentAt = this.now();
    this.worker.postMessage({ type: 'tick', seq: ++this.tickSeq, dt });
  }

  reset(x: number, y: number, psi: number): void {
    this.worker.postMessage({ type: 'reset', x, y, psi });
  }

  dispose(): void {
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
  }
}
