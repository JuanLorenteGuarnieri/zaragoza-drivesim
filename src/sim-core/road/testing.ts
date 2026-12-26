import { RoadNetwork } from './network.ts';
import { Route } from './route.ts';
import { RuleEngine } from './rules.ts';
import type { Pedestrian, RuleEvent, VehicleState } from './rules.ts';
import { SignalSystem } from './signal.ts';
import { buildTestAvenue } from './synthetic-avenue.ts';
import { buildTestTown } from './synthetic.ts';

/** Soporte de pruebas de la Fase 3 (no forma parte del índice público): conducción cinemática sobre rutas y montajes de encuentro. */
export function townWorld() {
  const data = buildTestTown();
  const net = new RoadNetwork(data);
  const sig = new SignalSystem(data.signalPlans);
  return { data, net, sig };
}

export function avenueWorld() {
  const data = buildTestAvenue();
  const net = new RoadNetwork(data);
  const sig = new SignalSystem(data.signalPlans);
  return { data, net, sig };
}

export type Profile = (s: number, t: number) => number;
export interface Actor {
  readonly id: string;
  readonly route: Route;
  readonly s0: number;
  readonly prof: Profile;
  /** Pasar la intención (ids de la ruta) al motor. */
  readonly intent?: boolean;
  /** Campos adicionales del estado (intermitente, clase de vehículo…) en función de la posición en la ruta y del tiempo. */
  readonly extra?: (s: number, t: number) => Partial<VehicleState>;
}

/** Avanza a los actores en paralelo `seconds` y devuelve los eventos del PRIMERO (el jugador). */
export function driveMany(engine: RuleEngine, actors: readonly Actor[], t0: number, seconds: number, opts: { dt?: number; peds?: readonly Pedestrian[]; stopAtEnd?: boolean } = {}): RuleEvent[] {
  const dt = opts.dt ?? 1 / 30;
  const events: RuleEvent[] = [];
  const s = actors.map((a) => a.s0);
  let t = t0;
  engine.setPedestrians(opts.peds ?? []);
  for (let k = 0; k < seconds / dt; k++) {
    let allDone = true;
    actors.forEach((a, i) => {
      const si = s[i] as number;
      if (si >= a.route.length - 0.01) {
        return;
      }
      allDone = false;
      const v = a.prof(si, t);
      const p = a.route.pose(si);
      const r = engine.update(a.id, t, { x: p.x, y: p.y, psi: p.psi, speed: v, ...(a.intent === false ? {} : { intent: a.route.ids }), ...(a.extra?.(si, t) ?? {}) });
      if (a.id === actors[0]?.id) events.push(...r.events);
      s[i] = si + v * dt;
    });
    t += dt;
    if (opts.stopAtEnd !== false && allDone) break;
  }
  return events;
}

export function drive(engine: RuleEngine, route: Route, t0: number, s0: number, prof: Profile, seconds = 120): RuleEvent[] {
  return driveMany(engine, [{ id: 'player', route, s0, prof }], t0, seconds);
}

/**
 * Coloca al otro vehículo para que, cuando el jugador entre en su movimiento `playerConn`, le falten `ttc` s para llegar al punto de
 * conflicto con `otherConn`. Devuelve las posiciones iniciales y el instante de entrada del jugador (desde t = 0).
 */
export function meet(net: RoadNetwork, playerRoute: Route, playerConn: string, vPlayer: number, dBefore: number, otherRoute: Route, otherConn: string, vOther: number, ttc: number): { s0: number; sOther0: number; tEnter: number } {
  const sEnter = playerRoute.startOf(playerConn) as number;
  const s0 = Math.max(0, sEnter - dBefore);
  const tEnter = (sEnter - s0) / vPlayer;
  const cf = net.conflictsOf(playerConn).find((c) => c.b === otherConn);
  if (cf === undefined) throw new Error(`${playerConn} no tiene conflicto con ${otherConn}`);
  const sConfOther = (otherRoute.startOf(otherConn) as number) + cf.sB;
  return { s0, sOther0: sConfOther - vOther * (tEnter + ttc), tEnter };
}

export const kmh = (v: number): number => v / 3.6;

// ---------------------------------------------------------------- trayectorias libres (Fase 3b): cambios de carril, adelantamientos, paradas

/** Trayectoria de un vehículo: su estado en el instante `t`, o `null` si aún no existe. */
export type Track = (t: number) => VehicleState | null;

const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** Desplazamiento lateral suave de `yFrom` a `yTo` que empieza en `tStart` y dura `dur` s. */
export function shift(yFrom: number, yTo: number, tStart: number, dur: number): (t: number) => number {
  return (t) => yFrom + (yTo - yFrom) * smooth((t - tStart) / dur);
}

/** Vehículo que avanza hacia +x a velocidad `v` con ordenada `y(t)`; el rumbo sale de la pendiente de la trayectoria. */
export function eastbound(x0: number, y: (t: number) => number, v: number, extra: (t: number) => Partial<VehicleState> = () => ({})): Track {
  return (t) => ({ x: x0 + v * t, y: y(t), psi: Math.atan2((y(t + 1e-3) - y(t)) / 1e-3, v), speed: v, ...extra(t) });
}

/** Vehículo en línea recta con rumbo `psi` desde (x0, y0) a velocidad `v` (0 = parado). */
export function straight(x0: number, y0: number, psi: number, v: number, extra: (t: number) => Partial<VehicleState> = () => ({})): Track {
  return (t) => ({ x: x0 + v * Math.cos(psi) * t, y: y0 + v * Math.sin(psi) * t, psi, speed: v, ...extra(t) });
}

/** Avanza todas las trayectorias en paralelo y devuelve los eventos de TODOS (filtrar por `vehicleId`). */
export function walk(engine: RuleEngine, tracks: Readonly<Record<string, Track>>, t0: number, seconds: number, opts: { dt?: number; peds?: (t: number) => readonly Pedestrian[] } = {}): RuleEvent[] {
  const dt = opts.dt ?? 1 / 30;
  const events: RuleEvent[] = [];
  for (let k = 0; k <= seconds / dt; k++) {
    const t = t0 + k * dt;
    engine.setPedestrians(opts.peds?.(t) ?? []);
    for (const [id, track] of Object.entries(tracks)) {
      const st = track(t);
      if (st !== null) events.push(...engine.update(id, t, st).events);
    }
  }
  return events;
}
