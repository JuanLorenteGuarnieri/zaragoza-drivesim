import { Polyline } from './geometry.ts';
import type { ConnRef, Conflict, FlashingFn, LocateResult, RoadNetwork } from './network.ts';
import { LaneRules } from './rules-ext.ts';
import type { Emit, Pedestrian, RuleEvent, RuleEventType, VehicleState } from './rules-types.ts';
import type { SignalColor, SignalSystem } from './signal.ts';
import type { ControlData } from './types.ts';

export * from './rules-types.ts';

/**
 * Motor de reglas de circulación (Fase 3 + 3b). Observa el movimiento de uno o varios vehículos sobre la red y produce EVENTOS observables
 * con su evidencia; NO decide la gravedad ni la categoría (eso es del evaluador DGT, Fase 5, que consumirá estos eventos): el mismo motor
 * servirá a los vehículos autónomos (Fase 4). Sin estado de red: solo el estado por vehículo.
 *
 * Fase 3: límite de velocidad en vigor, línea de detención con semáforo en rojo o STOP sin parada, ceda/prioridad por conflicto con otros
 * vehículos seguidos, sentido contrario y peatones en el paso.
 * Fase 3b (ADR-0013): ámbar con distancia de frenado y ámbar intermitente (aquí); y en `rules-ext.ts` líneas continuas, mantenimiento del
 * carril, cambios de carril, adelantamientos, distancia de seguridad, intermitentes, intersección bloqueada, paradas y estacionamiento,
 * carriles reservados, señales de prohibición/obligación y flechas; peatones que esperan y ciclistas (aquí).
 * Qué NO cubre: ver docs/modules/rule-engine.md («Qué NO hace todavía»).
 */

/** Lo que el vehículo «ve»: para el HUD, la IA del tráfico y el evaluador. */
export interface RoadContext {
  readonly location: LocateResult | null;
  /** Límite en vigor (km/h) y si el tramo es zona 30. */
  readonly limitKmh: number;
  readonly zone30: boolean;
  /** Próximo control en el cruce al que se aproxima, con su distancia a la línea de detención. */
  readonly next: {
    readonly kind: ControlData['kind'];
    readonly distanceToStopLine: number;
    readonly signal: { readonly group: string; readonly color: SignalColor } | null;
  } | null;
  readonly onRing: boolean;
}

export const RULE_CONSTANTS = {
  /** Exceso (km/h) a partir del cual se informa, sostenido `speedHoldSeconds`, y niveles de escalada. */
  speedLevels: [5, 10, 20, 30] as readonly number[],
  speedHoldSeconds: 1,
  /** Velocidad (m/s) por debajo de la cual se considera que el vehículo está detenido en un STOP (0,5 m/s = 1,8 km/h). */
  stoppedSpeed: 0.5,
  /** Ventana (m) antes de la línea de detención en la que se mide la velocidad mínima. */
  stopWindow: 20,
  /** Un vehículo con prioridad está «próximo» si llegaría al punto de conflicto en menos de estos segundos. */
  yieldHorizonSeconds: 4,
  wrongWayHeading: 2.2,
  wrongWayHoldSeconds: 0.7,
  /** Distancia (m) al eje del paso de peatones por debajo de la cual se considera que el vehículo está en él. */
  crossingReach: 1.5,
  /**
   * 🟡 Ámbar: «podía detenerse» si la distancia a la línea al empezar el ámbar era ≥ v·t_reacción + v²/(2·a). Se usa la convención de cálculo
   * del ámbar del ITE (1,0 s de percepción-reacción, 3,05 m/s²): es una pauta de diseño, no la norma. El RGC obliga a detenerse salvo que
   * hacerlo suponga peligro; este criterio cinemático es una aproximación a contrastar con el criterio DGT.
   */
  amberReactionSeconds: 1,
  amberDecel: 3.05,
  /** Peatón/ciclista que espera: distancia máxima (m) al borde del paso para considerar que quiere cruzar. */
  waitingReach: 2.5,
} as const;

interface PendingStop {
  readonly laneId: string;
  readonly stopS: number;
  readonly t: number;
  readonly speed: number;
  readonly minSpeed: number;
  /** Color de cada grupo semafórico de los movimientos de salida en el instante de cruzar la línea. */
  readonly colors: ReadonlyMap<string, SignalColor>;
  /** Distancia a la línea y velocidad al EMPEZAR el ámbar de cada grupo (para juzgar si se podía parar). */
  readonly amberOnset: ReadonlyMap<string, { distance: number; speed: number }>;
}

interface VState {
  loc: LocateResult | null;
  state: VehicleState;
  t: number;
  /** Límite arrastrado en la misma arista (undefined = el de la vía). */
  inheritedLimit: number | undefined;
  edgeId: string | null;
  excessSince: number | null;
  speedLevel: number;
  wrongSince: number | null;
  wrongEmitted: boolean;
  minSpeedNearStop: number;
  stopLaneId: string | null;
  crossedLane: string | null;
  pending: PendingStop | null;
  checkedConnection: string | null;
  lastCrossingEvent: Map<string, number>;
  amberOnset: Map<string, { distance: number; speed: number }>;
}

export class RuleEngine {
  private readonly vehicles = new Map<string, VState>();
  private pedestrians: readonly Pedestrian[] = [];
  private readonly crossingLines = new Map<string, Polyline>();
  private readonly lanes: LaneRules;
  private readonly flashing: FlashingFn;

  readonly network: RoadNetwork;
  readonly signals: SignalSystem;

  constructor(network: RoadNetwork, signals: SignalSystem) {
    this.network = network;
    this.signals = signals;
    for (const c of network.data.crossings) this.crossingLines.set(c.id, new Polyline(c.geometry));
    this.lanes = new LaneRules(network);
    this.flashing = (c) => c.data.control.kind === 'signal' && signals.isFlashing(c.data.control.group);
  }

  setPedestrians(list: readonly Pedestrian[]): void {
    this.pedestrians = list;
  }

  forget(id: string): void {
    this.vehicles.delete(id);
    this.lanes.forget(id);
  }

  /** Contexto de un vehículo sin registrarlo ni producir eventos (consulta pura para HUD o IA). */
  context(state: VehicleState, t: number, inheritedLimit?: number): RoadContext {
    const loc = this.network.locate(state.x, state.y, state.psi);
    return this.buildContext(loc, t, inheritedLimit);
  }

  private buildContext(loc: LocateResult | null, t: number, inheritedLimit: number | undefined): RoadContext {
    if (loc === null) return { location: null, limitKmh: inheritedLimit ?? 50, zone30: false, next: null, onRing: false };
    const net = this.network;
    if (loc.kind === 'connection') {
      const c = net.connections.get(loc.id) as ConnRef;
      return { location: loc, limitKmh: inheritedLimit ?? net.speedLimitKmh(c.fromLane.data.id, c.fromLane.line.length), zone30: c.fromLane.edge.zone30 === true, next: null, onRing: c.toLane.data.ringOf !== undefined };
    }
    const lane = net.lanes.get(loc.id)!;
    const limit = net.speedLimitKmh(loc.id, loc.s, inheritedLimit);
    const outs = net.connectionsFrom(loc.id);
    let next: RoadContext['next'] = null;
    const ctl = outs.find((c) => c.data.control.kind === 'signal') ?? outs.find((c) => c.data.control.kind === 'stop') ?? outs.find((c) => c.data.control.kind === 'yield' || c.data.control.kind === 'roundabout-entry') ?? outs[0];
    if (ctl !== undefined) {
      const k = ctl.data.control;
      next = {
        kind: k.kind,
        distanceToStopLine: ctl.stopS - loc.s,
        signal: k.kind === 'signal' ? { group: k.group, color: this.signals.stateOf(k.group, t) } : null,
      };
    }
    return { location: loc, limitKmh: limit, zone30: lane.edge.zone30 === true, next, onRing: lane.data.ringOf !== undefined };
  }

  /** Registra el estado de un vehículo y devuelve su contexto y los eventos producidos desde la última llamada. */
  update(id: string, t: number, state: VehicleState): { context: RoadContext; events: RuleEvent[] } {
    const events: RuleEvent[] = [];
    let st = this.vehicles.get(id);
    const loc = this.network.locate(state.x, state.y, state.psi);
    const emit: Emit = (type: RuleEventType, evidence: Record<string, number | string>, connectionId?: string): void => {
      events.push({ type, vehicleId: id, t, x: state.x, y: state.y, laneId: loc?.kind === 'lane' ? loc.id : null, ...(connectionId !== undefined ? { connectionId } : {}), evidence });
    };
    if (st === undefined) {
      st = {
        loc,
        state,
        t,
        inheritedLimit: undefined,
        edgeId: null,
        excessSince: null,
        speedLevel: 0,
        wrongSince: null,
        wrongEmitted: false,
        minSpeedNearStop: Infinity,
        stopLaneId: null,
        crossedLane: null,
        pending: null,
        checkedConnection: null,
        lastCrossingEvent: new Map(),
        amberOnset: new Map(),
      };
      this.vehicles.set(id, st);
    }
    const prev = st.loc;
    const net = this.network;

    // ---- arista actual y límite arrastrado
    const edgeId = loc === null ? null : loc.kind === 'lane' ? (net.lanes.get(loc.id) as { edge: { id: string } }).edge.id : (net.connections.get(loc.id) as ConnRef).fromLane.edge.id;
    if (edgeId !== null && st.edgeId !== null && edgeId !== st.edgeId && loc?.kind === 'lane') st.inheritedLimit = undefined; // el límite de una señal no cruza a otra arista (🟡 hipótesis)
    if (edgeId !== null) st.edgeId = edgeId;
    const ctx = this.buildContext(loc, t, st.inheritedLimit);
    if (loc?.kind === 'lane') st.inheritedLimit = ctx.limitKmh; // el límite en vigor se arrastra dentro de la arista

    // ---- velocidad
    const kmh = state.speed * 3.6;
    const excess = kmh - ctx.limitKmh;
    const levels = RULE_CONSTANTS.speedLevels;
    if (loc !== null && excess >= (levels[0] as number)) {
      if (st.excessSince === null) st.excessSince = t;
      let level = 0;
      for (let i = 0; i < levels.length; i++) if (excess >= (levels[i] as number)) level = i + 1;
      if (t - st.excessSince >= RULE_CONSTANTS.speedHoldSeconds && level > st.speedLevel) {
        st.speedLevel = level;
        emit('SPEED_EXCESS', { limitKmh: ctx.limitKmh, speedKmh: Math.round(kmh * 10) / 10, excessKmh: Math.round(excess * 10) / 10, level, zone30: ctx.zone30 ? 1 : 0 });
      }
    } else if (excess < 2) {
      st.excessSince = null;
      st.speedLevel = 0;
    }

    // ---- Fase 3b: carril, líneas, adelantamientos, señales, paradas… (antes del sentido contrario: un adelantamiento no es circular al revés)
    const ext = this.lanes.update(id, t, state, loc, this.vehicles, this.pedestrians, emit);

    // ---- sentido contrario
    if (loc !== null && loc.kind === 'lane' && loc.headingDiff > RULE_CONSTANTS.wrongWayHeading && state.speed > 1.5 && !ext.invading) {
      if (st.wrongSince === null) st.wrongSince = t;
      if (!st.wrongEmitted && t - st.wrongSince >= RULE_CONSTANTS.wrongWayHoldSeconds) {
        st.wrongEmitted = true;
        emit(ctx.onRing ? 'ROUNDABOUT_WRONG_WAY' : 'WRONG_WAY', { headingDiffDeg: Math.round((loc.headingDiff * 180) / Math.PI), speedKmh: Math.round(kmh) });
      }
    } else {
      st.wrongSince = null;
      st.wrongEmitted = false;
    }

    // ---- línea de detención y control del cruce
    this.stopLogic(st, loc, prev, t, state, emit);

    // ---- ceda / prioridad al entrar en un movimiento
    if (loc !== null && loc.kind === 'connection') {
      if (st.checkedConnection !== loc.id) {
        st.checkedConnection = loc.id;
        this.checkYield(id, st, loc, t, emit);
      }
    } else if (loc !== null) {
      st.checkedConnection = null;
    }

    // ---- peatones en el paso
    this.checkPedestrians(st, state, t, emit);

    st.loc = loc;
    st.state = state;
    st.t = t;
    return { context: ctx, events };
  }

  private stopLogic(st: VState, loc: LocateResult | null, prev: LocateResult | null, t: number, state: VehicleState, emit: Emit): void {
    const net = this.network;
    if (loc !== null && loc.kind === 'lane') {
      const outs = net.connectionsFrom(loc.id);
      const controlled = outs.filter((c) => c.data.control.kind !== 'none' && c.data.control.kind !== 'priority');
      if (st.stopLaneId !== loc.id) {
        if (st.pending !== null) {
          // pasó del carril de aproximación al de destino sin muestrearse dentro del cruce: se resuelve con el movimiento que los une
          const through = net.connectionsFrom(st.pending.laneId).find((c) => c.data.to === loc.id);
          if (through !== undefined) this.resolvePending(st, through, emit);
        }
        st.stopLaneId = loc.id;
        st.minSpeedNearStop = Infinity;
        st.crossedLane = null;
        st.pending = null;
        st.amberOnset.clear();
      }
      if (controlled.length > 0) {
        const stopS = (controlled[0] as ConnRef).stopS;
        for (const c of controlled) {
          const k = c.data.control;
          if (k.kind !== 'signal') continue;
          if (this.signals.stateOf(k.group, t) === 'amber' && !this.signals.isFlashing(k.group)) {
            if (!st.amberOnset.has(k.group)) st.amberOnset.set(k.group, { distance: stopS - loc.s, speed: state.speed });
          } else st.amberOnset.delete(k.group);
        }
        if (loc.s >= stopS - RULE_CONSTANTS.stopWindow && loc.s <= stopS + 0.5) st.minSpeedNearStop = Math.min(st.minSpeedNearStop, state.speed);
        if (st.crossedLane !== loc.id && prev !== null && prev.kind === 'lane' && prev.id === loc.id && prev.s < stopS && loc.s >= stopS) this.crossStopLine(st, loc.id, stopS, t, state);
      }
    } else if (loc !== null && loc.kind === 'connection') {
      const c = net.connections.get(loc.id) as ConnRef;
      // Si pasó del carril al movimiento sin muestrearse antes de la línea (final del carril), cuenta como cruce
      if (st.crossedLane !== c.data.from && prev !== null && prev.kind === 'lane' && prev.id === c.data.from) {
        const outs = net.connectionsFrom(c.data.from).filter((o) => o.data.control.kind !== 'none' && o.data.control.kind !== 'priority');
        if (outs.length > 0) this.crossStopLine(st, c.data.from, c.stopS, t, state);
      }
      if (st.pending !== null && st.pending.laneId === c.data.from) this.resolvePending(st, c, emit);
    }
  }

  /** Evalúa el control del movimiento elegido con lo observado al cruzar la línea de detención. */
  private resolvePending(st: VState, c: ConnRef, emit: Emit): void {
    const pend = st.pending;
    if (pend === null) return;
    st.pending = null;
    // con el semáforo en ámbar intermitente rige el control de respaldo del movimiento (por defecto, ninguno)
    const k: ControlData = this.flashing(c) ? (c.data.flashingControl ?? { kind: 'none' }) : c.data.control;
    if (k.kind === 'signal') {
      const color = pend.colors.get(k.group) ?? 'red';
      if (color === 'red') emit('RED_LIGHT', { group: k.group, color, speedKmh: Math.round(pend.speed * 36) / 10 }, c.data.id);
      else if (color === 'amber') {
        const on = pend.amberOnset.get(k.group);
        if (on !== undefined) {
          const need = on.speed * RULE_CONSTANTS.amberReactionSeconds + (on.speed * on.speed) / (2 * RULE_CONSTANTS.amberDecel);
          if (on.distance >= need) emit('AMBER_RUN', { group: k.group, distanceAtOnsetM: Math.round(on.distance * 10) / 10, stoppingDistanceM: Math.round(need * 10) / 10, speedAtOnsetKmh: Math.round(on.speed * 36) / 10, speedAtLineKmh: Math.round(pend.speed * 36) / 10 }, c.data.id);
        }
      }
    } else if (k.kind === 'stop') {
      if (pend.minSpeed > RULE_CONSTANTS.stoppedSpeed) emit('STOP_NOT_STOPPED', { minSpeedKmh: Math.round(pend.minSpeed * 36) / 10, speedAtLineKmh: Math.round(pend.speed * 36) / 10 }, c.data.id);
    }
  }

  private crossStopLine(st: VState, laneId: string, stopS: number, t: number, state: VehicleState): void {
    st.crossedLane = laneId;
    const colors = new Map<string, SignalColor>();
    for (const c of this.network.connectionsFrom(laneId)) if (c.data.control.kind === 'signal') colors.set(c.data.control.group, this.signals.stateOf(c.data.control.group, t));
    st.pending = { laneId, stopS, t, speed: state.speed, minSpeed: st.minSpeedNearStop, colors, amberOnset: new Map(st.amberOnset) };
  }

  /** Al entrar en un movimiento: ¿hay otro vehículo con prioridad próximo al punto de conflicto? */
  private checkYield(id: string, st: VState, loc: LocateResult, t: number, emit: Emit): void {
    const net = this.network;
    const c = net.connections.get(loc.id) as ConnRef;
    // un movimiento con semáforo en verde no cede salvo que sea permisivo
    if (c.data.control.kind === 'signal' && c.data.permissive !== true && !this.flashing(c)) return;
    for (const conflict of net.conflictsOf(c.data.id)) {
      if (!net.mustYield(conflict, this.flashing)) continue;
      const other = net.connections.get(conflict.b) as ConnRef;
      // un semáforo en verde del otro movimiento le da la preferencia aunque sea 'none'; uno en rojo no cuenta
      if (other.data.control.kind === 'signal' && !this.flashing(other) && this.signals.stateOf(other.data.control.group, t) === 'red') continue;
      for (const [oid, ov] of this.vehicles) {
        if (oid === id || ov.loc === null) continue;
        if (ov.state.intent !== undefined && !ov.state.intent.includes(other.data.id)) continue; // sabemos que va por otro movimiento
        const remaining = this.distanceToConflict(ov.loc, other, conflict);
        if (remaining === null) continue;
        const ttc = remaining / Math.max(ov.state.speed, 0.5);
        if (remaining >= -3 && ttc < RULE_CONSTANTS.yieldHorizonSeconds) {
          emit('YIELD_FAILED', { other: oid, conflict: conflict.kind, otherConnection: conflict.b, ttcSeconds: Math.round(ttc * 10) / 10, otherSpeedKmh: Math.round(ov.state.speed * 36) / 10 }, c.data.id);
          return;
        }
      }
    }
  }

  /** Metros que le faltan al vehículo `loc` para llegar al punto de conflicto de la conexión `other` (negativo si ya lo pasó), o null si no va por ella. */
  private distanceToConflict(loc: LocateResult, other: ConnRef, conflict: Conflict): number | null {
    if (loc.kind === 'connection' && loc.id === other.data.id) return conflict.sB - loc.s;
    const toEnd = this.distanceToLaneEnd(loc, other.fromLane.data.id);
    return toEnd === null ? null : toEnd + conflict.sB;
  }

  /** Distancia desde `loc` hasta el FINAL del carril `target`, siguiendo hasta 3 enlaces carril→movimiento→carril; null si no llega. */
  private distanceToLaneEnd(loc: LocateResult, target: string): number | null {
    const net = this.network;
    if (loc.kind === 'lane') {
      const lane = net.lanes.get(loc.id)!;
      if (loc.id === target) return lane.line.length - loc.s;
      const r = this.endToEnd(loc.id, target, 3);
      return r === null ? null : lane.line.length - loc.s + r;
    }
    const c = net.connections.get(loc.id)!;
    if (c.data.to === target) return c.line.length - loc.s + c.toLane.line.length;
    const r = this.endToEnd(c.data.to, target, 2);
    return r === null ? null : c.line.length - loc.s + c.toLane.line.length + r;
  }

  private endToEnd(a: string, target: string, depth: number): number | null {
    let best: number | null = null;
    for (const c of this.network.connectionsFrom(a)) {
      const next = c.toLane;
      let d: number | null = null;
      if (next.data.id === target) d = c.line.length + next.line.length;
      else if (depth > 1) {
        const r = this.endToEnd(next.data.id, target, depth - 1);
        if (r !== null) d = c.line.length + next.line.length + r;
      }
      if (d !== null && (best === null || d < best)) best = d;
    }
    return best;
  }

  private checkPedestrians(st: VState, state: VehicleState, t: number, emit: Emit): void {
    if (this.pedestrians.length === 0 || state.speed < 0.5) return;
    for (const [crId, line] of this.crossingLines) {
      const me = line.project(state.x, state.y);
      if (me.dist > RULE_CONSTANTS.crossingReach) continue;
      const crd = this.network.data.crossings.find((c) => c.id === crId) as { width: number; group?: string };
      const width = crd.width;
      for (const p of this.pedestrians) {
        const pp = line.project(p.x, p.y);
        const waiting = p.state === 'waiting';
        // un peatón que espera ante un semáforo peatonal que no está en verde no tiene derecho a cruzar: no se exige ceder
        if (waiting && crd.group !== undefined && this.signals.stateOf(crd.group, t) !== 'green') continue;
        const cyclist = p.kind === 'cyclist';
        const type: RuleEventType | null = waiting ? (pp.dist <= width / 2 + RULE_CONSTANTS.waitingReach ? 'PEDESTRIAN_WAITING' : null) : pp.dist <= width / 2 + 0.5 ? (cyclist ? 'CYCLIST_PRIORITY' : 'PEDESTRIAN_PRIORITY') : null;
        if (type === null) continue;
        const key = `${crId}:${type}`;
        const last = st.lastCrossingEvent.get(key);
        if (last !== undefined && t - last < 5) continue;
        st.lastCrossingEvent.set(key, t);
        emit(type, { crossing: crId, pedestrian: p.id, kind: p.kind ?? 'pedestrian', speedKmh: Math.round(state.speed * 36) / 10, pedestrianDistance: Math.round(Math.hypot(p.x - state.x, p.y - state.y) * 10) / 10 });
        return;
      }
    }
  }
}
