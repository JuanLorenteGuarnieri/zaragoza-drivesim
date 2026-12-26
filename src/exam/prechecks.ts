import { Rng } from '../sim-core/traffic/rng.ts';

/** Preguntas previas a la marcha (comprobaciones 1.1). Formativas y de conocimiento general del vehículo: no son las del examen oficial. */
export interface PreCheck {
  readonly id: string;
  readonly question: string;
  readonly options: readonly string[];
  /** Índice de la opción correcta. */
  readonly correct: number;
}

export const PRECHECK_BANK: readonly PreCheck[] = [
  { id: 'oil', question: '¿Con qué se comprueba el nivel de aceite del motor?', options: ['Con la varilla de nivel', 'Con el manómetro de los neumáticos', 'Con el testigo de la batería', 'Mirando el depósito del lavaparabrisas'], correct: 0 },
  { id: 'tyres', question: '¿Qué debe comprobarse en los neumáticos antes de circular?', options: ['Solo el color', 'La presión y el estado de la banda de rodadura', 'Solo la marca', 'Nada si son nuevos'], correct: 1 },
  { id: 'handbrake', question: '¿Para qué sirve el freno de estacionamiento (de mano)?', options: ['Para aumentar la potencia', 'Para encender las luces', 'Para inmovilizar el vehículo estacionado', 'Para regular la dirección'], correct: 2 },
  { id: 'neutral', question: 'Antes de arrancar un coche manual, ¿cómo debe estar la palanca de cambios?', options: ['En marcha atrás siempre', 'En punto muerto (o con el embrague pisado)', 'En primera sin pisar el embrague', 'Es indiferente'], correct: 1 },
  { id: 'mirrors', question: 'Antes de iniciar la marcha, ¿cómo deben estar los espejos retrovisores?', options: ['Plegados', 'Cubiertos', 'Regulados para ver bien por detrás y a los lados', 'Orientados al techo'], correct: 2 },
  { id: 'oil-light', question: 'Si el testigo rojo de presión de aceite se enciende con el motor en marcha, ¿qué debe hacerse?', options: ['Ignorarlo', 'Detenerse con seguridad y parar el motor', 'Acelerar para que se apague', 'Encender las luces de emergencia y seguir'], correct: 1 },
  { id: 'belt', question: '¿Cuándo debe abrocharse el cinturón de seguridad?', options: ['Solo en autopista', 'Solo de noche', 'Antes de iniciar la marcha', 'Nunca en ciudad'], correct: 2 },
  { id: 'lights-check', question: '¿Qué se comprueba al accionar las luces, los intermitentes y el claxon antes de salir?', options: ['Que funcionan correctamente', 'El nivel de combustible', 'La presión de los neumáticos', 'La temperatura del motor'], correct: 0 },
];

/** Elige `n` preguntas distintas de forma determinista a partir de la semilla. */
export function pickChecks(seed: number, n = 2, bank: readonly PreCheck[] = PRECHECK_BANK): PreCheck[] {
  const rng = new Rng(seed * 7919 + 13);
  const pool = [...bank];
  const out: PreCheck[] = [];
  const target = Math.min(n, pool.length);
  while (out.length < target) out.push(pool.splice(rng.int(pool.length), 1)[0] as PreCheck);
  return out;
}

/** Preguntas falladas (sin contestar cuenta como fallada). */
export const gradeChecks = (picks: readonly PreCheck[], answers: readonly (number | null | undefined)[]): PreCheck[] => picks.filter((p, i) => answers[i] !== p.correct);
