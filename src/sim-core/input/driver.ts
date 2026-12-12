import type { CoupledInput } from '../vehicle/coupled.ts';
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
  /** Dirección por teclas (izquierda / derecha). Si ambas están pulsadas se anulan. */
  readonly steerLeftKey: boolean;
  readonly steerRightKey: boolean;
  /** −1..1 (positivo = izquierda) si el usuario arrastra el deslizador/volante; null si no. Tiene prioridad sobre las teclas. */
  readonly steerAnalog: number | null;
}

export interface DriverSettings {
  /** Segundos que tardaría el pedal en subir de 1 a 0 FUERA de la zona de contacto al soltar la tecla de embrague. */
  readonly clutchReleaseSeconds: number;
  /** Segundos que tarda el pedal en recorrer la zona de contacto al soltar la tecla (un conductor real pasa despacio por ella). */
  readonly clutchBiteSeconds: number;
  /** Ayuda de arranque de la centralita (sube el régimen al despegar). */
  readonly takeOffAssist: boolean;
  /** Rechazar cambios de marcha si el embrague no está pisado. */
  readonly requireClutchToShift: boolean;
  /** Pisa el embrague automáticamente si las rpm caen cerca del calado. */
  readonly antiStall: boolean;
  /** ABS activo (por defecto sí: con teclado el pedal es digital y el coche real lo lleva). */
  readonly abs?: boolean;
}

export const DEFAULT_DRIVER_SETTINGS: DriverSettings = {
  clutchReleaseSeconds: 1,
  clutchBiteSeconds: 2.5,
  takeOffAssist: true,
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
  steerLeftKey: false,
  steerRightKey: false,
  steerAnalog: null,
};

export type ShiftResult = 'ok' | 'needs-clutch' | 'reverse-while-moving';

/** Velocidades (1/s) con que sube/baja cada pedal al usar teclas. */
export const PEDAL_RATES = {
  throttleRise: 3.5,
  throttleFall: 6,
  brakeRise: 4,
  brakeFall: 8,
  clutchPress: 6,
  /** Volante con teclas (unidades de volante por segundo, 1 = tope): sube hacia el tope y vuelve al centro; se ralentiza con la velocidad. */
  steerRise: 2.4,
  steerReturn: 4,
} as const;

/** Ángulo máximo de las ruedas delanteras (rad) a velocidad cero y cómo cae con la velocidad: δmax = 0,55 / (1 + (v/9)²). */
export const STEER_MAX_ANGLE = 0.55;
export const STEER_SPEED_SCALE = 9;
export const steerLimit = (speedMs: number): number => STEER_MAX_ANGLE / (1 + (speedMs / STEER_SPEED_SCALE) ** 2);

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

/** Rango del pedal (0 = suelto, 1 = pisado) en el que el embrague transmite par parcial. */
export interface ClutchBiteRange {
  readonly from: number;
  readonly to: number;
}
export const DEFAULT_BITE_RANGE: ClutchBiteRange = { from: 0.35, to: 0.75 };

export class DriverModel {
  readonly bite: ClutchBiteRange;
  constructor(bite: ClutchBiteRange = DEFAULT_BITE_RANGE) {
    this.bite = bite;
  }

  throttle = 0;
  brake = 0;
  /** Posición del pedal del usuario (1 = a fondo). Empieza pisado, como al sentarse al volante. */
  clutch = 1;
  gear = 0;
  parkingBrake = false;
  starter = false;
  /** 0..1: cuánto está pisando la ayuda anticalado. */
  antiStallAssist = 0;
  /** Volante −1..1 (positivo = izquierda). */
  steer = 0;
  /** Ángulo de las ruedas delanteras (rad) con la autoridad de dirección de la última velocidad. */
  steerAngle = 0;

  update(dt: number, controls: DriverControls, settings: DriverSettings, engineRpm: number, engineRunning: boolean, speedMs = 0): void {
    this.throttle = ramp(this.throttle, dt, controls.throttleKey, controls.throttleAnalog, PEDAL_RATES.throttleRise, PEDAL_RATES.throttleFall);
    this.brake = ramp(this.brake, dt, controls.brakeKey, controls.brakeAnalog, PEDAL_RATES.brakeRise, PEDAL_RATES.brakeFall);
    // Al soltar con tecla: rápido fuera del contacto y despacio por la zona de contacto, como hace un conductor.
    const inBite = this.clutch > this.bite.from && this.clutch <= this.bite.to;
    const release = inBite
      ? (this.bite.to - this.bite.from) / Math.max(0.3, settings.clutchBiteSeconds)
      : 1 / Math.max(0.2, settings.clutchReleaseSeconds);
    this.clutch = ramp(this.clutch, dt, controls.clutchKey, controls.clutchAnalog, PEDAL_RATES.clutchPress, release);
    this.starter = controls.starter;

    // Dirección: con el analógico manda él; con teclas, el volante sube hacia el tope (más despacio cuanto más deprisa se va) y vuelve
    // al centro al soltar; la autoridad de las ruedas cae con la velocidad para no poder dar un volantazo a 100 km/h.
    const speed = Math.abs(speedMs);
    if (controls.steerAnalog !== null) {
      this.steer = Math.max(-1, Math.min(1, controls.steerAnalog));
    } else {
      const target = (controls.steerLeftKey ? 1 : 0) - (controls.steerRightKey ? 1 : 0);
      if (target === 0) {
        const back = PEDAL_RATES.steerReturn * dt;
        this.steer = Math.abs(this.steer) <= back ? 0 : this.steer - Math.sign(this.steer) * back;
      } else {
        const rate = (PEDAL_RATES.steerRise * dt) / (1 + speed / 15);
        this.steer = Math.max(-1, Math.min(1, this.steer + Math.sign(target - this.steer) * Math.min(rate, Math.abs(target - this.steer))));
      }
    }
    this.steerAngle = this.steer * steerLimit(speed);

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
  toInput(gradeRad: number, takeOffAssist = true): PowertrainInput {
    return {
      takeOffAssist,
      throttle: this.throttle,
      brake: this.brake,
      clutch: Math.max(this.clutch, this.antiStallAssist),
      gear: this.gear,
      parkingBrake: this.parkingBrake,
      starter: this.starter,
      gradeRad,
    };
  }

  /** Entrada completa para el vehículo acoplado: tren motriz + dirección + ABS. */
  toCoupledInput(gradeRad: number, takeOffAssist = true, abs = true): CoupledInput {
    return { ...this.toInput(gradeRad, takeOffAssist), steerAngle: this.steerAngle, abs };
  }
}
