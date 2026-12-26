/** Lecciones guiadas (Fase 6, RO-02). Cada una tiene criterios de superación MEDIBLES sobre lo que ocurre en la simulación. */
export type Metric = 'starts' | 'stalls' | 'shiftsOk' | 'shiftFails' | 'stopsFromSpeed' | 'stopsAtStop' | 'greenCrossings' | 'roundaboutExits' | 'metersDriven' | 'secondsDriven' | 'cleanSecondsSpeed';

export type Criterion = { readonly id: string; readonly label: string } & (
  | { readonly kind: 'atLeast'; readonly metric: Metric; readonly value: number }
  | { readonly kind: 'atMost'; readonly metric: Metric; readonly value: number }
  /** Ninguna de estas faltas (ids del catálogo) durante la lección. */
  | { readonly kind: 'noFaults'; readonly ruleIds: readonly string[] }
);

export interface Lesson {
  readonly id: string;
  readonly title: string;
  readonly objective: string;
  readonly scenario: 'flat' | 'town';
  readonly gradePercent?: number;
  readonly steps: readonly string[];
  readonly criteria: readonly Criterion[];
  readonly maxSeconds: number;
  readonly tips: readonly string[];
}

const SPEED_FAULTS = ['4.5-L1', '4.5-D1', '4.5-E3'] as const;

export const LESSONS: readonly Lesson[] = [
  {
    id: 'arranque', title: 'Arranque suave', objective: 'Salir desde parado tres veces sin calar el motor ni arrancar a saltos.', scenario: 'flat', maxSeconds: 300,
    steps: ['Pisa el embrague a fondo y mete primera.', 'Suelta el embrague poco a poco hasta notar el punto de fricción y acelera con suavidad.', 'Cuando el coche ruede, suelta del todo el embrague.', 'Para el coche con el freno (embrague pisado) y repite hasta tres arranques.'],
    criteria: [{ id: 'starts', label: 'Arranques desde parado', kind: 'atLeast', metric: 'starts', value: 3 }, { id: 'stalls', label: 'Calados', kind: 'atMost', metric: 'stalls', value: 0 }, { id: 'faults', label: 'Sin arranques a saltos ni retrocesos', kind: 'noFaults', ruleIds: ['13.2.2-L3', '13.2.2-E1', '13.1.1-L1'] }],
    tips: ['Si cala, vuelve a pisar el embrague, pon punto muerto y arranca el motor.', 'Menos gas del que crees: el punto de fricción hace casi todo.'],
  },
  {
    id: 'cambios', title: 'Cambios de marcha', objective: 'Subir y bajar de marcha sin rascadas.', scenario: 'flat', maxSeconds: 420,
    steps: ['Sal en primera y sube a segunda y a tercera pisando siempre el embrague a fondo.', 'Baja a segunda y a primera antes de parar.', 'Haz al menos seis cambios.'],
    criteria: [{ id: 'ok', label: 'Cambios correctos', kind: 'atLeast', metric: 'shiftsOk', value: 6 }, { id: 'fail', label: 'Cambios rechazados o rascados', kind: 'atMost', metric: 'shiftFails', value: 0 }, { id: 'gear', label: 'Sin régimen de motor inadecuado', kind: 'noFaults', ruleIds: ['13.1.5-L1'] }],
    tips: ['Pisa el embrague ANTES de mover la palanca y suéltalo suave.', 'Cambia de marcha sobre las 2.500–3.000 rpm.'],
  },
  {
    id: 'frenada', title: 'Frenada y parada', objective: 'Detener el coche desde velocidad de ciudad con una frenada progresiva.', scenario: 'flat', maxSeconds: 420,
    steps: ['Acelera hasta unos 30 km/h.', 'Suelta el acelerador y frena de forma progresiva; pisa el embrague justo antes de parar.', 'Repite tres veces.'],
    criteria: [{ id: 'stops', label: 'Paradas completas desde ≥ 15 km/h', kind: 'atLeast', metric: 'stopsFromSpeed', value: 3 }, { id: 'faults', label: 'Sin frenadas bruscas ni embrague antes que freno', kind: 'noFaults', ruleIds: ['13.1.3-L1', '13.2.1-L1', '13.2.1-L2'] }],
    tips: ['Frena primero con el pedal del freno y pisa el embrague al final.', 'Anticipa: una frenada larga y suave es mejor que una corta y fuerte.'],
  },
  {
    id: 'pendiente', title: 'Arranque en pendiente', objective: 'Salir en una cuesta del 8 % sin dejar caer el coche hacia atrás ni calar.', scenario: 'flat', gradePercent: 8, maxSeconds: 420,
    steps: ['Para el coche en la cuesta con el freno de mano puesto.', 'Mete primera, busca el punto de fricción con el freno de mano aún puesto y acelera.', 'Quita el freno de mano al notar que el coche «tira» y arranca.', 'Repite tres veces.'],
    criteria: [{ id: 'starts', label: 'Arranques en cuesta', kind: 'atLeast', metric: 'starts', value: 3 }, { id: 'stalls', label: 'Calados', kind: 'atMost', metric: 'stalls', value: 0 }, { id: 'back', label: 'Sin retroceder más de 0,5 m', kind: 'noFaults', ruleIds: ['13.2.2-E1'] }],
    tips: ['Si retrocede, vuelve a poner el freno de mano y repite con más gas.'],
  },
  {
    id: 'stop', title: 'STOP y ceda el paso', objective: 'Detenerte completamente ante la línea de un STOP y ceder el paso.', scenario: 'town', maxSeconds: 600,
    steps: ['Sal por la calle Mayor.', 'Antes de la línea del STOP frena y detén el coche del todo.', 'Mira a ambos lados y continúa cuando esté libre.', 'Haz al menos dos STOP.'],
    criteria: [{ id: 'stops', label: 'Paradas completas ante un STOP', kind: 'atLeast', metric: 'stopsAtStop', value: 2 }, { id: 'faults', label: 'Sin saltarte el STOP ni el ceda', kind: 'noFaults', ruleIds: ['11.5.2-L1', '11.4-E1'] }],
    tips: ['Detenerse es llegar a 0 km/h ante la línea; no vale «casi».'],
  },
  {
    id: 'semaforos', title: 'Semáforos', objective: 'Cruzar el cruce regulado con el semáforo en verde, sin saltarte el rojo ni el ámbar.', scenario: 'town', maxSeconds: 600,
    steps: ['Acércate al semáforo con velocidad moderada.', 'Con rojo, detente ante la línea y espera el verde.', 'Con ámbar, detente si puedes hacerlo con seguridad.', 'Cruza dos veces con el verde.'],
    criteria: [{ id: 'green', label: 'Cruces con el semáforo en verde', kind: 'atLeast', metric: 'greenCrossings', value: 2 }, { id: 'faults', label: 'Sin saltarte rojo ni ámbar', kind: 'noFaults', ruleIds: ['11.3-E1', '11.3-D3'] }],
    tips: ['Mira el semáforo con antelación: si lleva mucho en verde, prepárate para el ámbar.'],
  },
  {
    id: 'glorieta', title: 'Glorieta', objective: 'Entrar, circular y salir de una glorieta en el sentido correcto.', scenario: 'town', maxSeconds: 600,
    steps: ['Cede el paso a quien ya circula por la glorieta.', 'Circula dejando el centro a tu izquierda.', 'Señaliza la salida con el intermitente derecho y sal.'],
    criteria: [{ id: 'exit', label: 'Glorietas completadas', kind: 'atLeast', metric: 'roundaboutExits', value: 1 }, { id: 'faults', label: 'Sin circular en sentido contrario', kind: 'noFaults', ruleIds: ['7.3-E1'] }],
    tips: ['En la glorieta se circula en sentido contrario a las agujas del reloj.'],
  },
  {
    id: 'velocidad', title: 'Velocidad adecuada', objective: 'Conducir un minuto seguido sin superar el límite en 10 km/h.', scenario: 'town', maxSeconds: 600,
    steps: ['Mira las señales de límite de velocidad y las zonas 30.', 'Mantén una velocidad constante bajo el límite durante 60 s seguidos.'],
    criteria: [{ id: 'clean', label: 'Segundos seguidos sin exceso de velocidad', kind: 'atLeast', metric: 'cleanSecondsSpeed', value: 60 }, { id: 'meters', label: 'Distancia recorrida (m)', kind: 'atLeast', metric: 'metersDriven', value: 300 }, { id: 'faults', label: 'Sin faltas por velocidad', kind: 'noFaults', ruleIds: [...SPEED_FAULTS] }],
    tips: ['Un exceso de hasta 10 km/h no se califica, pero el límite sigue siendo el límite.'],
  },
];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
export { SPEED_FAULTS };
