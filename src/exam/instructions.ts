import type { Maneuver } from '../sim-core/road/types.ts';

/** Textos del examinador virtual (usted, imperativo). Formativos: no son las frases del examen oficial. */
export const ANNOUNCE_M = 90;
export const NOW_M = 30;

export const GREETING = 'Buenos días. Soy el examinador virtual. Esta prueba es formativa, no oficial. Antes de empezar le haré unas preguntas sobre el vehículo.';
export const START_TEXT = 'Cuando quiera, incorpórese a la circulación y siga recto hasta el primer cruce, donde le indicaré.';
export const KEEP_GOING = 'Continúe por esta calle; le iré indicando.';
export const END_TEXT = 'Hemos terminado el recorrido. Detenga el vehículo en un lugar seguro.';
export const ELIMINATORY_TEXT = 'Se ha producido una falta eliminatoria. Detenga el vehículo con seguridad: la prueba queda suspendida.';
export const ABORT_TEXT = 'Prueba interrumpida por el aspirante.';
export const TIME_LIMIT_TEXT = 'Se ha agotado el tiempo máximo de la prueba.';

export function junctionInstruction(m: Maneuver, stage: 'announce' | 'now'): string | null {
  if (m === 'left') return stage === 'announce' ? 'En el próximo cruce, gire a la izquierda.' : 'Ahora, gire a la izquierda.';
  if (m === 'right') return stage === 'announce' ? 'En el próximo cruce, gire a la derecha.' : 'Ahora, gire a la derecha.';
  if (m === 'straight') return stage === 'announce' ? 'En el próximo cruce, continúe recto.' : null;
  return null;
}

/** Peticiones del examinador cuando el aspirante no ha activado un mando necesario (a partir de la incidencia leve de la guía). */
export const REQUESTS: Readonly<Record<string, string>> = {
  '12.2-L1': 'Encienda las luces, por favor.',
  '12.3-L1': 'Encienda las luces de cruce, por favor.',
  '12.5-L2': 'Encienda la luz antiniebla, por favor.',
  '14.1-L1': 'Ponga el limpiaparabrisas, por favor.',
  '14.4-L1': 'Active el desempañado, por favor.',
  '2.3-E1': 'Abróchese el cinturón de seguridad, por favor.',
  '2.3-L1': 'Ajústese el cinturón de seguridad, por favor.',
  '2.2-L1': 'Regule los espejos retrovisores, por favor.',
  '14.3-L3': 'Cierre bien la puerta, por favor.',
};
