/**
 * Parámetros del tren motriz y del vehículo (S-06, docs/modules/vehicle-physics.md).
 * Los valores de COMPACT_GENERIC son **de referencia** para un compacto genérico de gasolina
 * (~65 kW); no corresponden a un modelo comercial ni están calibrados todavía.
 */

/** Tabla (rpm, N·m) ordenada por rpm creciente. */
export type TorqueCurve = readonly (readonly [rpm: number, torque: number])[];

export interface EngineParams {
  /** Par a plena carga (neto) frente a rpm. */
  readonly torqueCurve: TorqueCurve;
  /** Par de arrastre con acelerador cerrado: c0·tanh(ω/5) + c1·ω  (N·m, ω en rad/s). */
  readonly dragC0: number;
  readonly dragC1: number;
  /** Inercia del cigüeñal + volante (kg·m²). */
  readonly inertia: number;
  readonly idleRpm: number;
  readonly stallRpm: number;
  readonly limiterRpm: number;
  /** Autoridad máxima del controlador de ralentí, como fracción de acelerador. */
  readonly idleMaxThrottle: number;
  readonly idleKp: number;
  readonly idleKi: number;
  readonly starterTime: number; // s de arranque hasta que el motor se pone en marcha
  readonly starterRpm: number;
  readonly starterTorque: number;
}

export interface ClutchParams {
  /** Par máximo transmisible con el embrague totalmente acoplado (N·m). */
  readonly maxTorque: number;
  /** Acoplamiento (0 = pedal a fondo, 1 = suelto) en el que empieza a transmitir. */
  readonly touchPoint: number;
  /** Acoplamiento a partir del cual transmite el par máximo. */
  readonly fullPoint: number;
}

export interface GearboxParams {
  /** Relaciones de 1.ª en adelante (índice 0 = 1.ª). */
  readonly ratios: readonly number[];
  readonly reverse: number;
  readonly finalDrive: number;
  /** Rendimiento de la transmisión (se aplica al par). */
  readonly efficiency: number;
}

export interface VehicleParams {
  readonly mass: number; // kg, con conductor
  readonly wheelRadius: number; // m
  readonly wheelInertia: number; // kg·m², total de ruedas y ejes
  readonly crr: number; // coeficiente de rodadura
  readonly cdA: number; // Cd·A en m²
  readonly airDensity: number;
  readonly mu: number; // adherencia (seco ≈ 0.9)
  /** Fracción de m·g·cosθ que retiene el freno de estacionamiento. */
  readonly parkingBrakeFraction: number;
}

export interface PowertrainParams {
  readonly engine: EngineParams;
  readonly clutch: ClutchParams;
  readonly gearbox: GearboxParams;
  readonly vehicle: VehicleParams;
}

export const COMPACT_GENERIC: PowertrainParams = {
  engine: {
    torqueCurve: [
      [0, 0], [500, 35], [1000, 75], [1500, 98], [2000, 110], [2500, 118], [3000, 124],
      [3500, 128], [4000, 130], [4500, 127], [5000, 122], [5500, 114], [6000, 102],
      [6500, 84], [7000, 60],
    ],
    dragC0: 8,
    dragC1: 0.035,
    inertia: 0.2,
    idleRpm: 850,
    stallRpm: 500,
    limiterRpm: 6500,
    idleMaxThrottle: 0.3,
    idleKp: 0.004,
    idleKi: 0.01,
    starterTime: 0.6,
    starterRpm: 250,
    starterTorque: 60,
  },
  clutch: { maxTorque: 250, touchPoint: 0.25, fullPoint: 0.65 },
  gearbox: { ratios: [3.58, 1.93, 1.28, 0.95, 0.76], reverse: 3.38, finalDrive: 4.06, efficiency: 0.92 },
  vehicle: {
    mass: 1250,
    wheelRadius: 0.3,
    wheelInertia: 3.2,
    crr: 0.012,
    cdA: 0.62,
    airDensity: 1.2,
    mu: 0.9,
    parkingBrakeFraction: 0.3,
  },
};
