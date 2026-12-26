/**
 * Tipos del motor de reglas (Fase 3 + 3b), separados de `rules.ts` para que el motor y los detectores de la Fase 3b no se importen en círculo.
 * El motor produce OBSERVACIONES con evidencia; la gravedad (leve/deficiente/eliminatoria) es del evaluador DGT (Fase 5).
 */
export type RuleEventType =
  // ---- Fase 3
  | 'SPEED_EXCESS'
  | 'RED_LIGHT'
  | 'STOP_NOT_STOPPED'
  | 'YIELD_FAILED'
  | 'WRONG_WAY'
  | 'ROUNDABOUT_WRONG_WAY'
  | 'PEDESTRIAN_PRIORITY'
  // ---- Fase 3b
  /** Cruzar la línea en ámbar pudiendo detenerse (criterio cinemático, 🟡). */
  | 'AMBER_RUN'
  /** Pisar o cruzar una línea continua. */
  | 'SOLID_LINE_CROSSED'
  /** No mantener el carril: circular a caballo de una línea discontinua o sin marca, o invadir el bordillo. */
  | 'LANE_KEEPING'
  | 'LANE_CHANGE_NO_SIGNAL'
  | 'LANE_CHANGE_UNSAFE'
  /** Adelantar donde está prohibido (señal, línea continua, cerca de intersección o paso de peatones). */
  | 'OVERTAKE_FORBIDDEN'
  /** Adelantar por el carril contrario con tráfico de frente sin tiempo suficiente. */
  | 'OVERTAKE_ONCOMING'
  /** Invadir el carril contrario sin tener a quién adelantar. */
  | 'OPPOSITE_LANE_INVASION'
  | 'TAILGATING'
  | 'INDICATOR_MISSING'
  | 'BLOCKING_INTERSECTION'
  | 'STOPPED_PROHIBITED'
  | 'PARKED_PROHIBITED'
  | 'PARKING_POSITION'
  | 'RESERVED_LANE_USE'
  | 'PROHIBITED_ENTRY'
  | 'PROHIBITED_TURN'
  | 'MANDATORY_DIRECTION'
  | 'LANE_ARROW_VIOLATION'
  /** Peatón (o ciclista) que espera para cruzar y al que no se cede el paso. */
  | 'PEDESTRIAN_WAITING'
  | 'CYCLIST_PRIORITY'
  /** Adelantar a un ciclista con menos separación lateral que la reglamentaria. */
  | 'CYCLIST_CLEARANCE';

export interface RuleEvent {
  readonly type: RuleEventType;
  readonly vehicleId: string;
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly laneId: string | null;
  readonly connectionId?: string;
  /** Observables que justifican el evento (los números en las unidades indicadas por su nombre). */
  readonly evidence: Readonly<Record<string, number | string>>;
}

export type Emit = (type: RuleEventType, evidence: Record<string, number | string>, connectionId?: string) => void;

export type VehicleKind = 'car' | 'bus' | 'bicycle' | 'motorcycle' | 'emergency';
/** Intermitente activo. `undefined` en `VehicleState` = no observado (las reglas de intermitentes se desactivan); `null` = apagado. */
export type Indicator = 'left' | 'right' | 'hazard' | null;

export interface VehicleState {
  readonly x: number;
  readonly y: number;
  /** Rumbo (rad). */
  readonly psi: number;
  /** Velocidad longitudinal (m/s, ≥ 0 hacia delante). */
  readonly speed: number;
  /**
   * Ids de los movimientos (conexiones) que va a seguir, si se conocen (la IA del tráfico los conoce). Sin intención, el motor es
   * CONSERVADOR: un vehículo en un carril se considera amenaza para todos los movimientos que salen de él.
   */
  readonly intent?: readonly string[];
  /** Intermitente. Si no se informa, no se evalúan las reglas de señalización con intermitentes. */
  readonly indicator?: Indicator;
  /** Semianchura (m) y longitud (m) del vehículo; por defecto 0,9 m y 4,0 m (turismo compacto). */
  readonly halfWidth?: number;
  readonly length?: number;
  /** Clase de vehículo (por defecto `car`): decide el acceso a carriles de bus y bici. */
  readonly kind?: VehicleKind;
}

export interface Pedestrian {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** `cyclist` genera `CYCLIST_PRIORITY` y exige separación lateral al adelantar. Por defecto `pedestrian`. */
  readonly kind?: 'pedestrian' | 'cyclist';
  /** `waiting`: espera para cruzar junto al paso. Por defecto `crossing` (ya está en el paso). */
  readonly state?: 'waiting' | 'crossing';
  /** Rumbo (rad) y velocidad (m/s): solo los usa la separación lateral a ciclistas. */
  readonly psi?: number;
  readonly speed?: number;
}

/** Texto en español de cada evento, para el HUD/registro del laboratorio y como base del informe. */
export function describeRuleEvent(e: RuleEvent): string {
  const ev = e.evidence;
  switch (e.type) {
    case 'SPEED_EXCESS': return `Exceso de velocidad: ${ev['speedKmh']} km/h en un tramo de ${ev['limitKmh']} km/h (+${ev['excessKmh']}).`;
    case 'RED_LIGHT': return `Semáforo en rojo: has cruzado la línea de detención a ${ev['speedKmh']} km/h.`;
    case 'STOP_NOT_STOPPED': return `STOP: no te has detenido del todo (mínimo ${ev['minSpeedKmh']} km/h).`;
    case 'YIELD_FAILED': return 'No has cedido el paso.';
    case 'WRONG_WAY': return 'Circulas en sentido contrario.';
    case 'ROUNDABOUT_WRONG_WAY': return 'Circulas en sentido contrario en la glorieta.';
    case 'PEDESTRIAN_PRIORITY': return 'No has respetado a un peatón en el paso.';
    case 'AMBER_RUN': return `Ámbar: podías detenerte (necesitabas ${ev['stoppingDistanceM']} m y tenías ${ev['distanceAtOnsetM']} m) y has cruzado.`;
    case 'SOLID_LINE_CROSSED': return 'Has pisado o cruzado una línea continua.';
    case 'LANE_KEEPING': return 'No mantienes el carril.';
    case 'LANE_CHANGE_NO_SIGNAL': return 'Cambio de carril sin señalizar con antelación.';
    case 'LANE_CHANGE_UNSAFE': return `Cambio de carril sin hueco suficiente (${ev['gapM']} m).`;
    case 'OVERTAKE_FORBIDDEN': return `Adelantamiento prohibido (${ev['reasons']}).`;
    case 'OVERTAKE_ONCOMING': return 'Adelantas con tráfico de frente sin tiempo suficiente.';
    case 'OPPOSITE_LANE_INVASION': return 'Invades el carril contrario sin motivo.';
    case 'TAILGATING': return `Distancia de seguridad insuficiente (${ev['headwaySeconds']} s al vehículo precedente).`;
    case 'INDICATOR_MISSING': return `Falta el intermitente (${ev['required']}) en la maniobra.`;
    case 'BLOCKING_INTERSECTION': return 'Te has detenido en mitad del cruce, obstruyéndolo.';
    case 'STOPPED_PROHIBITED': return `Parada en lugar prohibido (${ev['where']}).`;
    case 'PARKED_PROHIBITED': return `Estacionamiento prohibido (${ev['where']}).`;
    case 'PARKING_POSITION': return 'Estacionamiento mal colocado respecto al bordillo.';
    case 'RESERVED_LANE_USE': return `Circulas por un carril reservado (${ev['laneKind']}).`;
    case 'PROHIBITED_ENTRY': return `Entrada prohibida (${ev['sign']}).`;
    case 'PROHIBITED_TURN': return `Giro prohibido (${ev['sign']}).`;
    case 'MANDATORY_DIRECTION': return `Dirección obligatoria incumplida (${ev['signs']}).`;
    case 'LANE_ARROW_VIOLATION': return 'Maniobra no permitida por las flechas del carril.';
    case 'PEDESTRIAN_WAITING': return 'Un peatón esperaba para cruzar y no le has cedido el paso.';
    case 'CYCLIST_PRIORITY': return 'No has respetado a un ciclista en el paso.';
    case 'CYCLIST_CLEARANCE': return `Separación lateral insuficiente al adelantar a un ciclista (${ev['gapM']} m).`;
  }
}
