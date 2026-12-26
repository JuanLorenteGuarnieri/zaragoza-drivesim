import type { ContactEvent } from '../world/collision.ts';
import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import type { Indicator, RuleEvent } from '../road/rules-types.ts';
import type { Maneuver } from '../road/types.ts';

/**
 * Tipos del evaluador de conducción (Fase 5, ADR-0015). El evaluador es independiente del motor físico: solo consume EVENTOS y MUESTRAS de
 * estado (`EvaluationFrame`), de modo que se puede reproducir en Node con trazas grabadas.
 *
 * AVISO: es una herramienta formativa; no es una certificación ni sustituye al examen oficial (OFFICIAL_NOTICE).
 */
export type Severity = 'E' | 'D' | 'L';
/** A: se mide con el estado del vehículo y la vía · B: heurístico con umbrales calibrables · C: necesita instrumentación virtual (p. ej. cámara de cabeza). */
export type Observability = 'state' | 'heuristic' | 'instrumented';
/**
 * `confirmed`: clasificación del documento oficial del proyecto (`dgt-evaluator.md` §3, 🟢) y además coincide con la guía.
 * `guide`: clasificación tomada de la guía de terceros (documento DGT de septiembre de 2019, ADR-0016); NO verificada contra el PDF oficial.
 */
export type RuleStatus = 'confirmed' | 'guide';
/**
 * Cobertura de cada falta del catálogo en este simulador:
 * - `detected`: algún detector del evaluador la produce a partir del estado/eventos del simulador (con prueba *golden*);
 * - `event-driven`: el evaluador la implementa pero la fuente del dato es externa (examinador virtual, agentes) y llega en la Fase 6;
 * - `not-applicable`: no es del permiso B turismo (moto, camión, autobús);
 * - `unsupported`: necesita un modelo que el simulador aún no tiene (`coverageNote` dice cuál).
 */
export type Coverage = 'detected' | 'event-driven' | 'not-applicable' | 'unsupported';

export const OFFICIAL_NOTICE =
  'Esta evaluación es una herramienta formativa. No es una certificación ni sustituye al examen oficial ni a un examinador de tráfico. El resultado es una estimación basada en criterios públicos.';

export interface DgtRule {
  /** Identificador estable de la regla (no cambia entre versiones de criterios). */
  readonly id: string;
  /** Clave de la tabla de la DGT. */
  readonly examKey: string;
  /** `exact`: la subclave consta en el documento · `group`: solo se ha fijado el grupo; la subclave está pendiente de S-12. */
  readonly keyLevel: 'exact' | 'group';
  /** Descripción parafraseada (no se copia el texto oficial). */
  readonly title: string;
  readonly severity: Severity;
  readonly status: RuleStatus;
  readonly observability: Observability;
  /** Detector que la produce (documentación y trazabilidad). */
  readonly detector: string;
  readonly coverage: Coverage;
  readonly coverageNote?: string;
  /** Familia para agrupar repeticiones de una misma conducta; las reglas de distinta gravedad de una misma conducta comparten familia. */
  readonly group: string;
  /** Una nueva ocurrencia de la misma familia (y discriminador) a menos de estos segundos de la anterior se FUSIONA con ella; 0 = cada una cuenta. */
  readonly mergeSeconds: number;
  readonly note?: string;
}

export interface RuleTable {
  readonly rulesVersion: string;
  readonly source: {
    readonly title: string;
    readonly publisher: string;
    readonly documentVersion: string;
    readonly url: string | null;
    readonly retrievedAt: string | null;
    readonly sha256: string | null;
    /** `partial`: solo las clasificaciones confirmadas están transcritas del documento; el resto son hipótesis (S-12 abierto). */
    readonly transcription: 'partial' | 'complete';
  };
  readonly baremo: {
    readonly eliminatory: number;
    readonly deficient: number;
    readonly deficientWithLight: { readonly deficient: number; readonly light: number };
    readonly light: number;
  };
  readonly minDrivingSeconds: number;
  readonly rules: readonly DgtRule[];
}

export interface Counts {
  readonly E: number;
  readonly D: number;
  readonly L: number;
}

export type Verdict = 'APTO' | 'NO APTO';

export interface IncidentContext {
  readonly laneId: string | null;
  readonly connectionId: string | null;
  readonly limitKmh: number;
  readonly zone30: boolean;
  readonly control: string | null;
}

export interface IncidentVehicleState {
  readonly speedKmh: number;
  readonly rpm: number;
  readonly gear: number;
  readonly clutch: number;
  readonly brake: number;
  readonly parkingBrake: boolean;
  readonly indicators: string;
}

export interface Evidence {
  readonly kind: string;
  readonly value: number | string;
  readonly threshold?: number | string;
}

export interface Incident {
  readonly id: string;
  readonly ruleId: string;
  readonly examKey: string;
  readonly keyLevel: 'exact' | 'group';
  readonly rulesVersion: string;
  readonly title: string;
  readonly severity: Severity;
  readonly status: RuleStatus;
  readonly observability: Observability;
  /** Primera y última ocurrencia fusionadas (s de simulación) y cuántas fueron. */
  readonly simTime: number;
  readonly lastSimTime: number;
  readonly occurrences: number;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly roadContext: IncidentContext;
  readonly vehicleState: IncidentVehicleState;
  readonly evidence: readonly Evidence[];
  /** Evento de origen (tipo del motor de reglas, del tren motriz o de la colisión). */
  readonly source: string;
  readonly note?: string;
}

/** Estado del coche en un instante (lo que lee el evaluador; sin depender del motor físico). */
export interface VehicleSnapshot {
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  readonly speedKmh: number;
  readonly rpm: number;
  readonly gear: number;
  /** Pedal de embrague 0..1 (1 = a fondo) y de freno 0..1. */
  readonly clutch: number;
  readonly brake: number;
  readonly parkingBrake: boolean;
  readonly running: boolean;
  /** `undefined` = no observado (no se juzgan las reglas que lo necesitan). */
  readonly indicator?: Indicator;
  /** Ángulo de deriva (rad): atan2(velocidad lateral, longitudinal). */
  readonly slipAngle?: number;
  /** Acelerador 0..1, dirección −1..1 (+ = izquierda), velocidad de guiñada (rad/s, + = izquierda) y velocidad longitudinal CON signo (m/s, < 0 = hacia atrás). */
  readonly throttle?: number;
  readonly steer?: number;
  readonly yawRate?: number;
  readonly longSpeed?: number;
}

/** Instalación en el vehículo: cinturón (`off` / `loose` mal ajustado / `ok`), espejos regulados y puerta. `undefined` = no observado. */
export interface InstallationSnapshot {
  readonly seatbelt: 'off' | 'loose' | 'ok';
  readonly mirrorsAdjusted: boolean;
  readonly doorOpen: boolean;
}

/** Entorno: luz, meteorología (`mist` = cristales empañados, `sun` = deslumbramiento) y si se está en un túnel. */
export interface EnvironmentSnapshot {
  readonly light: 'day' | 'night';
  readonly weather: 'clear' | 'rain' | 'fog' | 'mist' | 'sun';
  readonly tunnel?: boolean;
}

/** Mandos de luces y accesorios. `undefined` = no observado. */
export interface EquipmentSnapshot {
  readonly lights: 'off' | 'position' | 'low' | 'high';
  readonly fogLight: boolean;
  readonly hazard: boolean;
  readonly wipers: boolean;
  readonly horn: boolean;
  readonly demist: boolean;
  readonly visor: boolean;
}

/** Cambio de marcha intentado (resultado del cambio): `grind` = rascada, `blocked` = no entra. */
export interface ShiftSnapshot {
  readonly kind: 'ok' | 'grind' | 'blocked';
  readonly from: number;
  readonly to: number;
}

/** Eventos del examinador virtual y de los agentes (Fase 6): el evaluador los califica; la fuente llega después. */
export type ExaminerEvent =
  | { readonly type: 'check-failed' }
  | { readonly type: 'intervention' }
  | { readonly type: 'instruction-ignored' }
  | { readonly type: 'unknown-control'; readonly control: 'lights' | 'wipers' | 'horn' | 'safety' | 'visibility' }
  | { readonly type: 'agent-signal'; readonly response: 'ignored' | 'delayed-obstructing' | 'delayed' };

export interface RoadSnapshot {
  readonly laneId: string | null;
  readonly connectionId: string | null;
  readonly maneuver: Maneuver | null;
  /** Color del semáforo del próximo control (si lo hay) y si el coche circula por una glorieta. */
  readonly signal?: 'green' | 'amber' | 'red' | null;
  readonly onRing?: boolean;
  readonly limitKmh: number;
  readonly zone30: boolean;
  readonly control: string | null;
  /** Distancia (m) a la línea de detención del próximo control, si lo hay. */
  readonly nextControlM: number | null;
}

/** Otro vehículo cercano (para la maniobra evasiva ajena). `accel` en m/s² (negativa = frena). */
export interface NearbyVehicle {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  readonly speed: number;
  readonly accel: number;
}

export interface EvaluationFrame {
  readonly t: number;
  readonly vehicle: VehicleSnapshot;
  readonly road?: RoadSnapshot;
  /** Giro de la cabeza respecto al frente (grados, > 0 hacia la izquierda). `undefined` = sin seguimiento de mirada: no se evalúa la observación. */
  readonly lookYawDeg?: number;
  readonly ruleEvents?: readonly RuleEvent[];
  readonly powertrainEvents?: readonly PowertrainEvent[];
  readonly contacts?: readonly ContactEvent[];
  readonly others?: readonly NearbyVehicle[];
  readonly installation?: InstallationSnapshot;
  readonly environment?: EnvironmentSnapshot;
  readonly equipment?: EquipmentSnapshot;
  readonly shifts?: readonly ShiftSnapshot[];
  readonly examiner?: readonly ExaminerEvent[];
}

export type SessionMode = 'free' | 'practice' | 'exam';

export interface KeySummary {
  readonly examKey: string;
  readonly E: number;
  readonly D: number;
  readonly L: number;
  readonly total: number;
}

export interface ExamReport {
  readonly kind: 'zgz-driving-report';
  readonly schema: 1;
  readonly rulesVersion: string;
  readonly rulesSource: { readonly documentVersion: string; readonly url: string | null; readonly transcription: 'partial' | 'complete' };
  readonly mode: SessionMode;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly durationSeconds: number;
  readonly minimumDurationSeconds: number;
  readonly meetsMinimumDuration: boolean;
  /** Veredicto según el baremo con TODAS las incidencias (las provisionales incluidas): es una estimación. */
  readonly verdict: Verdict;
  /** Veredicto contando solo las incidencias de clasificación confirmada. */
  /** Veredicto contando solo las incidencias de clasificación confirmada por el documento oficial del proyecto. */
  readonly verdictConfirmedOnly: Verdict;
  readonly counts: Counts;
  readonly confirmedCounts: Counts;
  /** Incidencias cuya gravedad procede de la guía de terceros (no verificada contra el PDF oficial). */
  readonly provisionalIncidents: number;
  /** Cobertura del catálogo de faltas en este simulador (recuento por estado). */
  readonly coverage: { readonly total: number; readonly detected: number; readonly eventDriven: number; readonly notApplicable: number; readonly unsupported: number };
  /** Qué criterio del baremo determina «NO APTO» (null si es APTO). */
  readonly baremoTrigger: string | null;
  readonly incidents: readonly Incident[];
  readonly byKey: readonly KeySummary[];
  /** Conductas que este evaluador NO ha podido juzgar en esta sesión. */
  readonly notEvaluated: readonly string[];
  readonly track: ReadonlyArray<readonly [number, number]>;
  readonly recommendations: readonly string[];
  readonly notice: string;
}
