import type { PowertrainInput } from '../vehicle/powertrain.ts';

/**
 * Modelo del conductor: traduce controles crudos (teclas y deslizadores) en pedales con inercia
 * y aplica las reglas de cambio de marcha y las ayudas opcionales. Es la antesala del `InputFrame`
 * normalizado de docs/ARCHITECTURE.md §2.1. Sin DOM: recibe estados, no eventos.
 */

export interface DriverControls {
  readonly throttleKey: boolean;
  readonly brakeKey: boolean;
  readonly clutchKey: boolean;
  /** 0..1 si el usuario arrastra el deslizador de ese pedal; null si no. Tiene prioridad sobre la tecla. */
  readonly throttleAnalog: number | null;
  readonly brakeAnalog: number | null;
  readonly clutchAnalog: number | null;
  readonly starter: boolean;
}

export interface DriverSettings {
  /** Segundos que tarda el pedal en subir de 1 a 0 al soltar la tecla de embrague. */
  readonly clutchReleaseSeconds: number;
  /** Rechazar cambios de marcha si el embrague no está pisado. */
  readonly requireClutchToShift: boolean;
  /** Pisa el embrague automáticamente si las rpm caen cerca del calado. */
  readonly antiStall: boolean;
}

export const DEFAULT_DRIVER_SETTINGS: DriverSettings = {
  clutchReleaseSeconds: 1.5,
  requireClutchToShift: true,
  antiStall: false,
};

export const NO_CONTROLS: DriverControls = {
  throttleKey: false,
  brakeKey: false,
  clutchKey: false,
  throttleAnalog: null,
  brakeAnalog: null,
  clutchAnalog: null,
  starter: false,
};

export type ShiftResult = 'ok' | 'needs-clutch' | 'reverse-while-moving';

/** Velocidades (1/s) con que sube/baja cada pedal al usar teclas. */
export const PEDAL_RATES = {
  throttleRise: 3.5,
  throttleFall: 6,
  brakeRise: 4,
  brakeFall: 8,
  clutchPress: 6,
} as const;

/** Pedal mínimo para considerar el embrague "pisado" al cambiar de marcha. */
export const SHIFT_CLUTCH_THRESHOLD = 0.7;
/** Por debajo de estas rpm la ayuda anticalado empieza a pisar el embrague. */
export const ANTI_STALL_RPM = 750;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

function ramp(value: number, dt: number, key: boolean, analog: number | null, rise: number, fall: number): number {
  if (analog !== null) return clamp01(analog);
  if (key) return Math.min(1, value + rise * dt);
  return Math.max(0, value - fall * dt);
}

export class DriverModel {
  throttle = 0;
  brake = 0;
  /** Posición del pedal del usuario (1 = a fondo). Empieza pisado, como al sentarse al volante. */
  clutch = 1;
  gear = 0;
  parkingBrake = false;
  starter = false;
  /** 0..1: cuánto está pisando la ayuda anticalado. */
  antiStallAssist = 0;

  update(dt: number, controls: DriverControls, settings: DriverSettings, engineRpm: number, engineRunning: boolean): void {
    this.throttle = ramp(this.throttle, dt, controls.throttleKey, controls.throttleAnalog, PEDAL_RATES.throttleRise, PEDAL_RATES.throttleFall);
    this.brake = ramp(this.brake, dt, controls.brakeKey, controls.brakeAnalog, PEDAL_RATES.brakeRise, PEDAL_RATES.brakeFall);
    const release = 1 / Math.max(0.2, settings.clutchReleaseSeconds);
    this.clutch = ramp(this.clutch, dt, controls.clutchKey, controls.clutchAnalog, PEDAL_RATES.clutchPress, release);
    this.starter = controls.starter;

    const needsHelp = settings.antiStall && engineRunning && this.gear !== 0 && engineRpm < ANTI_STALL_RPM;
    this.antiStallAssist = needsHelp ? Math.min(1, this.antiStallAssist + 25 * dt) : Math.max(0, this.antiStallAssist - 1.5 * dt);
  }

  /** Intenta engranar `target` (-1 = marcha atrás, 0 = punto muerto, 1..5). */
  requestGear(target: number, speedMs: number, settings: DriverSettings): ShiftResult {
    if (target === this.gear) return 'ok';
    if (target === 0) {
      this.gear = 0;
      return 'ok';
    }
    if (settings.requireClutchToShift && this.clutch < SHIFT_CLUTCH_THRESHOLD) return 'needs-clutch';
    if (target === -1 && Math.abs(speedMs) > 0.5) return 'reverse-while-moving';
    this.gear = target;
    return 'ok';
  }

  toggleParkingBrake(): void {
    this.parkingBrake = !this.parkingBrake;
  }

  /** Entrada para el tren motriz: el embrague efectivo es el mayor entre el del usuario y el de la ayuda. */
  toInput(gradeRad: number): PowertrainInput {
    return {
      throttle: this.throttle,
      brake: this.brake,
      clutch: Math.max(this.clutch, this.antiStallAssist),
      gear: this.gear,
      parkingBrake: this.parkingBrake,
      starter: this.starter,
      gradeRad,
    };
  }
}
