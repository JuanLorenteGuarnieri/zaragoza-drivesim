import { FixedStepClock } from '../clock.ts';
import { IBIZA_CHASSIS } from '../vehicle/chassis.ts';
import { CoupledVehicle } from '../vehicle/coupled.ts';
import type { CoupledInput } from '../vehicle/coupled.ts';
import { IBIZA_1_0_MPI } from '../vehicle/params.ts';
import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import type { ContactEvent } from '../world/collision.ts';
import { buildLabWorld, LAB_START, LAB_TERRAIN } from '../world/lab-track.ts';
import { DEFAULT_HOST_CONFIG } from './protocol.ts';
import { wallClockMs } from './time.ts';
import type { FromSim, HostConfig, HostFrame, ToSim } from './protocol.ts';
import { SNAP, writeSnapshot } from './snapshot.ts';

/** Entrada neutra: punto muerto, embrague pisado, sin pedales. */
export const NEUTRAL_INPUT: CoupledInput = {
  throttle: 0,
  clutch: 1,
  brake: 0,
  parkingBrake: false,
  gear: 0,
  starter: false,
  gradeRad: 0,
  steerAngle: 0,
  abs: true,
};

const now = wallClockMs;

/**
 * Servicio de simulación PURO (sin DOM ni Worker): reloj de paso fijo + `CoupledVehicle` + mundo. Lo ejecutan igual el
 * `InlineHost` (en el hilo principal) y el worker. Se prueba en Node con la misma lógica que en producción.
 *
 * Por fotograma publica UNA instantánea doble (antes/después del último paso) y no una por paso (ADR-0011): a 120 Hz de física y
 * 60 fps de pantalla son la mitad de mensajes, y el render interpola con `alpha`.
 */
export class SimulationService {
  readonly vehicle: CoupledVehicle;
  readonly config: HostConfig;
  private readonly clock: FixedStepClock;
  private input: CoupledInput = NEUTRAL_INPUT;
  private inputSeq = 0;
  private prev = new Float64Array(SNAP.length);
  private curr = new Float64Array(SNAP.length);

  constructor(config: Partial<HostConfig> = {}) {
    this.config = { ...DEFAULT_HOST_CONFIG, ...config };
    this.clock = new FixedStepClock(1 / this.config.physicsHz, this.config.maxStepsPerFrame);
    this.vehicle = new CoupledVehicle(IBIZA_1_0_MPI, IBIZA_CHASSIS);
    this.applyScenario();
    this.reset(LAB_START.x, LAB_START.y, LAB_START.psi);
  }

  private applyScenario(): void {
    if (this.config.scenario === 'lab-track') {
      this.vehicle.terrain = LAB_TERRAIN;
      this.vehicle.world = buildLabWorld();
    } else {
      this.vehicle.terrain = null;
      this.vehicle.world = null;
    }
  }

  setInput(seq: number, input: CoupledInput): void {
    this.inputSeq = seq;
    this.input = input;
  }

  reset(x: number, y: number, psi: number): void {
    const c = this.vehicle.chassis;
    c.x = x;
    c.y = y;
    c.psi = psi;
    c.u = c.v = c.r = 0;
    c.omega.fill(0);
    this.vehicle.position = 0;
    this.clock.reset();
    writeSnapshot(this.vehicle, this.input.steerAngle, this.curr);
    this.prev.set(this.curr);
  }

  /** Avanza `frameSeconds` de tiempo real: ejecuta los pasos fijos que toquen y devuelve la instantánea doble. */
  tick(frameSeconds: number): HostFrame {
    const steps = this.clock.advance(frameSeconds);
    const engineEvents: PowertrainEvent[] = [];
    const collisions: ContactEvent[] = [];
    const dt = 1 / this.config.physicsHz;
    const t0 = now();
    for (let k = 0; k < steps; k++) {
      this.prev.set(this.curr);
      this.vehicle.step(this.input, dt, this.config.substeps);
      writeSnapshot(this.vehicle, this.input.steerAngle, this.curr);
      for (const e of this.vehicle.drainEvents()) engineEvents.push(e);
      for (const e of this.vehicle.drainCollisions()) collisions.push(e);
    }
    const micros = steps > 0 ? ((now() - t0) * 1000) / steps : 0;
    return {
      prev: this.prev.slice(),
      curr: this.curr.slice(),
      alpha: this.clock.alpha,
      steps,
      engineEvents,
      collisions,
      droppedSeconds: this.clock.droppedSeconds,
      stepMicros: micros,
    };
  }

  /** Procesa un mensaje del protocolo y devuelve las respuestas (el worker solo hace de transporte). */
  handle(msg: ToSim): FromSim[] {
    try {
      switch (msg.type) {
        case 'init':
          return [{ type: 'ready' }];
        case 'input':
          this.setInput(msg.seq, msg.input);
          return [];
        case 'reset':
          this.reset(msg.x, msg.y, msg.psi);
          return [];
        case 'tick':
          return [{ type: 'frame', tickSeq: msg.seq, inputSeq: this.inputSeq, frame: this.tick(msg.dt) }];
      }
    } catch (e) {
      return [{ type: 'error', message: e instanceof Error ? e.message : String(e) }];
    }
  }
}
