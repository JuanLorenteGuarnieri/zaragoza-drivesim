import { RuleEngine } from '../road/rules.ts';
import type { Pedestrian, RuleEvent, VehicleState } from '../road/rules-types.ts';
import type { Route } from '../road/route.ts';
import type { RoadNetwork } from '../road/network.ts';
import type { SignalSystem } from '../road/signal.ts';
import { roadSnapshot } from './frame.ts';
import type { Evaluator } from './evaluator.ts';
import type { EvaluationFrame, VehicleSnapshot } from './types.ts';

/** Soporte de pruebas de la Fase 5 (no forma parte del producto): reproduce trazas sobre el RuleEngine real y las pasa al evaluador. */
export function snapshot(over: Partial<VehicleSnapshot> = {}): VehicleSnapshot {
  return { x: 0, y: 0, psi: 0, speedKmh: 30, rpm: 2000, gear: 3, clutch: 0, brake: 0, parkingBrake: false, running: true, ...over };
}

export function frame(t: number, over: Omit<Partial<EvaluationFrame>, 'vehicle'> & { vehicle?: Partial<VehicleSnapshot> } = {}): EvaluationFrame {
  const { vehicle, ...rest } = over;
  return { t, vehicle: snapshot(vehicle), ...rest };
}

export interface ReplayHooks {
  readonly indicator?: (s: number, t: number) => VehicleState['indicator'];
  readonly look?: (t: number) => number | undefined;
  readonly peds?: readonly Pedestrian[];
  readonly parkingBrake?: (t: number) => boolean;
}

/** Conduce `route` a la velocidad `prof` con el RuleEngine real y alimenta al evaluador con cada fotograma. */
export function replayRoute(ev: Evaluator, net: RoadNetwork, sig: SignalSystem, route: Route, t0: number, s0: number, prof: (s: number, t: number) => number, seconds: number, hooks: ReplayHooks = {}): RuleEvent[] {
  const engine = new RuleEngine(net, sig);
  const dt = 1 / 30;
  const all: RuleEvent[] = [];
  let s = s0;
  engine.setPedestrians(hooks.peds ?? []);
  for (let k = 0; k < seconds / dt; k++) {
    const t = t0 + k * dt;
    if (s >= route.length - 0.01) break;
    const v = prof(s, t);
    const p = route.pose(s);
    const ind = hooks.indicator?.(s, t);
    const r = engine.update('player', t, { x: p.x, y: p.y, psi: p.psi, speed: v, intent: route.ids, ...(ind !== undefined ? { indicator: ind } : {}) });
    all.push(...r.events);
    const look = hooks.look?.(t);
    ev.observe({
      t,
      vehicle: snapshot({ x: p.x, y: p.y, psi: p.psi, speedKmh: v * 3.6, parkingBrake: hooks.parkingBrake?.(t) ?? false, ...(ind !== undefined ? { indicator: ind } : {}) }),
      road: roadSnapshot(r.context, net),
      ruleEvents: r.events,
      ...(look !== undefined ? { lookYawDeg: look } : {}),
    });
    s += v * dt;
  }
  return all;
}
