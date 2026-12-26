import type { RoadNetwork } from '../road/network.ts';
import type { RoadContext } from '../road/rules.ts';
import type { RoadSnapshot } from './types.ts';

/** Convierte el contexto vial del motor de reglas en lo que lee el evaluador (con la maniobra del movimiento en curso). */
export function roadSnapshot(ctx: RoadContext, net: RoadNetwork): RoadSnapshot {
  const loc = ctx.location;
  const conn = loc !== null && loc.kind === 'connection' ? net.connections.get(loc.id) : undefined;
  return {
    laneId: loc !== null && loc.kind === 'lane' ? loc.id : null,
    connectionId: conn?.data.id ?? null,
    maneuver: conn?.data.maneuver ?? null,
    signal: ctx.next?.signal?.color ?? null,
    onRing: ctx.onRing,
    limitKmh: ctx.limitKmh,
    zone30: ctx.zone30,
    control: ctx.next?.kind ?? null,
    nextControlM: ctx.next === null ? null : ctx.next.distanceToStopLine,
  };
}
