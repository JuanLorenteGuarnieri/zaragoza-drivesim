import { Route } from '../sim-core/road/route.ts';
import type { RoadNetwork } from '../sim-core/road/network.ts';
import type { Maneuver } from '../sim-core/road/types.ts';
import { Rng } from '../sim-core/traffic/rng.ts';

/** Recorrido de examen. `official`: dura al menos los 25 min de la prueba real (criterio de la Fase 6); los demás son prácticas más cortas, no equivalentes. */
export interface ExamRouteSpec {
  readonly id: string;
  readonly title: string;
  readonly seed: number;
  readonly minSeconds: number;
  readonly startLane: string;
  readonly official: boolean;
}

export const EXAM_MIN_SECONDS = 25 * 60;

export const EXAM_ROUTES: readonly ExamRouteSpec[] = [
  { id: 'grid-a', title: 'Malla · recorrido A (≥ 25 min)', seed: 11, minSeconds: EXAM_MIN_SECONDS, startLane: 'H1_2f', official: true },
  { id: 'grid-b', title: 'Malla · recorrido B (≥ 25 min)', seed: 23, minSeconds: EXAM_MIN_SECONDS, startLane: 'H1_2f', official: true },
  { id: 'grid-c', title: 'Malla · recorrido C (≥ 25 min)', seed: 37, minSeconds: EXAM_MIN_SECONDS, startLane: 'H1_2f', official: true },
  { id: 'grid-mini', title: 'Malla · recorrido corto (5 min, NO cumple los 25 min)', seed: 5, minSeconds: 300, startLane: 'H1_2f', official: false },
];

export const examRouteById = (id: string): ExamRouteSpec | undefined => EXAM_ROUTES.find((r) => r.id === id);

/** Un punto de decisión: el movimiento por el que la ruta cruza un cruce. */
export interface Junction {
  readonly connId: string;
  readonly maneuver: Maneuver;
  readonly fromLane: string;
  readonly toLane: string;
  /** Distancia (m) a lo largo de la ruta a la que empieza el movimiento. */
  readonly startS: number;
}

export interface ExamRoute {
  readonly spec: ExamRouteSpec;
  readonly route: Route;
  readonly junctions: readonly Junction[];
  readonly estimatedSeconds: number;
}

/** Velocidad media estimada (m/s) con la que un conductor prudente recorre un tramo: el 65 % del límite. */
const cruiseMs = (limitKmh: number): number => (0.65 * limitKmh) / 3.6;
/** Segundos medios de espera por cruce con control (semáforo, STOP, ceda). */
const CONTROL_WAIT_S = 8;

function estimate(net: RoadNetwork, ids: readonly string[]): number {
  let s = 0;
  for (const id of ids) {
    const lane = net.lanes.get(id);
    if (lane !== undefined) s += lane.line.length / cruiseMs(net.speedLimitKmh(id, 0));
    else {
      const c = net.connections.get(id);
      if (c !== undefined) s += c.line.length / cruiseMs(25) + (c.data.control.kind === 'none' || c.data.control.kind === 'priority' ? 0 : CONTROL_WAIT_S);
    }
  }
  return s;
}

/**
 * Genera, de forma determinista a partir de la semilla, un recorrido por la red que dura al menos `minSeconds` (estimado) sin dar la vuelta en U ni
 * entrar en tramos sin salida. `from` permite continuar desde otro carril (cuando hay que alargar la ruta o rehacerla tras una desviación).
 */
export function generateExamRoute(net: RoadNetwork, spec: ExamRouteSpec, from?: { lane: string; minSeconds: number; salt?: number }): ExamRoute {
  const startLane = from?.lane ?? spec.startLane;
  const minSeconds = from?.minSeconds ?? spec.minSeconds;
  if (!net.lanes.has(startLane)) throw new Error(`Carril de salida desconocido: ${startLane}`);
  const rng = new Rng(spec.seed * 1009 + (from?.salt ?? 0));
  const ids: string[] = [startLane];
  const banned = new Set<string>();
  let lane = startLane;
  let last: Maneuver | null = null;
  let streak = 0;
  for (let guard = 0; guard < 5000 && estimate(net, ids) < minSeconds; guard++) {
    const options = net.connectionsFrom(lane).filter((c) => c.data.maneuver !== 'uturn' && !banned.has(c.data.id) && net.connectionsFrom(c.toLane.data.id).length > 0);
    if (options.length === 0) {
      if (ids.length < 3) break;
      banned.add(ids[ids.length - 2] as string);
      ids.length -= 2;
      lane = ids[ids.length - 1] as string;
      continue;
    }
    const w = options.map((c) => {
      const m = c.data.maneuver;
      const base = m === 'straight' ? 3 : 2;
      return m === last && streak >= 2 ? base * 0.15 : base;
    });
    const pick = options[rng.weighted(w)] as (typeof options)[number];
    streak = pick.data.maneuver === last ? streak + 1 : 1;
    last = pick.data.maneuver;
    ids.push(pick.data.id, pick.toLane.data.id);
    lane = pick.toLane.data.id;
  }
  const route = new Route(net, ids);
  const junctions: Junction[] = [];
  // OJO: `route.startOf(id)` devuelve la PRIMERA aparición; una ruta larga pasa varias veces por el mismo movimiento, así que se usa el índice.
  ids.forEach((id, i) => {
    const c = net.connections.get(id);
    if (c === undefined || net.connectionsFrom(c.fromLane.data.id).length < 2) return;
    junctions.push({ connId: id, maneuver: c.data.maneuver, fromLane: c.fromLane.data.id, toLane: c.toLane.data.id, startS: route.starts[i] as number });
  });
  return { spec, route, junctions, estimatedSeconds: estimate(net, ids) };
}
