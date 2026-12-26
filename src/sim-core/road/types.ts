/**
 * Formato de datos de la infraestructura vial (Fase 3, ADR-0012). Es el contrato entre el pipeline (S2/S5) y el cliente:
 * JSON legible en desarrollo; en producción se serializará a binario con el mismo esquema (ADR-0006).
 * Marco local en metros (x este, y norte); los carriles se definen en el sentido de la marcha.
 */
export type Vec2 = readonly [number, number];

export type NodeKind = 'junction' | 'roundabout' | 'end';
export type FunctionalClass = 'primary' | 'secondary' | 'residential' | 'service';
export type LaneKind = 'driving' | 'bus' | 'bike' | 'parking';
export type Maneuver = 'straight' | 'left' | 'right' | 'uturn';

export interface NodeData {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: NodeKind;
}

export interface EdgeData {
  readonly id: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly functionalClass: FunctionalClass;
  /** Límite genérico de la vía (km/h). Una señal R-301 posterior en el carril lo sustituye. */
  readonly limitKmh: number;
  readonly zone30?: boolean;
  readonly oneWay: boolean;
}

export interface LaneData {
  readonly id: string;
  readonly edgeId: string;
  readonly kind: LaneKind;
  readonly width: number;
  /** Eje del carril en el sentido de la marcha (≥ 2 puntos). */
  readonly centerline: readonly Vec2[];
  /** Extremo de la red: puede no tener conexiones de entrada (`source`), de salida (`sink`) o ninguna (`both`). */
  readonly terminal?: 'source' | 'sink' | 'both';
  /** Carril del anillo de una glorieta (id del nodo de la glorieta). */
  readonly ringOf?: string;
  /**
   * Carriles contiguos a izquierda y derecha (respecto al sentido de la marcha de ESTE carril). `sameDirection: false` es el carril del sentido
   * contrario al otro lado de la línea central. Los enlaces deben ser recíprocos (lo valida `validateRoadData`).
   */
  readonly neighbors?: { readonly left?: LaneNeighbor; readonly right?: LaneNeighbor };
}

export type LaneSide = 'left' | 'right';

export interface LaneNeighbor {
  readonly laneId: string;
  readonly sameDirection: boolean;
}

/** Control de un movimiento (conexión carril → carril). */
export type ControlData =
  | { readonly kind: 'none' }
  /** Tiene prioridad (calle principal con señal de prioridad, anillo de una glorieta). */
  | { readonly kind: 'priority' }
  | { readonly kind: 'yield' }
  | { readonly kind: 'stop' }
  | { readonly kind: 'signal'; readonly group: string }
  /** Entrada a glorieta: cede el paso a la circulación del anillo. */
  | { readonly kind: 'roundabout-entry' };

export interface ConnectionData {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly maneuver: Maneuver;
  readonly control: ControlData;
  /** Curva interna (si falta, se genera una Bézier cúbica entre el final del origen y el inicio del destino). */
  readonly curve?: readonly Vec2[];
  /** Giro permisivo: con luz verde cede a los movimientos con los que entra en conflicto (p. ej. giro a la izquierda). */
  readonly permissive?: boolean;
  /** Control que rige este movimiento cuando su semáforo está en ámbar intermitente (por defecto, sin control: regla de la derecha). */
  readonly flashingControl?: ControlData;
}

/** Señal vertical. `code` es el código del catálogo español (R-1, R-2, R-301…). */
export interface SignData {
  readonly id: string;
  readonly code: string;
  readonly laneId: string;
  /** Posición a lo largo del carril (m). */
  readonly s: number;
  /** Valor numérico (p. ej. 50 en R-301). */
  readonly value?: number;
}

export type MarkingKind = 'stop-line' | 'crosswalk' | 'solid-line' | 'dashed-line' | 'arrow' | 'bus-stop';

export interface MarkingData {
  readonly id: string;
  readonly kind: MarkingKind;
  readonly laneId?: string;
  /** Posición a lo largo del carril (m): de una línea de detención, y comienzo del tramo de una línea, flecha o parada de bus. */
  readonly s?: number;
  /** Fin del tramo (m) de una línea continua/discontinua o de una parada de bus (por defecto, hasta el final del carril). */
  readonly s1?: number;
  /** Lado del carril (respecto al sentido de la marcha) en el que está la línea `solid-line`/`dashed-line`. */
  readonly side?: LaneSide;
  /** Movimientos permitidos por una flecha de selección de carril. */
  readonly maneuvers?: readonly Maneuver[];
  readonly geometry: readonly Vec2[];
}

export interface CrossingData {
  readonly id: string;
  readonly geometry: readonly Vec2[];
  readonly width: number;
  /** Grupo semafórico peatonal (si no lo tiene, el paso no está semaforizado). */
  readonly group?: string;
}

export interface SignalPlanData {
  readonly id: string;
  /** Fases en orden: durante `duration` están en verde los grupos de `green` (vehículos y peatones). */
  readonly phases: ReadonlyArray<{ readonly duration: number; readonly green: readonly string[] }>;
  /** Ámbar y todo-rojo al final de cada fase (s). */
  readonly amberSeconds: number;
  readonly allRedSeconds: number;
  readonly offset?: number;
  /** `flashing-amber`: el semáforo no cicla; todos sus grupos parpadean en ámbar y rigen los controles `flashingControl` de cada movimiento. */
  readonly mode?: 'cycle' | 'flashing-amber';
}

/** Nodo del grafo peatonal (esquina de acera o extremo de un paso). */
export interface PedNodeData {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/** Tramo peatonal transitable en ambos sentidos: acera o paso de peatones (que referencia su `CrossingData`; sus extremos son los de la geometría del paso). */
export interface PedLinkData {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly kind: 'sidewalk' | 'crossing';
  readonly crossingId?: string;
}

export interface PedestrianGraphData {
  readonly nodes: readonly PedNodeData[];
  readonly links: readonly PedLinkData[];
}

export interface RoadData {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly nodes: readonly NodeData[];
  readonly edges: readonly EdgeData[];
  readonly lanes: readonly LaneData[];
  readonly connections: readonly ConnectionData[];
  readonly signs: readonly SignData[];
  readonly markings: readonly MarkingData[];
  readonly crossings: readonly CrossingData[];
  readonly signalPlans: readonly SignalPlanData[];
  /** Fase 4: grafo peatonal (aceras, esquinas y pasos). Opcional: sin él no hay peatones simulados. */
  readonly pedestrianGraph?: PedestrianGraphData;
}

/**
 * Catálogo mínimo de señales de la v1. Verificados en fuentes (RACE, MAPFRE, Wikipedia del catálogo): R-1 «ceda el paso», R-2 «stop»,
 * R-301 «velocidad máxima», R-402 «intersección de sentido giratorio obligatorio» y S-13 «situación de un paso para peatones».
 * 🟡 S-30/S-31 («zona a 30» / fin en el catálogo anterior): la reforma de 2025 (BOE-A-2025-12199) parece reutilizar S-30 para «zona
 * peatonal» (S-30a/S-31a); contrastar con el BOE antes de usar datos reales.
 */
export const SIGN_CODES = {
  YIELD: 'R-1',
  STOP: 'R-2',
  SPEED_LIMIT: 'R-301',
  ROUNDABOUT: 'R-402',
  PEDESTRIAN_CROSSING: 'S-13',
  ZONE_30_START: 'S-30',
  ZONE_30_END: 'S-31',
  // ---- Fase 3b. 🟡 Numeración del catálogo ANTERIOR a la reforma de 2025 (RD 465/2025, en vigor el 01/07/2025; las señales derogadas debían
  // retirarse antes del 01/07/2026). Verificada en fuentes secundarias (RACE, Madrid, catálogo general); NO contrastada con el anexo I
  // consolidado del BOE-A-2025-12199. El significado de cada código vive en `catalog.ts`: renumerar es editar esa tabla.
  NO_ENTRY_ALL: 'R-100',
  NO_ENTRY: 'R-101',
  NO_RIGHT_TURN: 'R-302',
  NO_LEFT_TURN: 'R-303',
  NO_U_TURN: 'R-304',
  NO_OVERTAKING: 'R-305',
  NO_STOPPING: 'R-307',
  NO_PARKING: 'R-308',
  MANDATORY_RIGHT: 'R-400a',
  MANDATORY_LEFT: 'R-400b',
  MANDATORY_STRAIGHT: 'R-400c',
  END_ALL: 'R-500',
  END_SPEED_LIMIT: 'R-501',
  END_NO_OVERTAKING: 'R-502',
} as const;
