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
  /**
   * "Ayuda de arranque" de la centralita: rpm que se añaden al objetivo de ralentí, en proporción a lo
   * suelto que está el pedal, cuando hay marcha puesta. Anticipa la carga del embrague (docs/modules/vehicle-reference-data.md).
   */
  readonly idleBoostRpm: number;
  readonly idleKp: number;
  /** Ganancia sobre la caída de régimen (1/(rad/s²)): anticipa un calado en cuanto el régimen cae deprisa. */
  readonly idleKd: number;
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
  readonly name: string;
  readonly engine: EngineParams;
  readonly clutch: ClutchParams;
  readonly gearbox: GearboxParams;
  readonly vehicle: VehicleParams;
}

export const COMPACT_GENERIC: PowertrainParams = {
  name: 'Compacto genérico (referencia antigua, solo para pruebas de robustez)',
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
    idleBoostRpm: 0,
    idleKp: 0.004,
    idleKd: 0,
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

/**
 * Referencia: SEAT Ibiza 1.0 MPI 80 CV (999 cc, 3 cilindros, 5 velocidades), un coche típico de autoescuela.
 * Datos de ficha (autopista.es, km77.com; consultados el 04/12/2026): 59 kW a 6250–6300 rpm, 93 N·m a 3750–3900 rpm,
 * 1110 kg con conductor (1036 kg en vacío + 75 kg), Cx·A = 0,7029 m², neumáticos 185/65 R15,
 * desarrollos a 1000 rpm: 6,1 / 11,8 / 19,0 / 26,2 / 31,2 km/h (1.ª–5.ª) y 6,7 km/h (marcha atrás).
 * ESTIMACIONES sin fuente: curva de par por debajo de 3000 rpm, inercia del motor, rodadura, ralentí, arrastre del motor y
 * ayuda de arranque. Ver docs/modules/vehicle-reference-data.md.
 */
const WHEEL_RADIUS = 0.31; // 185/65 R15: 381 mm + 2·120,25 mm de flanco → Ø ≈ 0,62 m
/** Relación total (motor→rueda) a partir de km/h a 1000 rpm publicados: i = ω(1000 rpm)·r / v */
const overall = (kmhAt1000: number): number => ((1000 * Math.PI) / 30) * WHEEL_RADIUS / (kmhAt1000 / 3.6);

export const IBIZA_1_0_MPI: PowertrainParams = {
  name: 'SEAT Ibiza 1.0 MPI 80 CV (estimado a partir de fichas técnicas)',
  engine: {
    torqueCurve: [
      [0, 0], [500, 30], [1000, 60], [1500, 72], [2000, 80], [2500, 86], [3000, 90], [3500, 92.5],
      [3750, 93], [4000, 93], [4500, 92], [5000, 91], [5500, 90], [6000, 89.8], [6300, 89.4],
      [6500, 86], [7000, 70],
    ],
    dragC0: 7,
    dragC1: 0.03,
    inertia: 0.14,
    idleRpm: 950,
    stallRpm: 450,
    limiterRpm: 6500,
    idleMaxThrottle: 0.7,
    idleBoostRpm: 350,
    idleKp: 0.006,
    idleKd: 0.002,
    idleKi: 0.02,
    starterTime: 0.6,
    starterRpm: 250,
    starterTorque: 50,
  },
  // Capacidad ≈ 1,6 × el par máximo (diseño típico 1,4–1,8×)
  clutch: { maxTorque: 150, touchPoint: 0.25, fullPoint: 0.65 },
  gearbox: {
    ratios: [overall(6.1), overall(11.8), overall(19.0), overall(26.2), overall(31.2)],
    reverse: overall(6.7),
    finalDrive: 1, // las relaciones ya son totales
    efficiency: 0.92,
  },
  vehicle: {
    mass: 1110,
    wheelRadius: WHEEL_RADIUS,
    wheelInertia: 3.0,
    crr: 0.011,
    cdA: 0.7029,
    airDensity: 1.2,
    mu: 0.9,
    parkingBrakeFraction: 0.3,
  },
};
