import type { Evidence, EvaluationFrame } from './types.ts';

/**
 * Umbrales de los detectores. Los marcados 🟡 son HIPÓTESIS calibrables (no vienen del documento oficial ni de la guía). Los de velocidad
 * (10/20/30 km/h) sí son los del documento (🟢) y se aplican con desigualdad ESTRICTA («más de 10»).
 */
export const EVALUATOR_THRESHOLDS = {
  speedLightAboveKmh: 10,
  speedDeficientAboveKmh: 20,
  speedEliminatoryAboveKmh: 30,
  /** 🟡 Contactos más lentos (m/s en la normal) se tratan como roces y no se califican. */
  minContactSpeed: 0.2,
  /** 🟡 Maniobra evasiva ajena: deceleración (m/s²), distancia máxima (m), semiángulo del cono frontal del otro (grados) y velocidades mínimas (m/s). */
  evasive: { decel: 4.5, maxDistanceM: 20, coneDeg: 35, minOtherSpeed: 2, minPlayerSpeed: 1 },
  /** 🟡 Pérdida de dominio: deriva (grados), velocidad mínima (km/h) y tiempo sostenido (s). */
  loss: { slipDeg: 12, minSpeedKmh: 15, holdSeconds: 0.3 },
  /** 🟡 Freno de estacionamiento puesto en marcha: velocidad (km/h), tiempo (s) y distancia (m) a partir de la cual afecta «ostensiblemente». */
  parkingBrake: { minSpeedKmh: 10, holdSeconds: 2, ostensibleM: 25 },
  /** 🟡 Observación (cámara de cabeza): giro mínimo (grados), permanencia (s), ventana antes/después de activar el intermitente (s), mirada previa a un giro (s) y distancia (m) a un control para considerarlo intersección. */
  observation: { glanceMinDeg: 25, glanceDwellSeconds: 0.15, beforeSeconds: 5, afterSeconds: 1.5, turnLookbackSeconds: 8, intersectionNextControlM: 35 },
  /** 🟡 Mandos (sección 13). */
  controls: {
    clutchCoastKmh: 20, clutchCoastSeconds: 3,
    abruptDecel: 5, abruptMinKmh: 20, controlNearM: 15,
    throttleJerk: { delta: 0.5, withinS: 0.25, count: 3, windowS: 6 },
    highRpm: 4200, lowRpm: 1100, rpmHoldS: 2,
    neutralKmh: 15, neutralHoldS: 1.5,
    steerRate: 3, steerMinKmh: 20,
    clutchBeforeBrakeKmh: 20, clutchLeadS: 0.2,
    rollbackM: 0.5,
    launchAccel: 3.5, launchWindowS: 1.5, launchMaxKmh: 10,
    revRpm: 3500, revHoldS: 1,
    turnYawRate: 0.15, clutchTurnKmh: 10, clutchTurnHardKmh: 25,
    brakeTurnYawRate: 0.2, brakeTurnMinKmh: 15, brakeTurnHardKmh: 35,
    efficientRpm: 3200, efficientShare: 0.25,
    shiftWindowS: 0.6,
  },
  /** 🟡 Entorno y accesorios (s): tiempo de gracia antes de calificar y margen hasta la escalada a eliminatoria (la indicación del examinador se simula con tiempo). */
  equipment: { graceS: 5, escalateS: 15, hazardKmh: 15, hazardHoldS: 3, dazzleM: 60, urbanLimitKmh: 50 },
  /** 🟡 Conducción lenta / paradas sin causa / reanudación (s, m). */
  adaptation: { slowShare: 0.4, slowHoldS: 12, stopHoldS: 6, greenWaitS: 5, justifiedAheadM: 30, behindM: 15, behindStopM: 12 },
  /** 🟡 Intermitentes: antelación mínima y máxima (s) y tiempo para considerarlo «sin extinguir» (s). */
  signal: { minLeadS: 2, maxLeadS: 12, extinguishS: 6, incorporationLeadS: 1, incorporationMaxLeadS: 12 },
  /** 🟡 Velocidad al franquear un giro (km/h) y marcha atrás máxima (m). */
  maneuver: { turnLightKmh: 30, turnEliminatoryKmh: 45, reverseM: 15, doorLookbackS: 4, doorBehindM: 4, rainMarginKmh: 5, weatherHoldS: 6 },
} as const;

export type EvaluatorThresholds = typeof EVALUATOR_THRESHOLDS;

export type Raise = (faultId: string, source: string, evidence: Evidence[], discriminator?: string) => void;

/** Lo que ve un detector en cada fotograma. */
export interface DetectorCtx {
  readonly f: EvaluationFrame;
  /** Segundos desde el fotograma anterior (0 en el primero). */
  readonly dt: number;
  /** Velocidad (m/s, ≥ 0) y aceleración longitudinal suavizada (m/s²). */
  readonly v: number;
  readonly accel: number;
  /** Segundos que lleva detenido (0 si se mueve). */
  readonly stoppedFor: number;
  readonly th: EvaluatorThresholds;
  readonly raise: Raise;
}

export interface Detector {
  /** Ids de falta que este detector puede producir (cobertura `detected` / `event-driven`). */
  readonly faults: readonly string[];
  readonly eventDriven?: boolean;
  step(c: DetectorCtx): void;
  /** Al terminar la prueba (p. ej. conducción eficiente, que se anota una sola vez al final). */
  finish?(t: number, raise: Raise, f: EvaluationFrame | null): void;
}

export const round1 = (x: number): number => Math.round(x * 10) / 10;
export const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
