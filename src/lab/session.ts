import {
  COMPACT_GENERIC,
  DriverModel,
  FixedStepClock,
  Powertrain,
  RPM_PER_RAD,
} from '../sim-core/index.ts';
import type { DriverControls, DriverSettings, PowertrainEvent, ShiftResult } from '../sim-core/index.ts';

/** Banco de pruebas de conducción (S-06): sesión sin DOM, probada en Node. La UI vive en LabPage.tsx. */

export interface LabConfig {
  readonly physicsHz: number;
  readonly substeps: number;
}
export const DEFAULT_LAB_CONFIG: LabConfig = { physicsHz: 120, substeps: 4 };

export interface LabSettings extends DriverSettings {
  /** Pendiente de la calzada en %, positiva = cuesta arriba. */
  readonly gradePercent: number;
}

export interface LabLogEntry {
  readonly t: number;
  readonly level: 'info' | 'warn' | 'error';
  readonly text: string;
}

export interface HudSnapshot {
  readonly time: number;
  readonly rpm: number;
  readonly speedKmh: number;
  readonly gear: number;
  readonly gearLabel: string;
  readonly throttle: number;
  readonly brake: number;
  readonly clutch: number;
  readonly clutchEffective: number;
  readonly parkingBrake: boolean;
  readonly running: boolean;
  readonly locked: boolean;
  readonly revLimiting: boolean;
  readonly slipRpm: number;
  readonly clutchTorque: number;
  readonly antiStallActive: boolean;
  readonly position: number;
  readonly rollbackM: number;
  readonly stalls: number;
  readonly starts: number;
  readonly hint: string | null;
  readonly log: readonly LabLogEntry[];
  /** Rango de pedal (0 = suelto, 1 = pisado) donde el embrague transmite par parcial. */
  readonly clutchBite: { readonly from: number; readonly to: number };
}

export interface LabSummary {
  readonly lab: 'zgz-powertrain-lab';
  readonly version: 1;
  readonly physicsHz: number;
  readonly substeps: number;
  readonly settings: LabSettings;
  readonly session: {
    readonly seconds: number;
    readonly stalls: number;
    readonly starts: number;
    readonly maxRpm: number;
    readonly maxSpeedKmh: number;
    readonly rollbackM: number;
    readonly rejectedShifts: number;
    readonly clutchSlipSeconds: number;
    readonly revLimiterHits: number;
    readonly distanceM: number;
  };
  readonly perf: {
    readonly frames: number;
    readonly avgStepMicros: number;
    readonly maxStepMicros: number;
    readonly frameP50Ms: number;
    readonly frameP95Ms: number;
    readonly frameMaxMs: number;
    readonly droppedSimSeconds: number;
  };
}

const FRAME_RING = 900;
const LOG_LIMIT = 60;
const round = (x: number, digits = 3): number => Math.round(x * 10 ** digits) / 10 ** digits;

export const GEAR_LABEL = (gear: number): string => (gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear));

export class LabSession {
  readonly config: LabConfig;
  readonly driver = new DriverModel();
  powertrain: Powertrain;
  private clock: FixedStepClock;
  private readonly now: () => number;
  private log: LabLogEntry[] = [];
  private lastStallAt = -Infinity;

  // Métricas
  private stalls = 0;
  private starts = 0;
  private maxRpm = 0;
  private maxSpeedKmh = 0;
  private rollbackM = 0;
  private rejectedShifts = 0;
  private slipSeconds = 0;
  private revLimiterHits = 0;
  private stepMicrosSum = 0;
  private stepMicrosMax = 0;
  private stepCount = 0;
  private frameMs = new Float64Array(FRAME_RING);
  private frameCount = 0;
  private lastSettings: LabSettings = { clutchReleaseSeconds: 1.5, requireClutchToShift: true, antiStall: false, gradePercent: 0 };
  private lastControls: DriverControls | null = null;

  constructor(options: { now?: () => number; engineRunning?: boolean; config?: LabConfig } = {}) {
    this.config = options.config ?? DEFAULT_LAB_CONFIG;
    this.now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.clock = new FixedStepClock(1 / this.config.physicsHz);
    this.powertrain = this.createPowertrain(options.engineRunning ?? true);
    this.addLog('info', options.engineRunning === false ? 'Sesión nueva: motor parado.' : 'Sesión nueva: motor al ralentí en punto muerto.');
  }

  private createPowertrain(engineRunning: boolean): Powertrain {
    return engineRunning ? new Powertrain(COMPACT_GENERIC) : new Powertrain(COMPACT_GENERIC, { running: false, engineOmega: 0 });
  }

  /** Reinicia la sesión (coche parado en punto muerto, métricas a cero). */
  reset(engineRunning: boolean): void {
    this.powertrain = this.createPowertrain(engineRunning);
    this.driver.throttle = 0;
    this.driver.brake = 0;
    this.driver.clutch = 1;
    this.driver.gear = 0;
    this.driver.parkingBrake = false;
    this.driver.starter = false;
    this.driver.antiStallAssist = 0;
    this.clock = new FixedStepClock(1 / this.config.physicsHz);
    this.log = [];
    this.lastStallAt = -Infinity;
    this.stalls = this.starts = this.rejectedShifts = this.revLimiterHits = this.stepCount = this.frameCount = 0;
    this.maxRpm = this.maxSpeedKmh = this.rollbackM = this.slipSeconds = this.stepMicrosSum = this.stepMicrosMax = 0;
    this.addLog('info', engineRunning ? 'Sesión reiniciada: motor al ralentí.' : 'Sesión reiniciada: motor parado.');
  }

  private addLog(level: LabLogEntry['level'], text: string): void {
    this.log.push({ t: this.powertrain.state.time, level, text });
    if (this.log.length > LOG_LIMIT) this.log.shift();
  }

  private handleEvent(e: PowertrainEvent): void {
    if (e.type === 'ENGINE_STALL') {
      this.stalls++;
      this.lastStallAt = e.t;
      this.addLog('error', '¡Calado! El motor se ha parado.');
    } else if (e.type === 'ENGINE_START') {
      this.starts++;
      this.addLog('info', 'Motor en marcha.');
    } else if (e.type === 'REV_LIMIT') {
      this.revLimiterHits++;
      this.addLog('warn', 'Limitador de régimen.');
    }
  }

  /** Avanza la sesión un fotograma de `frameSeconds` con los controles y ajustes actuales. */
  frame(frameSeconds: number, controls: DriverControls, settings: LabSettings): void {
    this.lastSettings = settings;
    this.lastControls = controls;
    this.frameMs[this.frameCount % FRAME_RING] = frameSeconds * 1000;
    this.frameCount++;

    const steps = this.clock.advance(frameSeconds);
    const dt = this.clock.stepSeconds;
    const grade = Math.atan(settings.gradePercent / 100);
    const pt = this.powertrain;
    for (let k = 0; k < steps; k++) {
      this.driver.update(dt, controls, settings, pt.rpm, pt.state.running);
      const t0 = this.now();
      const before = pt.state.position;
      pt.step(this.driver.toInput(grade), dt, this.config.substeps);
      const micros = (this.now() - t0) * 1000;
      this.stepMicrosSum += micros;
      this.stepMicrosMax = Math.max(this.stepMicrosMax, micros);
      this.stepCount++;

      for (const e of pt.drainEvents()) this.handleEvent(e);
      const dx = pt.state.position - before;
      if (dx < 0 && this.driver.gear !== -1) this.rollbackM += -dx;
      if (!pt.state.clutchLocked && this.driver.gear !== 0 && Math.abs(pt.state.clutchTorque) > 5) this.slipSeconds += dt;
      this.maxRpm = Math.max(this.maxRpm, pt.rpm);
      this.maxSpeedKmh = Math.max(this.maxSpeedKmh, pt.speedKmh);
    }
  }

  requestGear(target: number): ShiftResult {
    const previous = this.driver.gear;
    const result = this.driver.requestGear(target, this.powertrain.state.speed, this.lastSettings);
    if (result === 'ok') {
      if (target !== previous) this.addLog('info', `Marcha ${GEAR_LABEL(target)} seleccionada.`);
    } else {
      this.rejectedShifts++;
      this.addLog('warn', result === 'needs-clutch' ? 'Cambio rechazado: pisa el embrague a fondo.' : 'Marcha atrás rechazada: el coche aún se mueve.');
    }
    return result;
  }

  /** Cambio secuencial: sube o baja una marcha. Bajar desde 1.ª llega a punto muerto; la R solo con la tecla R. */
  shiftSequential(direction: 1 | -1): ShiftResult {
    const g = this.driver.gear;
    const target = direction === 1 ? (g < 0 ? 0 : Math.min(5, g + 1)) : Math.max(0, g - 1);
    return this.requestGear(target);
  }

  toggleParkingBrake(): void {
    this.driver.toggleParkingBrake();
    this.addLog('info', this.driver.parkingBrake ? 'Freno de mano puesto.' : 'Freno de mano quitado.');
  }

  private hint(): string | null {
    const s = this.powertrain.state;
    if (!s.running) {
      return this.driver.gear === 0
        ? 'Motor parado. Mantén Intro para arrancar.'
        : 'Motor parado. Pisa el embrague (Shift) o pon punto muerto (N) y mantén Intro para arrancar.';
    }
    if (s.time - this.lastStallAt < 3) return null;
    if (this.driver.gear === 0 && s.speed < 0.2) return 'Punto muerto. Pisa el embrague (Shift) y pulsa 1 para engranar la primera.';
    return null;
  }

  snapshot(): HudSnapshot {
    const pt = this.powertrain;
    const s = pt.state;
    const i = pt.overallRatio(this.driver.gear);
    const transRpm = i === 0 ? 0 : ((s.speed * i) / COMPACT_GENERIC.vehicle.wheelRadius) * RPM_PER_RAD;
    const { touchPoint, fullPoint } = COMPACT_GENERIC.clutch;
    const input = this.driver.toInput(0);
    return {
      time: s.time,
      rpm: pt.rpm,
      speedKmh: pt.speedKmh,
      gear: this.driver.gear,
      gearLabel: GEAR_LABEL(this.driver.gear),
      throttle: this.driver.throttle,
      brake: this.driver.brake,
      clutch: this.driver.clutch,
      clutchEffective: input.clutch,
      parkingBrake: this.driver.parkingBrake,
      running: s.running,
      locked: s.clutchLocked,
      revLimiting: s.revLimiting,
      slipRpm: i === 0 ? 0 : pt.rpm - transRpm,
      clutchTorque: s.clutchTorque,
      antiStallActive: this.driver.antiStallAssist > 0.05,
      position: s.position,
      rollbackM: this.rollbackM,
      stalls: this.stalls,
      starts: this.starts,
      hint: this.hint(),
      log: this.log.slice(-8),
      clutchBite: { from: 1 - fullPoint, to: 1 - touchPoint },
    };
  }

  private percentile(sorted: Float64Array, p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
    return sorted[idx] ?? 0;
  }

  summary(): LabSummary {
    const n = Math.min(this.frameCount, FRAME_RING);
    const sorted = this.frameMs.slice(0, n).sort();
    const s = this.powertrain.state;
    return {
      lab: 'zgz-powertrain-lab',
      version: 1,
      physicsHz: this.config.physicsHz,
      substeps: this.config.substeps,
      settings: this.lastSettings,
      session: {
        seconds: round(s.time, 1),
        stalls: this.stalls,
        starts: this.starts,
        maxRpm: Math.round(this.maxRpm),
        maxSpeedKmh: round(this.maxSpeedKmh, 1),
        rollbackM: round(this.rollbackM, 2),
        rejectedShifts: this.rejectedShifts,
        clutchSlipSeconds: round(this.slipSeconds, 1),
        revLimiterHits: this.revLimiterHits,
        distanceM: round(s.position, 1),
      },
      perf: {
        frames: this.frameCount,
        avgStepMicros: round(this.stepCount === 0 ? 0 : this.stepMicrosSum / this.stepCount, 2),
        maxStepMicros: round(this.stepMicrosMax, 1),
        frameP50Ms: round(this.percentile(sorted, 0.5), 2),
        frameP95Ms: round(this.percentile(sorted, 0.95), 2),
        frameMaxMs: round(n === 0 ? 0 : (sorted[n - 1] ?? 0), 2),
        droppedSimSeconds: round(this.clock.droppedSeconds, 3),
      },
    };
  }
}
