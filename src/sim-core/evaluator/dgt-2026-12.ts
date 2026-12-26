import { CONTROL_FAULTS } from './detect-controls.ts';
import { CONTEXT_FAULTS } from './detect-context.ts';
import { EQUIPMENT_FAULTS, EXAMINER_FAULTS, INSTALLATION_FAULTS } from './detect-environment.ts';
import { EVENT_FAULTS, HEURISTIC_FAULTS } from './detect-events.ts';
import { F } from './fault-ids.ts';
import { FAULT_TUPLES } from './fault-catalog.ts';
import type { Coverage, DgtRule, RuleStatus, RuleTable } from './types.ts';

/**
 * Criterios de calificación de la DGT (ADR-0008, ADR-0015, ADR-0016): 82 claves y 322 faltas con su gravedad.
 *
 * ORIGEN. La gravedad y el texto de cada falta proceden de la guía https://misfaltasdeconducir.com/guia-fallos, que dice basarse en el documento de la
 * DGT «Criterios de Calificación en Vías Abiertas», de SEPTIEMBRE DE 2019. NO se ha contrastado con el PDF oficial (S-12 sigue abierto en lo
 * que respecta a la verificación y a la versión de diciembre de 2026). Solo las filas `confirmed` coinciden además con las clasificaciones del
 * documento oficial citado en `docs/modules/dgt-evaluator.md` §3 (🟢). El resto son `guide`. El informe lo indica.
 *
 * Esta tabla es la FUENTE; `data/rules/dgt/criterios-2026-12.json` se emite de ella (`npm run rules:emit`) y una prueba comprueba que coinciden.
 */

/** Las únicas filas que coinciden con el documento oficial del proyecto (§3). */
const OFFICIAL = new Set<string>([F.SPEED_L, F.SPEED_D, F.SPEED_E, F.RED, F.STOP_LINE, F.PED_E, F.PED_D, F.ROUNDABOUT_WRONG, F.CRASH, F.CURB_FRONT, F.CURB_REAR, F.EVASIVE, F.LOSS]);

/** Familia de repetición (`group`) y ventana de fusión en segundos (`merge`) de las faltas que producen detectores. Las no listadas: familia propia, 5 s. */
const B: Record<string, readonly [string, number]> = {
  [F.SPEED_L]: ['speed', 8], [F.SPEED_D]: ['speed', 8], [F.SPEED_E]: ['speed', 8],
  [F.RED]: ['red-light', 3], [F.AMBER]: ['amber', 3], [F.STOP_LINE]: ['stop', 3],
  [F.PED_E]: ['pedestrian', 5], [F.PED_D]: ['pedestrian', 5], [F.CROSSING_STOPPED]: ['crossing-stopped', 10],
  [F.ROUNDABOUT_WRONG]: ['wrong-way', 10], [F.NO_ENTRY]: ['wrong-way', 10],
  [F.STALL_START]: ['stall', 0], [F.STALL_BRAKE]: ['stall', 0], [F.STALL_GEAR]: ['stall', 0], [F.STALL_PB]: ['stall-pb', 20], [F.STALL_PB_REPEAT]: ['stall-pb', 20],
  [F.CRASH]: ['collision', 2], [F.CURB_FRONT]: ['curb', 2], [F.CURB_REAR]: ['curb', 2],
  [F.EVASIVE]: ['evasive', 5], [F.LOSS]: ['loss-of-control', 5], [F.LOW_VIS]: ['low-visibility', 8],
  [F.YIELD]: ['yield', 4], [F.MANDATORY]: ['mandatory', 6], [F.OTHER_BAN]: ['turn-ban', 6], [F.RESERVED]: ['reserved-lane', 8], [F.ARROW]: ['arrow', 6],
  [F.SOLID_OPP]: ['solid-line', 5], [F.SOLID_SAME]: ['solid-line', 5], [F.SOLID_OVT]: ['solid-line', 5], [F.DASHED_L]: ['dashed-line', 8],
  [F.LC_OMIT]: ['lc-signal', 5], [F.LC_CONTRARY]: ['lc-signal', 5], [F.LC_LATE]: ['lc-signal', 5], [F.LC_BEHIND]: ['lc-gap', 5], [F.LC_FRONTLAT]: ['lc-gap', 5],
  [F.OPP_INVASION]: ['opposite-lane', 6], [F.LANE_WANDER]: ['lane-keeping', 8], [F.OVT_ONCOMING]: ['overtake', 8], [F.OVT_INTERSECTION]: ['overtake', 8],
  [F.TAIL]: ['tailgating', 8], [F.CYCLIST_E]: ['cyclist-clearance', 8], [F.CYCLIST_D]: ['cyclist-clearance', 8],
  [F.IND_OMIT]: ['ind-start', 6], [F.IND_CONTRARY]: ['ind-start', 6], [F.IND_LATE]: ['ind-start', 6], [F.IND_EARLY]: ['ind-early', 6], [F.IND_NOTKEPT]: ['ind-kept', 6], [F.IND_NOEXT]: ['ind-ext', 6],
  [F.BLOCKING]: ['blocking', 8], [F.STOP_PROHIBITED_D]: ['stop-prohibited', 10], [F.STOP_PROHIBITED_L]: ['stop-prohibited', 10],
  [F.PARK_OBLIQUE]: ['park-oblique', 10], [F.PARK_GAP_D]: ['park-gap', 10], [F.PARK_GAP_E]: ['park-gap', 10], [F.UTURN_BAN_L]: ['uturn-ban', 8], [F.UTURN_BAN_D]: ['uturn-ban', 8],
  [F.OBS_LATERAL]: ['observation', 10], [F.OBS_INTERSECTION]: ['observation', 10], [F.OBS_INCORP]: ['observation-incorp', 10],
  [F.INCORP_OMIT]: ['incorp-signal', 8], [F.INCORP_CONTRARY]: ['incorp-signal', 8], [F.INCORP_LATE]: ['incorp-signal', 8], [F.INCORP_NOEXT]: ['incorp-ext', 8],
  [F.PB_DRIVING]: ['parking-brake', 10], [F.PB_OSTENSIBLE]: ['parking-brake', 10],
  [F.SLOW_D]: ['slow', 10], [F.SLOW_L]: ['slow', 10], [F.STOP_UNJUST_D]: ['stop-unjustified', 10], [F.STOP_UNJUST_E]: ['stop-unjustified', 10],
  [F.GREEN_WAIT_D]: ['green-wait', 10], [F.GREEN_WAIT_L]: ['green-wait', 10], [F.WEATHER_SPEED]: ['weather-speed', 10],
  [F.TURN_SPEED_L]: ['turn-speed', 8], [F.TURN_SPEED_E]: ['turn-speed', 8],
  [F.STOP_INTERSECTION_E]: ['stop-intersection', 10], [F.STOP_INTERSECTION_D]: ['stop-intersection', 10], [F.STOP_EARLY]: ['stop-early', 10],
  [F.REVERSE_D]: ['reverse', 15], [F.REVERSE_L]: ['reverse', 15], [F.DOOR_NOLOOK]: ['door-open', 10], [F.DOOR_OBSTRUCT]: ['door-open', 10],
  [F.LEAVE_BRAKE]: ['leave-brake', 30], [F.LEAVE_GEAR]: ['leave-gear', 30], [F.LEAVE_ENGINE]: ['leave-engine', 30],
  [F.BELT_OFF]: ['seatbelt', 10], [F.BELT_LOOSE]: ['seatbelt', 10], [F.MIRRORS]: ['mirrors', 60], [F.DOOR_START]: ['door-start', 30],
  [F.LIGHTS_E]: ['lights', 10], [F.POSITION]: ['lights', 10], [F.LOW_BEAM]: ['lights', 10], [F.DAZZLE]: ['high-beam', 10], [F.HIGH_URBAN]: ['high-beam', 10],
  [F.FOG_MISUSE]: ['fog-light', 10], [F.FOG_MISSING]: ['fog-light', 10], [F.HAZARD]: ['hazard', 10], [F.WIPERS_L]: ['wipers', 10], [F.WIPERS_E]: ['wipers', 10],
  [F.HORN_MISUSE]: ['horn', 5], [F.HORN_E]: ['horn', 5], [F.DEMIST_L]: ['demist', 10], [F.DEMIST_E]: ['demist', 10], [F.SAFETY_E]: ['safety-controls', 10],
  [F.CHECK_FAILED]: ['check', 60], [F.INTERVENTION]: ['intervention', 5], [F.IGNORED_INSTRUCTIONS]: ['instructions', 0], [F.AGENT_E]: ['agent', 5], [F.AGENT_D]: ['agent', 5], [F.AGENT_L]: ['agent', 5],
  [F.THROTTLE_JERK]: ['throttle-jerk', 10], [F.WRONG_GEAR]: ['wrong-gear', 10], [F.CLUTCH_COAST]: ['clutch-coast', 10], [F.INEFFICIENT]: ['efficient', 0],
};

const DETECTED = new Set<string>([...EVENT_FAULTS, ...HEURISTIC_FAULTS, ...CONTROL_FAULTS, ...CONTEXT_FAULTS, ...INSTALLATION_FAULTS, ...EQUIPMENT_FAULTS]);
const EVENT_DRIVEN = new Set<string>(EXAMINER_FAULTS);
const INSTRUMENTED = new Set<string>([F.OBS_LATERAL, F.OBS_INTERSECTION, F.OBS_INCORP, F.DOOR_NOLOOK, ...INSTALLATION_FAULTS, ...EQUIPMENT_FAULTS, ...EXAMINER_FAULTS]);
const HEURISTIC = new Set<string>([
  ...HEURISTIC_FAULTS, ...CONTROL_FAULTS, F.SLOW_D, F.SLOW_L, F.STOP_UNJUST_D, F.STOP_UNJUST_E, F.GREEN_WAIT_D, F.GREEN_WAIT_L, F.STOP_INTERSECTION_E, F.STOP_INTERSECTION_D, F.STOP_EARLY, F.TURN_SPEED_L, F.TURN_SPEED_E,
  F.INCORP_OMIT, F.INCORP_CONTRARY, F.INCORP_LATE, F.INCORP_NOEXT, F.IND_EARLY, F.IND_NOTKEPT, F.IND_NOEXT, F.REVERSE_D, F.REVERSE_L, F.DOOR_OBSTRUCT,
  F.LEAVE_BRAKE, F.LEAVE_GEAR, F.LEAVE_ENGINE, F.ABRUPT_STOP_CONTROL, F.LANE_WANDER,
]);

const WHY: Record<string, string> = {
  '1': 'comprobaciones previas: las pide el examinador virtual (Fase 6)',
  '3.3': 'no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda',
  '4.1': 'no hay vías interurbanas con varios carriles ni carriles reversibles por fluidez',
  '4.2': 'no hay túneles',
  '4.3': 'sin carriles de borde ni arcén modelados',
  '4.4': 'necesita invitaciones del examinador o condiciones atmosféricas con consecuencias',
  '4.5': 'sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral',
  '4.6': 'sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación',
  '5.1': 'no se mide la reducción brusca de velocidad sin observar',
  '5.2': 'solo se detecta el cambio de carril sin señalizar (omisión, contrario, tarde); la antelación excesiva y el no extinguir necesitan detectar el cambio de carril completo',
  '5.3': 'sin carriles de deceleración ni tramos estrechos con prioridad',
  '6.1': 'el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones)',
  '6.2': 'el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones)',
  '6.3': 'solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador',
  '6.4.1': 'sin detección del inicio de un adelantamiento',
  '6.4.2': 'sin detección del inicio de un adelantamiento',
  '6.4.3': 'sin modelo de la maniobra de adelantamiento completa',
  '6.5': 'sin modelo de ser adelantado',
  '6.6': 'sin detección del adelantamiento por la derecha',
  '7.1': 'la observación de señalización la valora el examinador',
  '7.4': 'solo se mide la velocidad en giros; faltan aproximación lenta y condiciones de visibilidad',
  '7.5': 'solo se detectan las paradas dentro del cruce, antes de la línea, obstruyendo el cruce y la frenada brusca ante un control; faltan las cesiones a vehículos, ciclistas y peatones con prioridad',
  '7.6': 'sin modelo de reanudación obstaculizando al vehículo con prioridad',
  '8': 'sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido)',
  '9.1': 'sin detección de la maniobra de estacionamiento',
  '9.2': 'sin detección de la maniobra de estacionamiento',
  '9.3': 'sin medición del espacio de estacionamiento',
  '9.4': 'sin modelo de estacionamiento en batería ni de calzos',
  '11.2': 'sin paneles de señalización variable ni barreras',
  '11.3': 'sin semáforos intermitentes, de carril ni con flechas',
  '11.4': 'sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas',
  '11.5.1': 'sin carriles estrechos ni la distinción entre obstaculizar o no al circular sobre línea discontinua',
  '11.5.2': 'sin modelo de peatones que modifican su trayectoria',
  '11.5.3': 'sin cebreados',
  '11.5.5': 'sin cuadrículas ni líneas amarillas en el bordillo',
  '12.4': 'sin zonas sin alumbrado público',
  '12.5': 'sin visibilidad reducida con peligro',
  '13.1.1': 'sin modelo de encendido repetido ni del apagado reglamentario',
  '13.1.2': 'sin modelo de la confusión de pedales',
  '13.1.3': 'sin modelo de la confusión de pedales',
  '13.1.4': 'sin modelo de la confusión de pedales',
  '13.1.5': 'sin descensos prolongados',
  '13.1.7': 'no se modela la posición de las manos en el volante',
  '13.2.3': 'sin detección de cambios bruscos ni de reducciones sin soltar el embrague',
  '13.2.4': 'sin modelo de retroceso en curva',
  '13.2.6': 'sin detección del traqueteo del motor',
  '14.2': 'no se evalúa no usar el claxon cuando es necesario',
  '14.3': 'sin freno eléctrico',
  '14.4': 'sin modelo de la inversión de los mandos',
  '15.1.4': 'solo la pérdida de dominio de turismo',
};
const whyFor = (key: string): string => WHY[key] ?? WHY[key.split('.')[0] as string] ?? 'necesita un modelo que el simulador aún no tiene';

function build(): DgtRule[] {
  const counter = new Map<string, number>();
  return FAULT_TUPLES.map(([key, severity, title, note, appliesToB]) => {
    const n = (counter.get(`${key}-${severity}`) ?? 0) + 1;
    counter.set(`${key}-${severity}`, n);
    const id = `${key}-${severity}${n}`;
    const status: RuleStatus = OFFICIAL.has(id) ? 'confirmed' : 'guide';
    let coverage: Coverage;
    let coverageNote: string | undefined;
    if (appliesToB === 0) {
      coverage = 'not-applicable';
      coverageNote = 'no es del permiso B turismo (motocicleta, camión, autobús o conjuntos)';
    } else if (DETECTED.has(id)) {
      coverage = 'detected';
    } else if (EVENT_DRIVEN.has(id)) {
      coverage = 'event-driven';
      coverageNote = 'el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6)';
    } else {
      coverage = 'unsupported';
      coverageNote = whyFor(key);
    }
    const [group, mergeSeconds] = B[id] ?? [`row:${id}`, 5];
    const rule: DgtRule = {
      id,
      examKey: key,
      keyLevel: 'exact',
      title,
      severity,
      status,
      observability: INSTRUMENTED.has(id) ? 'instrumented' : HEURISTIC.has(id) ? 'heuristic' : 'state',
      detector: coverage === 'detected' ? 'evaluator' : coverage === 'event-driven' ? 'examiner' : 'none',
      coverage,
      group,
      mergeSeconds,
      ...(coverageNote !== undefined ? { coverageNote } : {}),
      ...(note !== '' ? { note } : {}),
    };
    return rule;
  });
}

export const DGT_2026_12: RuleTable = {
  rulesVersion: 'dgt-2026-12',
  source: {
    title: 'Criterios de calificación del examen práctico de circulación en vías abiertas (permiso B)',
    publisher: 'Dirección General de Tráfico (transcripción de terceros: misfaltasdeconducir.com/guia-fallos)',
    documentVersion: 'guía basada en el documento de septiembre de 2019; la versión oficial de diciembre de 2026 no está verificada',
    url: 'https://www.dgt.es/nuestros-servicios/permisos-de-conducir/obtener-un-nuevo-permiso-de-conducir/examen-practico/',
    retrievedAt: null,
    sha256: null,
    transcription: 'partial',
  },
  baremo: { eliminatory: 1, deficient: 2, deficientWithLight: { deficient: 1, light: 5 }, light: 10 },
  minDrivingSeconds: 25 * 60,
  rules: build(),
};
