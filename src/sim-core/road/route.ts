import { Polyline } from './geometry.ts';
import type { RoadNetwork } from './network.ts';
import type { Vec2 } from './types.ts';

/** Ruta continua: alternancia carril, movimiento, carril… con una polilínea única para muestrear posición y rumbo por distancia. */
export class Route {
  readonly network: RoadNetwork;
  readonly ids: readonly string[];
  readonly line: Polyline;
  /** Distancia (m) a la que empieza cada tramo de `ids`. */
  readonly starts: readonly number[];

  constructor(network: RoadNetwork, ids: readonly string[]) {
    this.network = network;
    this.ids = ids;
    const pts: Vec2[] = [];
    const starts: number[] = [];
    let acc = 0;
    for (const id of ids) {
      const line = (network.lanes.get(id) ?? network.connections.get(id))?.line;
      if (line === undefined) throw new Error(`Id de ruta desconocido: ${id}`);
      starts.push(acc);
      for (const p of line.pts) {
        const last = pts[pts.length - 1];
        if (last === undefined || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) {
          if (last !== undefined) acc += Math.hypot(p[0] - last[0], p[1] - last[1]);
          pts.push(p);
        }
      }
    }
    this.line = new Polyline(pts);
    this.starts = starts;
  }

  get length(): number {
    return this.line.length;
  }

  /** Pose (x, y, rumbo) a la distancia `s` de la ruta. */
  pose(s: number): { x: number; y: number; psi: number } {
    const p = this.line.pointAt(s);
    return { x: p[0], y: p[1], psi: this.line.headingAt(s) };
  }

  /** Distancia a la que empieza el tramo `id` (carril o movimiento), o undefined si no está en la ruta. */
  startOf(id: string): number | undefined {
    const i = this.ids.indexOf(id);
    return i < 0 ? undefined : this.starts[i];
  }
}

/**
 * Ruta más corta (por longitud) entre dos carriles siguiendo los movimientos permitidos (Dijkstra). Devuelve `null` si no hay camino.
 * Cuesta O(N log N) en carriles; para la IA del tráfico se cachearán los resultados.
 */
export function findRoute(net: RoadNetwork, fromLane: string, toLane: string): Route | null {
  if (!net.lanes.has(fromLane) || !net.lanes.has(toLane)) return null;
  const dist = new Map<string, number>([[fromLane, 0]]);
  const prev = new Map<string, { lane: string; conn: string }>();
  const open = new Set<string>([fromLane]);
  const done = new Set<string>();
  while (open.size > 0) {
    let cur = '';
    let best = Infinity;
    for (const id of open) {
      const d = dist.get(id) as number;
      if (d < best) {
        best = d;
        cur = id;
      }
    }
    open.delete(cur);
    if (cur === toLane) break;
    done.add(cur);
    for (const c of net.connectionsFrom(cur)) {
      const next = c.data.to;
      if (done.has(next)) continue;
      const nd = best + c.line.length + c.toLane.line.length;
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd);
        prev.set(next, { lane: cur, conn: c.data.id });
        open.add(next);
      }
    }
  }
  if (!prev.has(toLane) && fromLane !== toLane) return null;
  const ids: string[] = [toLane];
  let at = toLane;
  while (at !== fromLane) {
    const p = prev.get(at) as { lane: string; conn: string };
    ids.push(p.conn, p.lane);
    at = p.lane;
  }
  return new Route(net, ids.reverse());
}
