import type { DgtRule, Incident } from './types.ts';

/** Conductas que el evaluador NO ha podido juzgar en esta sesión (documentación honesta de los límites; ver `docs/modules/dgt-evaluator.md` §4). */
export function notEvaluatedList(o: { sawLook: boolean; sawIndicator: boolean; sawControls: boolean; sawEnvironment: boolean; sawInstallation: boolean; unsupported: number; eventDriven: number }): string[] {
  const out: string[] = [];
  if (!o.sawLook) out.push('Observación antes de las maniobras (claves 3.1, 5.1, 7.1, 9.4): no hay seguimiento de la mirada en esta sesión.');
  if (!o.sawIndicator) out.push('Señalización con intermitentes: no se ha informado del estado del intermitente.');
  if (!o.sawControls) out.push('Manejo de mandos (sección 13): no se han informado acelerador, dirección y guiñada.');
  if (!o.sawEnvironment) out.push('Luces y accesorios según el entorno (secciones 12 y 14): no se ha informado del entorno ni de los mandos de luces.');
  if (!o.sawInstallation) out.push('Instalación en el vehículo (cinturón, espejos, puerta): no se ha informado.');
  out.push(`${o.eventDriven} faltas dependen del examinador virtual o de los agentes (Fase 6): comprobaciones previas, intervención del profesor, indicaciones, agentes y desconocimiento de mandos.`);
  out.push(`${o.unsupported} faltas del catálogo necesitan modelos que el simulador aún no tiene (adelantamiento completo, estacionamiento y cambio de sentido como maniobras, carriles interurbanos, túneles, señalización variable, etc.). Cada una indica su motivo en el catálogo.`);
  out.push('Las gravedades proceden de una guía de terceros basada en el documento de la DGT de septiembre de 2019; no se han verificado contra el PDF oficial (S-12).');
  return out;
}

const ADVICE: Readonly<Record<string, string>> = {
  speed: 'Ajusta la velocidad al límite en vigor: mira las señales R-301 y las zonas 30.',
  'red-light': 'Detente siempre ante la línea de detención con el semáforo en rojo y espera a que se ponga verde.',
  amber: 'Con el ámbar, detente si puedes hacerlo con seguridad; no aceleres para cruzar.',
  stop: 'En un STOP detén el vehículo por completo ante la línea antes de continuar.',
  yield: 'Cede el paso a los vehículos con prioridad y entra solo cuando tengas hueco de sobra.',
  pedestrian: 'Cede siempre el paso a peatones y ciclistas que cruzan o esperan para cruzar.',
  'wrong-way': 'Respeta el sentido de circulación; en las glorietas circula dejando el centro a tu izquierda.',
  stall: 'Practica el punto de fricción del embrague: suéltalo despacio al arrancar y acelera con suavidad.',
  collision: 'Aumenta la distancia a obstáculos y reduce la velocidad en maniobras; las colisiones son eliminatorias.',
  curb: 'Cuida la trayectoria en giros y estacionamientos para no subir al bordillo.',
  evasive: 'No obligues a otros usuarios a frenar de golpe: comprueba el espacio antes de incorporarte o cambiar de carril.',
  'loss-of-control': 'Modera la velocidad en curva y suaviza dirección y frenada para mantener el control.',
  'solid-line': 'No pises ni cruces las líneas continuas.',
  'lane-keeping': 'Mantén el vehículo centrado en el carril.',
  'lane-change-signal': 'Señaliza con antelación cada cambio de carril.',
  'lane-change-gap': 'Antes de cambiar de carril, comprueba que hay hueco suficiente y no obligues a frenar al de atrás.',
  'opposite-lane': 'No invadas el carril contrario sin motivo.',
  overtake: 'Adelanta solo donde esté permitido y con tiempo suficiente para completar la maniobra.',
  tailgating: 'Mantén al menos 2 segundos de separación con el vehículo de delante.',
  'cyclist-clearance': 'Al adelantar a un ciclista deja al menos 1,5 m de separación lateral.',
  indicator: 'Activa el intermitente con antelación en giros y al salir de una glorieta.',
  blocking: 'No entres en un cruce si no puedes salir de él.',
  stopping: 'No te detengas en pasos de peatones, carriles reservados ni donde lo prohíba una señal.',
  parking: 'Estaciona solo donde esté permitido.',
  'parking-position': 'Estaciona paralelo y pegado al bordillo.',
  'reserved-lane': 'No circules por carriles reservados para bus o bicicleta.',
  'no-entry': 'Respeta las señales de entrada prohibida.',
  'turn-ban': 'Respeta las señales de giro prohibido.',
  mandatory: 'Sigue las direcciones obligatorias que indican las señales.',
  arrow: 'Respeta las flechas del carril para elegir tu maniobra.',
  'parking-brake': 'Quita el freno de estacionamiento antes de iniciar la marcha.',
  observation: 'Mira por los espejos y por encima del hombro antes de cada maniobra.',
  seatbelt: 'Abróchate el cinturón y ajústalo antes de arrancar.', mirrors: 'Regula los espejos antes de iniciar la marcha.', 'door-start': 'Comprueba que las puertas están bien cerradas antes de arrancar.',
  lights: 'Enciende el alumbrado de cruce de noche y en los túneles.', 'high-beam': 'No uses las luces de carretera en poblado ni al cruzarte con otros vehículos.',
  'fog-light': 'Usa la antiniebla solo con niebla.', hazard: 'Las luces de emergencia son para vehículos inmovilizados o en peligro.', wipers: 'Pon el limpiaparabrisas con lluvia.', demist: 'Usa el desempañado y el parasol cuando los necesites.', horn: 'Usa el claxon solo para evitar un peligro.',
  'clutch-coast': 'No ruedes con el embrague pisado: suéltalo tras cada cambio.', 'throttle-jerk': 'Pisa el acelerador con progresividad.', 'wrong-gear': 'Elige la marcha según la velocidad y no llegues a regímenes muy altos ni muy bajos.',
  slow: 'Ajusta tu velocidad al ritmo del tráfico sin ir innecesariamente lento.', 'stop-unjustified': 'No te detengas sin motivo.', 'green-wait': 'Reanuda la marcha en cuanto el semáforo se ponga en verde y puedas hacerlo.', 'turn-speed': 'Reduce antes de girar en una intersección.',
  reverse: 'Limita la marcha atrás a lo imprescindible (menos de 15 m).', 'door-open': 'Mira por el espejo y por encima del hombro antes de abrir la puerta.', 'incorp-signal': 'Señaliza con el intermitente izquierdo antes de incorporarte.', 'ind-start': 'Activa el intermitente con antelación en giros y al salir de una glorieta.',
  'ind-early': 'No pongas el intermitente con demasiada antelación.', 'ind-kept': 'Mantén el intermitente hasta terminar el giro.', 'ind-ext': 'Apaga el intermitente al terminar la maniobra.', 'incorp-ext': 'Apaga el intermitente al terminar la incorporación.',
  'observation-incorp': 'Observa el tráfico antes de incorporarte.', 'stall-pb': 'Quita el freno de estacionamiento antes de arrancar.',
  'abrupt-brake': 'Frena con antelación y de forma progresiva.',
};

/** Recomendaciones (una por conducta, de las más graves a las menos; a igual gravedad, por orden de aparición) a partir de las incidencias. */
export function recommendationsFor(list: readonly Incident[], rules: ReadonlyMap<string, DgtRule>): string[] {
  const sev = { E: 3, D: 2, L: 1 } as const;
  const best = new Map<string, number>();
  for (const i of list) {
    const g = rules.get(i.ruleId)?.group;
    if (g === undefined) continue;
    best.set(g, Math.max(best.get(g) ?? 0, sev[i.severity]));
  }
  const out = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => ADVICE[g]).filter((x): x is string => x !== undefined);
  if (out.length === 0) return list.length === 0 ? ['Sin incidencias registradas: sigue practicando con distintos recorridos y condiciones de tráfico.'] : ['Revisa cada incidencia del informe y practica esa maniobra.'];
  return out;
}
