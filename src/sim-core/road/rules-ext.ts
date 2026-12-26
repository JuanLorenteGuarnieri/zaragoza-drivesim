import { signEffect } from './catalog.ts';
import { angleDiff, Polyline } from './geometry.ts';
import type { LaneRef, LocateResult, RoadNetwork } from './network.ts';
import type { Emit, Indicator, Pedestrian, VehicleKind, VehicleState } from './rules-types.ts';
import type { LaneSide } from './types.ts';

/**
 * Detectores de la Fase 3b (ADR-0013). Observan a cada vehículo respecto al carril en que circula («carril propio», que no cambia solo porque
 * `locate` lo asigne al carril contrario durante un adelantamiento) y a los demás vehículos registrados. Producen OBSERVACIONES con
 * evidencia, no categorías DGT.
 *
 * 🟡 Todos los umbrales de `LANE_RULE_CONSTANTS` son HIPÓTESIS de trabajo (heurísticos de nivel B del evaluador, `dgt-evaluator.md` §4): el
 * reglamento dice «con antelación suficiente», «distancia de seguridad», «separación lateral»… sin fijar siempre una cifra. Cada uno debe
 * contrastarse con el criterio DGT al transcribir S-12 y calibrarse con trazas reales (Fase 5).
 */
export const LANE_RULE_CONSTANTS = {
  halfWidth: 0.9,
  length: 4,
  /** Solape (m) del cuerpo del vehículo con una línea a partir del cual se considera que la pisa. */
  straddleTolerance: 0.1,
  solidLineSeconds: 0.4,
  keepingSeconds: 3,
  kerbKeepingSeconds: 2,
  /** Antelación mínima (s) del intermitente antes de iniciar el giro o el cambio de carril, y margen para considerar que «ya estaba puesto». */
  indicatorLeadSeconds: 1,
  indicatorStartTolerance: 0.5,
  /** Hueco mínimo (m) y separación temporal mínima (s) con el seguidor o el precedente en el carril de destino. */
  laneChangeMinGap: 3,
  laneChangeMinHeadway: 1,
  overtakeLookAhead: 60,
  /** Tiempo (s) que se supone necesario para completar un adelantamiento por el carril contrario. */
  overtakeClearSeconds: 8,
  overtakeNearIntersection: 30,
  overtakeNearCrossing: 20,
  stoppedSpeed: 0.3,
  movingSpeed: 0.5,
  stopDwellSeconds: 3,
  /** 🟡 Parada → estacionamiento: se toma el umbral de 2 minutos del criterio 9.4 del examen (`dgt-evaluator.md`); la definición legal exige contrastar el RGC. */
  parkedSeconds: 120,
  blockingDwellSeconds: 3,
  conflictReach: 4,
  queueGap: 15,
  controlApproach: 40,
  tailgateMinSpeed: 5,
  tailgateHeadway: 1,
  tailgateSevere: 0.5,
  tailgateHold: 3,
  tailgateRearm: 1.5,
  parkingMaxKerbGap: 0.5,
  parkingMaxHeadingDeg: 10,
  /** 🟡 Separación lateral reglamentaria al adelantar a un ciclista (RGC): 1,5 m. */
  cyclistGap: 1.5,
  cyclistHalfWidth: 0.35,
  cyclistWindowBehind: 3,
  cyclistWindowAhead: 8,
  cyclistRepeatSeconds: 10,
} as const;
const C = LANE_RULE_CONSTANTS;

/** Lo que el detector necesita de los demás vehículos (lo cumple el estado interno del motor). */
export interface OtherVehicle {
  readonly loc: LocateResult | null;
  readonly state: VehicleState;
}

interface Episode {
  readonly since: number;
  emitted: boolean;
  /** Parte del episodio transcurrió invadiendo el carril contrario (adelantamiento): no es un fallo de mantenimiento del carril. */
  legit: boolean;
}

interface Frame {
  readonly lane: LaneRef;
  readonly s: number;
  /** Desplazamiento lateral del centro del vehículo respecto al eje del carril (+ izquierda). */
  readonly d: number;
}

interface X {
  indicatorKnown: boolean;
  indicator: Indicator;
  indicatorSince: number;
  ownLane: string | null;
  straddle: Map<string, Episode>;
  invading: boolean;
  overtaking: boolean;
  connId: string | null;
  reservedLane: string | null;
  signLane: string | null;
  signsSeen: Set<string>;
  stoppedSince: number | null;
  stopFlags: Set<string>;
  tailSince: number | null;
  tailLevel: number;
  cyclistLast: Map<string, number>;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const opposite = (side: LaneSide): LaneSide => (side === 'left' ? 'right' : 'left');
const BUS_LANE_ALLOWED: readonly VehicleKind[] = ['bus', 'emergency'];
const BIKE_LANE_ALLOWED: readonly VehicleKind[] = ['bicycle', 'emergency'];

export class LaneRules {
  private readonly net: RoadNetwork;
  private readonly vehicles = new Map<string, X>();
  private readonly crossingLines = new Map<string, { line: Polyline; width: number }>();

  constructor(net: RoadNetwork) {
    this.net = net;
    for (const c of net.data.crossings) this.crossingLines.set(c.id, { line: new Polyline(c.geometry), width: c.width });
  }

  forget(id: string): void {
    this.vehicles.delete(id);
  }

  private get(id: string): X {
    let x = this.vehicles.get(id);
    if (x === undefined) {
      x = { indicatorKnown: false, indicator: null, indicatorSince: 0, ownLane: null, straddle: new Map(), invading: false, overtaking: false, connId: null, reservedLane: null, signLane: null, signsSeen: new Set(), stoppedSince: null, stopFlags: new Set(), tailSince: null, tailLevel: 0, cyclistLast: new Map() };
      this.vehicles.set(id, x);
    }
    return x;
  }

  /** Ejecuta todos los detectores. Devuelve si el vehículo está invadiendo el carril contrario (el motor lo usa para no confundirlo con «sentido contrario»). */
  update(id: string, t: number, state: VehicleState, loc: LocateResult | null, others: ReadonlyMap<string, OtherVehicle>, users: readonly Pedestrian[], emit: Emit): { invading: boolean } {
    const x = this.get(id);
    this.trackIndicator(x, t, state);
    const prevOwn = x.ownLane;
    this.trackOwnLane(x, state, loc);
    const frame = this.frameOf(x, state);
    this.lateral(x, id, t, state, frame, prevOwn, others, emit);
    this.reservedLanes(x, state, loc, emit);
    this.signs(x, state, loc, emit);
    this.connectionEntry(x, t, state, loc, emit);
    this.stationary(x, id, t, state, loc, frame, others, emit);
    this.tailgating(x, id, t, state, frame, others, emit);
    this.cyclists(x, t, state, users, emit);
    return { invading: x.invading };
  }

  // ------------------------------------------------------------------ seguimiento de estado

  private trackIndicator(x: X, t: number, state: VehicleState): void {
    if (state.indicator === undefined) return;
    if (!x.indicatorKnown) {
      x.indicatorKnown = true;
      x.indicator = state.indicator;
      x.indicatorSince = state.indicator === null ? t : t - 1000; // visto por primera vez con el intermitente puesto: se supone que ya lo estaba
    } else if (state.indicator !== x.indicator) {
      x.indicator = state.indicator;
      x.indicatorSince = t;
    }
  }

  /** ¿Está puesto `side` desde antes de `by` (s) más la tolerancia? Si el intermitente no se observa, no se juzga (true). */
  private signalled(x: X, state: VehicleState, side: LaneSide, by: number): boolean {
    if (state.indicator === undefined) return true;
    return x.indicator === side && x.indicatorSince <= by + C.indicatorStartTolerance;
  }

  /**
   * «Carril propio»: el último carril en el que el rumbo coincide con el sentido de la marcha. Se conserva mientras el vehículo siga alineado
   * con él, aunque `locate` lo sitúe en el carril contrario (adelantamiento): así un adelantamiento no parece circular en sentido contrario.
   */
  private trackOwnLane(x: X, state: VehicleState, loc: LocateResult | null): void {
    if (loc !== null && loc.kind === 'lane' && loc.headingDiff <= Math.PI / 2) {
      x.ownLane = loc.id;
      return;
    }
    if (loc !== null && loc.kind === 'connection') {
      x.ownLane = null;
      return;
    }
    if (x.ownLane === null) return;
    const lane = this.net.lanes.get(x.ownLane) as LaneRef;
    const p = lane.line.project(state.x, state.y);
    const hd = Math.abs(angleDiff(state.psi, lane.line.headingAt(p.s)));
    if (!(hd <= Math.PI / 3 && p.dist <= 6 && p.s > 0.01 && p.s < lane.line.length - 0.01)) x.ownLane = null;
  }

  private frameOf(x: X, state: VehicleState): Frame | null {
    if (x.ownLane === null) return null;
    const lane = this.net.lanes.get(x.ownLane) as LaneRef;
    const p = lane.line.project(state.x, state.y);
    return { lane, s: p.s, d: p.d };
  }

  /** Posición s del otro vehículo en `lane`, si circula por él (por su carril propio o por el que lo localiza), o null. */
  private sOnLane(lane: LaneRef, oid: string, ov: OtherVehicle): number | null {
    const own = this.vehicles.get(oid)?.ownLane ?? (ov.loc !== null && ov.loc.kind === 'lane' ? ov.loc.id : null);
    const here = ov.loc !== null && ov.loc.kind === 'lane' && ov.loc.id === lane.data.id;
    if (own !== lane.data.id && !here) return null;
    return lane.line.project(ov.state.x, ov.state.y).s;
  }

  /** Línea entre el carril y su vecino: la del propio carril o, si no la declara, la del carril contiguo (por su lado homólogo). */
  private lineBetween(laneId: string, side: LaneSide, s: number, state: VehicleState): 'solid' | 'dashed' | 'none' {
    const own = this.net.lineAt(laneId, side, s);
    if (own !== 'none') return own;
    const nb = this.net.neighbor(laneId, side);
    const nlane = nb === undefined ? undefined : this.net.lanes.get(nb.laneId);
    if (nb === undefined || nlane === undefined) return 'none';
    const ns = nlane.line.project(state.x, state.y).s;
    return this.net.lineAt(nb.laneId, nb.sameDirection ? opposite(side) : side, ns);
  }

  // ------------------------------------------------------------------ líneas, cambios de carril y adelantamientos

  private lateral(x: X, id: string, t: number, state: VehicleState, frame: Frame | null, prevOwn: string | null, others: ReadonlyMap<string, OtherVehicle>, emit: Emit): void {
    const hw = state.halfWidth ?? C.halfWidth;
    const moving = state.speed > 1;

    // (1) invasión del carril contrario (se evalúa antes que el pisado de línea: el pisado necesita saberlo)
    const nbL = frame === null ? undefined : this.net.neighbor(frame.lane.data.id, 'left');
    const nowInvading = frame !== null && nbL !== undefined && !nbL.sameDirection && frame.d > frame.lane.data.width / 2 && moving;
    if (frame !== null && nowInvading && !x.invading) {
      x.invading = true;
      this.beginInvasion(x, id, t, state, frame, nbL.laneId, others, emit);
    } else if (x.invading && (frame === null || frame.d < frame.lane.data.width / 2 - 0.3)) {
      x.invading = false;
      x.overtaking = false;
    }

    // (2) cambio de carril consumado: el centro del vehículo pasa al carril contiguo del mismo sentido
    if (prevOwn !== null && x.ownLane !== null && prevOwn !== x.ownLane) this.laneChange(x, id, t, state, prevOwn, others, emit);

    // (3) vehículo a caballo de una línea (se mantiene entre cambios de carril: la clave es la frontera física, no el carril)
    const active = new Set<string>();
    if (frame !== null && moving) {
      const lane = frame.lane;
      const w = lane.data.width;
      for (const side of ['left', 'right'] as const) {
        const overlap = side === 'left' ? frame.d + hw - w / 2 : -(frame.d - hw) - w / 2;
        if (overlap <= C.straddleTolerance) continue;
        const nb = this.net.neighbor(lane.data.id, side);
        const key = nb === undefined ? `${lane.data.id}:${side}` : [lane.data.id, nb.laneId].sort().join('|');
        active.add(key);
        let ep = x.straddle.get(key);
        if (ep === undefined) {
          ep = { since: t, emitted: false, legit: false };
          x.straddle.set(key, ep);
        }
        if (x.invading && nb !== undefined && !nb.sameDirection) ep.legit = true;
        const line = this.lineBetween(lane.data.id, side, frame.s, state);
        const dur = t - ep.since;
        if (line === 'solid') {
          if (!ep.emitted && dur >= C.solidLineSeconds) {
            ep.emitted = true;
            emit('SOLID_LINE_CROSSED', { side, sameDirection: nb === undefined || nb.sameDirection ? 1 : 0, overlapM: round2(overlap), seconds: round1(dur) });
          }
        } else if (lane.data.kind === 'driving' && !ep.emitted && !ep.legit && dur >= (nb === undefined ? C.kerbKeepingSeconds : C.keepingSeconds)) {
          ep.emitted = true;
          emit('LANE_KEEPING', { side, line, overlapM: round2(overlap), seconds: round1(dur) });
        }
      }
    }
    for (const k of [...x.straddle.keys()]) if (!active.has(k)) x.straddle.delete(k);
  }

  private laneChange(x: X, id: string, t: number, state: VehicleState, from: string, others: ReadonlyMap<string, OtherVehicle>, emit: Emit): void {
    const to = x.ownLane as string;
    const nbL = this.net.neighbor(from, 'left');
    const nbR = this.net.neighbor(from, 'right');
    const side: LaneSide | null = nbL !== undefined && nbL.sameDirection && nbL.laneId === to ? 'left' : nbR !== undefined && nbR.sameDirection && nbR.laneId === to ? 'right' : null;
    if (side === null) return;
    const fromLane = this.net.lanes.get(from) as LaneRef;
    const toLane = this.net.lanes.get(to) as LaneRef;
    const key = [from, to].sort().join('|');
    const ep = x.straddle.get(key);
    const sFrom = fromLane.line.project(state.x, state.y).s;

    if (this.lineBetween(from, side, sFrom, state) === 'solid' && ep?.emitted !== true) {
      if (ep !== undefined) ep.emitted = true;
      emit('SOLID_LINE_CROSSED', { side, sameDirection: 1, overlapM: 0, seconds: 0 });
    }
    if (!this.signalled(x, state, side, ep?.since ?? t)) {
      emit('LANE_CHANGE_NO_SIGNAL', { side, indicator: x.indicator ?? 'off', leadSeconds: round1(Math.max(0, (ep?.since ?? t) - x.indicatorSince)) });
    }

    // hueco en el carril de destino
    const myS = toLane.line.project(state.x, state.y).s;
    const myLen = state.length ?? C.length;
    for (const [oid, ov] of others) {
      if (oid === id) continue;
      const os = this.sOnLane(toLane, oid, ov);
      if (os === null) continue;
      const olen = ov.state.length ?? C.length;
      const ahead = os >= myS;
      const gap = Math.abs(os - myS) - (myLen + olen) / 2;
      const follower = ahead ? state.speed : ov.state.speed; // quien viene detrás es quien tiene que frenar
      const headway = gap / Math.max(follower, 0.5);
      if (gap < C.laneChangeMinGap || headway < C.laneChangeMinHeadway) {
        emit('LANE_CHANGE_UNSAFE', { other: oid, where: ahead ? 'ahead' : 'behind', gapM: round1(gap), headwaySeconds: round1(headway) });
        break;
      }
    }

    // adelantamiento por la izquierda en el mismo sentido (hay un vehículo más lento delante en el carril de origen)
    if (side === 'left') {
      const target = this.slowerAhead(id, state, fromLane, sFrom, others);
      if (target !== null) {
        x.overtaking = true;
        const reasons = this.overtakeReasons(fromLane, sFrom, state, this.lineBetween(from, 'left', sFrom, state) === 'solid');
        if (reasons.length > 0) emit('OVERTAKE_FORBIDDEN', { reasons: reasons.join(', '), target: target.id, gapM: round1(target.gap) });
      }
    } else x.overtaking = false;
  }

  private beginInvasion(x: X, id: string, t: number, state: VehicleState, frame: Frame, oppositeLane: string, others: ReadonlyMap<string, OtherVehicle>, emit: Emit): void {
    const lane = frame.lane;
    const key = [lane.data.id, oppositeLane].sort().join('|');
    const since = x.straddle.get(key)?.since ?? t;
    if (!this.signalled(x, state, 'left', since)) emit('LANE_CHANGE_NO_SIGNAL', { side: 'left', into: 'opposite', indicator: x.indicator ?? 'off', leadSeconds: round1(Math.max(0, since - x.indicatorSince)) });

    const target = this.slowerAhead(id, state, lane, frame.s, others);
    if (target === null) {
      emit('OPPOSITE_LANE_INVASION', { reason: 'sin vehículo que adelantar', speedKmh: round1(state.speed * 3.6) });
      return;
    }
    x.overtaking = true;
    const reasons = this.overtakeReasons(lane, frame.s, state, this.lineBetween(lane.data.id, 'left', frame.s, state) === 'solid');
    if (reasons.length > 0) emit('OVERTAKE_FORBIDDEN', { reasons: reasons.join(', '), target: target.id, gapM: round1(target.gap) });

    // tráfico de frente: ¿da tiempo a completar el adelantamiento?
    const opp = this.net.lanes.get(oppositeLane) as LaneRef;
    for (const [oid, ov] of others) {
      if (oid === id || ov.loc === null || ov.loc.kind !== 'lane' || ov.loc.id !== opp.data.id) continue;
      const gap = lane.line.project(ov.state.x, ov.state.y).s - frame.s;
      if (gap <= 0) continue; // ya lo hemos pasado
      const closing = state.speed + ov.state.speed;
      if (gap < closing * C.overtakeClearSeconds) {
        emit('OVERTAKE_ONCOMING', { other: oid, gapM: round1(gap), closingKmh: round1(closing * 3.6), neededSeconds: C.overtakeClearSeconds, availableSeconds: round1(gap / Math.max(closing, 0.5)) });
        return;
      }
    }
  }

  /** Vehículo más cercano por delante en el carril y más lento que nosotros (a quien se estaría adelantando). */
  private slowerAhead(id: string, state: VehicleState, lane: LaneRef, myS: number, others: ReadonlyMap<string, OtherVehicle>): { id: string; gap: number } | null {
    let best: { id: string; gap: number } | null = null;
    for (const [oid, ov] of others) {
      if (oid === id) continue;
      const os = this.sOnLane(lane, oid, ov);
      if (os === null) continue;
      const gap = os - myS;
      if (gap > 0 && gap <= C.overtakeLookAhead && ov.state.speed < state.speed - 0.5 && (best === null || gap < best.gap)) best = { id: oid, gap };
    }
    return best;
  }

  private overtakeReasons(lane: LaneRef, s: number, state: VehicleState, solid: boolean): string[] {
    const r: string[] = [];
    const rs = this.net.restrictionsAt(lane.data.id, s);
    if (rs.noOvertaking !== null) r.push(`señal ${rs.noOvertaking}`);
    if (solid) r.push('línea continua');
    if (lane.line.length - s < C.overtakeNearIntersection && this.net.connectionsFrom(lane.data.id).length > 0) r.push('intersección');
    for (const { line } of this.crossingLines.values()) {
      if (line.project(state.x, state.y).dist < C.overtakeNearCrossing) {
        r.push('paso de peatones');
        break;
      }
    }
    return r;
  }

  // ------------------------------------------------------------------ carriles reservados

  private reservedLanes(x: X, state: VehicleState, loc: LocateResult | null, emit: Emit): void {
    if (loc === null || loc.kind !== 'lane' || loc.headingDiff > Math.PI / 2) {
      x.reservedLane = null;
      return;
    }
    const lane = this.net.lanes.get(loc.id) as LaneRef;
    const k = lane.data.kind;
    if (k !== 'bus' && k !== 'bike') {
      x.reservedLane = null;
      return;
    }
    if (x.reservedLane === loc.id) return;
    x.reservedLane = loc.id;
    const kind = state.kind ?? 'car';
    if (!(k === 'bus' ? BUS_LANE_ALLOWED : BIKE_LANE_ALLOWED).includes(kind)) emit('RESERVED_LANE_USE', { laneKind: k, vehicleKind: kind, speedKmh: round1(state.speed * 3.6) });
  }

  // ------------------------------------------------------------------ señales de entrada prohibida

  private signs(x: X, state: VehicleState, loc: LocateResult | null, emit: Emit): void {
    if (loc === null || loc.kind !== 'lane' || loc.headingDiff > Math.PI / 2) return;
    if (x.signLane !== loc.id) {
      x.signLane = loc.id;
      x.signsSeen = new Set();
    }
    for (const sign of this.net.signsOnLane(loc.id)) {
      if (sign.s > loc.s) break;
      if (x.signsSeen.has(sign.id)) continue;
      x.signsSeen.add(sign.id);
      if (signEffect(sign.code)?.kind === 'no-entry' && (state.kind ?? 'car') !== 'emergency') emit('PROHIBITED_ENTRY', { sign: sign.code, speedKmh: round1(state.speed * 3.6) });
    }
  }

  // ------------------------------------------------------------------ al entrar en un movimiento: giros, direcciones, flechas, intermitente

  private connectionEntry(x: X, t: number, state: VehicleState, loc: LocateResult | null, emit: Emit): void {
    if (loc === null || loc.kind !== 'connection') {
      x.connId = null;
      return;
    }
    if (x.connId === loc.id) return;
    x.connId = loc.id;
    const conn = this.net.connections.get(loc.id);
    if (conn === undefined) return;
    const m = conn.data.maneuver;
    const rules = this.net.junctionRules(conn.data.from);
    const banned = rules.noTurn.get(m);
    if (banned !== undefined) emit('PROHIBITED_TURN', { sign: banned, maneuver: m }, loc.id);
    if (rules.mandatory !== null && !rules.mandatory.allowed.has(m)) emit('MANDATORY_DIRECTION', { signs: rules.mandatory.codes.join(', '), maneuver: m, allowed: [...rules.mandatory.allowed].join(', ') }, loc.id);
    const arrows = this.net.arrowManeuvers(conn.data.from);
    if (arrows !== null && !arrows.has(m)) emit('LANE_ARROW_VIOLATION', { maneuver: m, allowed: [...arrows].join(', ') }, loc.id);

    if (state.indicator === undefined) return;
    let required: 'left' | 'right' | null = m === 'left' || m === 'uturn' ? 'left' : m === 'right' ? 'right' : null;
    const exitingRing = conn.fromLane.data.ringOf !== undefined && conn.toLane.data.ringOf === undefined;
    const enteringRing = conn.fromLane.data.ringOf === undefined && conn.toLane.data.ringOf !== undefined;
    if (exitingRing) required = 'right';
    else if (enteringRing) required = null; // 🟡 entrar en la glorieta no exige intermitente; sí salir (a contrastar con el RGC)
    if (required === null) return;
    const on = x.indicator === required && t - x.indicatorSince >= C.indicatorLeadSeconds;
    if (!on) emit('INDICATOR_MISSING', { required, maneuver: m, indicator: x.indicator ?? 'off', onSeconds: round1(x.indicator === required ? t - x.indicatorSince : 0), neededSeconds: C.indicatorLeadSeconds }, loc.id);
  }

  // ------------------------------------------------------------------ paradas, estacionamiento e intersección bloqueada

  private stationary(x: X, id: string, t: number, state: VehicleState, loc: LocateResult | null, frame: Frame | null, others: ReadonlyMap<string, OtherVehicle>, emit: Emit): void {
    if (state.speed > C.movingSpeed) {
      x.stoppedSince = null;
      x.stopFlags.clear();
      return;
    }
    if (state.speed >= C.stoppedSpeed && x.stoppedSince === null) return; // aún rodando
    x.stoppedSince ??= t;
    const dwell = t - x.stoppedSince;
    const once = (flag: string, fn: () => void): void => {
      if (x.stopFlags.has(flag)) return;
      x.stopFlags.add(flag);
      fn();
    };
    const kind = state.kind ?? 'car';
    if (kind === 'emergency') return;

    // dentro de un cruce, junto a un punto de conflicto
    if (loc !== null && loc.kind === 'connection' && dwell >= C.blockingDwellSeconds) {
      const conn = this.net.connections.get(loc.id);
      if (conn !== undefined && conn.data.permissive !== true) {
        const near = this.net.conflictsOf(loc.id).find((c) => Math.abs(c.sA - loc.s) <= C.conflictReach);
        if (near !== undefined) once('blocking', () => emit('BLOCKING_INTERSECTION', { seconds: round1(dwell), conflictWith: near.b, conflictKind: near.kind }, loc.id));
      }
    }

    const lane = frame?.lane ?? (loc !== null && loc.kind === 'lane' ? (this.net.lanes.get(loc.id) as LaneRef) : undefined);
    if (lane === undefined) return;
    const s = frame?.s ?? (loc as LocateResult).s;

    // sobre un paso de peatones
    if (dwell >= C.stopDwellSeconds) {
      for (const [crId, { line, width }] of this.crossingLines) {
        if (line.project(state.x, state.y).dist <= width / 2 + 1) {
          once('crosswalk', () => emit('STOPPED_PROHIBITED', { where: 'paso de peatones', crossing: crId, seconds: round1(dwell) }));
          break;
        }
      }
    }

    const queued = this.isQueued(id, lane, s, state, others);
    const rs = this.net.restrictionsAt(lane.data.id, s);
    if (dwell >= C.stopDwellSeconds && !queued) {
      if (lane.data.kind === 'bus' && !BUS_LANE_ALLOWED.includes(kind)) once('bus-lane', () => emit('STOPPED_PROHIBITED', { where: 'carril bus', seconds: round1(dwell) }));
      if (this.net.busStopAt(lane.data.id, s) && !BUS_LANE_ALLOWED.includes(kind)) once('bus-stop', () => emit('STOPPED_PROHIBITED', { where: 'parada de autobús', seconds: round1(dwell) }));
      if (rs.noStopping !== null) once('no-stopping', () => emit('STOPPED_PROHIBITED', { where: `señal ${rs.noStopping}`, seconds: round1(dwell) }));
    }
    if (dwell >= C.parkedSeconds && !queued) {
      if (rs.noParking !== null) once('no-parking', () => emit('PARKED_PROHIBITED', { where: `señal ${rs.noParking}`, seconds: round1(dwell) }));
      else if (lane.data.kind === 'driving') once('travel-lane', () => emit('PARKED_PROHIBITED', { where: 'carril de circulación', seconds: round1(dwell) }));
    }

    // colocación en un carril de aparcamiento: pegado al bordillo (derecha) y paralelo
    if (lane.data.kind === 'parking' && frame !== null && dwell >= C.stopDwellSeconds) {
      const hw = state.halfWidth ?? C.halfWidth;
      const kerbGap = frame.d - hw + lane.data.width / 2;
      const headingDeg = (Math.abs(angleDiff(state.psi, lane.line.headingAt(frame.s))) * 180) / Math.PI;
      if (kerbGap > C.parkingMaxKerbGap || headingDeg > C.parkingMaxHeadingDeg) {
        once('parking-position', () => emit('PARKING_POSITION', { kerbGapM: round2(kerbGap), headingDeg: round1(headingDeg), maxKerbGapM: C.parkingMaxKerbGap, maxHeadingDeg: C.parkingMaxHeadingDeg }));
      }
    }
  }

  /** ¿Está detenido por tráfico? Hay otro vehículo delante, muy cerca, o espera ante un control de la intersección. */
  private isQueued(id: string, lane: LaneRef, s: number, state: VehicleState, others: ReadonlyMap<string, OtherVehicle>): boolean {
    for (const [oid, ov] of others) {
      if (oid === id) continue;
      const os = this.sOnLane(lane, oid, ov);
      if (os !== null && os > s && os - s - ((state.length ?? C.length) + (ov.state.length ?? C.length)) / 2 <= C.queueGap) return true;
    }
    const remaining = lane.line.length - s;
    return remaining <= C.controlApproach && this.net.connectionsFrom(lane.data.id).some((c) => c.data.control.kind === 'stop' || c.data.control.kind === 'yield' || c.data.control.kind === 'signal');
  }

  // ------------------------------------------------------------------ distancia de seguridad

  private tailgating(x: X, id: string, t: number, state: VehicleState, frame: Frame | null, others: ReadonlyMap<string, OtherVehicle>, emit: Emit): void {
    // fuera de su carril (adelantando, cambiando) el precedente ya no está delante de él
    if (frame === null || state.speed < C.tailgateMinSpeed || Math.abs(frame.d) > frame.lane.data.width / 2) {
      x.tailSince = null;
      x.tailLevel = 0;
      return;
    }
    let best: { id: string; gap: number } | null = null;
    for (const [oid, ov] of others) {
      if (oid === id) continue;
      const os = this.sOnLane(frame.lane, oid, ov);
      if (os === null || os <= frame.s) continue;
      const gap = os - frame.s - ((state.length ?? C.length) + (ov.state.length ?? C.length)) / 2;
      if (best === null || gap < best.gap) best = { id: oid, gap };
    }
    if (best === null) {
      x.tailSince = null;
      x.tailLevel = 0;
      return;
    }
    const headway = best.gap / state.speed;
    if (headway >= C.tailgateRearm) {
      x.tailSince = null;
      x.tailLevel = 0;
      return;
    }
    if (headway >= C.tailgateHeadway) return;
    x.tailSince ??= t;
    if (t - x.tailSince < C.tailgateHold) return;
    const level = headway < C.tailgateSevere ? 2 : 1;
    if (level > x.tailLevel) {
      x.tailLevel = level;
      emit('TAILGATING', { other: best.id, headwaySeconds: round2(headway), gapM: round1(best.gap), speedKmh: round1(state.speed * 3.6), level });
    }
  }

  // ------------------------------------------------------------------ ciclistas: separación lateral al adelantar

  private cyclists(x: X, t: number, state: VehicleState, users: readonly Pedestrian[], emit: Emit): void {
    if (state.speed < 1) return;
    const c = Math.cos(state.psi);
    const s = Math.sin(state.psi);
    const hw = state.halfWidth ?? C.halfWidth;
    for (const u of users) {
      if (u.kind !== 'cyclist' || u.psi === undefined || u.speed === undefined) continue;
      if (state.speed <= u.speed + 0.5 || Math.abs(angleDiff(state.psi, u.psi)) > (Math.PI * 40) / 180) continue; // no lo estamos adelantando
      const dx = u.x - state.x;
      const dy = u.y - state.y;
      const fwd = dx * c + dy * s;
      if (fwd < -C.cyclistWindowBehind || fwd > C.cyclistWindowAhead) continue;
      const gap = Math.abs(-dx * s + dy * c) - hw - C.cyclistHalfWidth;
      if (gap >= C.cyclistGap) continue;
      const there = this.net.locate(u.x, u.y, u.psi);
      if (there !== null && there.kind === 'lane' && (this.net.lanes.get(there.id) as LaneRef).data.kind === 'bike') continue; // carril bici segregado: no es un adelantamiento
      const last = x.cyclistLast.get(u.id);
      if (last !== undefined && t - last < C.cyclistRepeatSeconds) continue;
      x.cyclistLast.set(u.id, t);
      emit('CYCLIST_CLEARANCE', { cyclist: u.id, gapM: round2(gap), requiredM: C.cyclistGap, speedKmh: round1(state.speed * 3.6), cyclistKmh: round1(u.speed * 3.6) });
    }
  }
}
