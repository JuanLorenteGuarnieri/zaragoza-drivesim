import type { ConnRef, LaneRef, RoadNetwork } from '../road/network.ts';
import type { Indicator, VehicleState } from '../road/rules-types.ts';
import type { SignalSystem } from '../road/signal.ts';
import { angleDiff } from '../road/geometry.ts';
import type { ControlData, Maneuver } from '../road/types.ts';
import { COMFORT_BRAKE, idmAccel, idmFree, MAX_BRAKE, sampleIdm, stoppingDistance } from './idm.ts';
import type { IdmParams } from './idm.ts';
import { DEFAULT_MOBIL, mobilDecision, mobilSafe } from './mobil.ts';
import type { MobilParams } from './mobil.ts';
import { Rng } from './rng.ts';

/**
 * Tráfico autónomo (Fase 4, ADR-0014). Cada agente avanza en 1-D sobre un carril o un movimiento (`Seg`); la pose 2-D se deriva de la geometría.
 * Obedece las mismas reglas que juzga el `RuleEngine`:
 *  · semáforo (el ámbar se decide con el MISMO criterio cinemático que `AMBER_RUN`), STOP (parada completa), ceda, prioridad y glorieta;
 *  · antes de entrar en un cruce RESERVA el movimiento («claim»): nadie entra en uno que entra en conflicto con otro ya reservado, y solo entra si
 *    puede salir («no entrar si no se puede salir») y no hay peatones en los pasos que va a cruzar;
 *  · cambios de carril con MOBIL, intermitente ≥ 1,6 s antes y sin cruzar líneas continuas.
 * 🟡 Todas las constantes son hipótesis de trabajo (S-08 sin ejecutar en navegador).
 */

export interface PedestrianProbe {
  /** ¿Hay peatones sobre el paso, o esperando con derecho a cruzar? */
  isOccupied(crossingId: string): boolean;
}

export interface CrossingThreat {
  /** Distancia (m) del morro del vehículo al centro del paso y su velocidad. */
  readonly dist: number;
  readonly v: number;
  /** Ya no puede detenerse antes del paso con comodidad o ya ha reservado el cruce. */
  readonly committed: boolean;
}

export interface TrafficConfig {
  readonly seed: number;
  /** Número de agentes objetivo (el gobernador de rendimiento puede reducirlo). */
  readonly targetAgents: number;
  readonly mobil: boolean;
  readonly mobilParams: MobilParams;
  /** Radios de nivel de detalle respecto al foco (jugador): L0 con MOBIL hasta `lodNearM`; más allá de `lodFarM` se elimina y no se genera. */
  readonly lodNearM: number;
  readonly lodFarM: number;
  /** Si false, no se generan ni se eliminan agentes por el objetivo (escenarios de prueba con agentes colocados a mano). */
  readonly autoSpawn: boolean;
}

export const DEFAULT_TRAFFIC: TrafficConfig = { seed: 1, targetAgents: 100, mobil: true, mobilParams: DEFAULT_MOBIL, lodNearM: 150, lodFarM: 400, autoSpawn: true };

// ---------------------------------------------------------------- constantes (🟡)
const MIN_APPROACH_SPEED_MS = 3; // un vehículo parado puede arrancar: se le supone esta velocidad al calcular cuándo llegará al conflicto
const YIELD_HORIZON_S = 5; // horizonte mínimo; el real es mi propio tiempo para despejar el conflicto + `YIELD_MARGIN_S`
const YIELD_MARGIN_S = 2;
const YIELD_PATIENCE_S = 1;
const COURTESY_BRAKE = 4.5; // la cortesía es voluntaria: basta con poder parar con una frenada firme
const COURTESY_STANDOFF_M = 7; // quien cede por cortesía se detiene lejos del conflicto: pegado a la línea su cuerpo bloquearía al que espera
const COURTESY_S = 25;
const CLAIM_IDLE_RELEASE_S = 3; // tras esperar tanto en la línea, los vehículos con prioridad le dejan pasar
const STOPPED_IGNORE_S = 2; // un vehículo parado más de este tiempo no cuenta como «aproximándose» en el cálculo de cesión // el motor de reglas avisa con 4 s: la IA es más conservadora
const CONTROL_HORIZON_M = 90;
const AMBER_REACTION_S = 1; // = RULE_CONSTANTS.amberReactionSeconds
const AMBER_DECEL = 3.05; // = RULE_CONSTANTS.amberDecel
const PED_MARGIN_M = 0.8;
const LC_SIGNAL_S = 1.6;
const LC_MOVE_S = 2.4;
const LC_COOLDOWN_S = 4;
const LC_INTERVAL_S = 0.5;
const TURN_CAP_MS = 6; // velocidad máxima en giros (≈ 22 km/h)
const RING_CAP_MS = 6.5;
const STOP_LINE_MARGIN_M = 1.2; // con s₀ = 2 m, el vehículo se detiene 0,8 m antes de la línea
const MAX_STUCK_S = 180;
const APPROACH_REGISTER_M = 60;
/** Vehículos que caben a la vez en un anillo de glorieta (incluidas las entradas ya reservadas): evita saturarlo y bloquearlo. */
const RING_CAPACITY = 3; // horizonte de distancia para registrar movimientos posteriores
const APPROACH_CAP_MS = 4; // velocidad con la que se llega a la línea de un ceda/STOP/entrada de glorieta
const CLAIM_COMFORT_DECEL = 2.5;
const CLAIM_REACTION_S = 0.6;
const CLAIM_MARGIN_M = 3;

interface Seg {
  readonly id: string;
  readonly isConn: boolean;
  readonly length: number;
  readonly lane: LaneRef | null;
  readonly conn: ConnRef | null;
  readonly agents: Agent[];
}

interface LaneChange {
  readonly from: Seg;
  readonly to: Seg;
  readonly side: 'left' | 'right';
  phase: 'signal' | 'move';
  t0: number;
  swapped: boolean;
}

export class Agent {
  readonly id: number;
  seg: Seg;
  /** Posición del CENTRO a lo largo de `seg` (m). */
  s = 0;
  v = 0;
  a = 0;
  readonly length: number;
  readonly width = 1.8;
  readonly idm: IdmParams;
  nextConn: ConnRef | null = null;
  indicator: Indicator = null;
  claim: ConnRef | null = null;
  /** Reserva del movimiento que acaba de recorrer: se mantiene hasta que su cola lo despeje, y permite reservar ya el siguiente (los tramos de glorieta miden 8 m). */
  trail: ConnRef | null = null;
  stopDone = false;
  amberGo: boolean | null = null;
  lc: LaneChange | null = null;
  /** Otro segmento cuya lista también contiene a este agente (carril de destino durante un cambio de carril). */
  alt: Seg | null = null;
  lcCooldownUntil = 0;
  lcNextEval = 0;
  stuck = 0;
  /** Motivo por el que espera (diagnóstico): 'gate', 'ped', 'leader' o null. */
  waiting: string | null = null;
  gateReason = '';
  route: readonly string[] | null = null;
  external = false;
  x = 0;
  y = 0;
  psi = 0;
  alive = true;

  constructor(id: number, seg: Seg, length: number, idm: IdmParams) {
    this.id = id;
    this.seg = seg;
    this.length = length;
    this.idm = idm;
  }
}

export interface TrafficStats {
  spawned: number;
  despawned: number;
  culled: number;
  forcedEntries: number;
  deadlockRemovals: number;
  maxStuckSeconds: number;
  laneChanges: number;
  laneChangesAborted: number;
}

/** Tiempo (s) para recorrer `d` m desde `v` con aceleración constante `acc` (> 0). */
const timeToCover = (d: number, v: number, acc: number): number => (d <= 0 ? 0 : (-v + Math.sqrt(v * v + 2 * acc * d)) / acc);
/** Punto de intersección de los segmentos a–b y c–d, o null. */
const segmentIntersection = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number], d: readonly [number, number]): [number, number] | null => {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
};
const insertSorted = (list: Agent[], a: Agent): void => {
  let i = list.length;
  while (i > 0 && (list[i - 1] as Agent).s > a.s) i--;
  list.splice(i, 0, a);
};
const removeFrom = (list: Agent[], a: Agent): void => {
  const i = list.indexOf(a);
  if (i >= 0) list.splice(i, 1);
};
const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const smoothDeriv = (u: number): number => (u <= 0 || u >= 1 ? 0 : 6 * u * (1 - u));

export class TrafficSystem {
  readonly net: RoadNetwork;
  readonly signals: SignalSystem;
  cfg: TrafficConfig;
  readonly stats: TrafficStats = { spawned: 0, despawned: 0, culled: 0, forcedEntries: 0, deadlockRemovals: 0, maxStuckSeconds: 0, laneChanges: 0, laneChangesAborted: 0 };
  readonly agents: Agent[] = [];
  /** Diagnóstico: contexto de las primeras entradas forzadas (agente que cruza el final del carril sin reserva). */
  readonly forcedLog: string[] = [];

  private readonly rng: Rng;
  private readonly laneSegs = new Map<string, Seg>();
  private readonly connSegs = new Map<string, Seg>();
  private readonly sources: Seg[] = [];
  private readonly allowedOuts = new Map<string, ConnRef[]>();
  private readonly laneCross = new Map<string, Array<{ crId: string; s: number; half: number }>>();
  private readonly claims = new Map<string, Agent[]>();
  private readonly intoLoad = new Map<string, number>();
  private approach = new Map<string, Array<{ a: Agent; d: number }>>();
  private ringLoad = new Map<string, number>();
  private threats = new Map<string, CrossingThreat[]>();
  private externals: Agent[] = [];
  private probe: PedestrianProbe | null = null;
  private focus: { x: number; y: number } | null = null;
  private nextId = 1;
  private t = 0;
  private tick = 0;
  private target: number;
  private readonly flashingFn = (c: ConnRef): boolean => c.data.control.kind === 'signal' && this.signals.isFlashing(c.data.control.group);

  constructor(net: RoadNetwork, signals: SignalSystem, cfg: Partial<TrafficConfig> = {}) {
    this.net = net;
    this.signals = signals;
    this.cfg = { ...DEFAULT_TRAFFIC, ...cfg };
    this.rng = new Rng(this.cfg.seed);
    this.target = this.cfg.targetAgents;
    for (const lane of net.lanes.values()) {
      const seg: Seg = { id: lane.data.id, isConn: false, length: lane.line.length, lane, conn: null, agents: [] };
      this.laneSegs.set(seg.id, seg);
      if (lane.data.terminal === 'source' || lane.data.terminal === 'both') this.sources.push(seg);
    }
    for (const c of net.connections.values()) this.connSegs.set(c.data.id, { id: c.data.id, isConn: true, length: c.line.length, lane: null, conn: c, agents: [] });
    // pasos de peatones sobre cada carril, por geometría (los de la red solo asocian los de aproximación/salida de un cruce, no los de mitad de tramo)
    for (const cr of net.data.crossings) {
      const p0 = cr.geometry[0] as readonly [number, number];
      const p1 = cr.geometry[cr.geometry.length - 1] as readonly [number, number];
      for (const lane of net.lanes.values()) {
        const pts = lane.data.centerline;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1] as readonly [number, number];
          const b = pts[i] as readonly [number, number];
          const hit = segmentIntersection(a, b, p0, p1);
          if (hit === null) continue;
          const list = this.laneCross.get(lane.data.id) ?? [];
          if (!list.some((e) => e.crId === cr.id)) list.push({ crId: cr.id, s: lane.line.project(hit[0], hit[1]).s, half: cr.width / 2 });
          this.laneCross.set(lane.data.id, list);
          break;
        }
      }
    }
  }

  // ================================================================ API pública

  setPedestrianProbe(p: PedestrianProbe | null): void {
    this.probe = p;
  }

  setFocus(f: { x: number; y: number } | null): void {
    this.focus = f;
  }

  setTarget(n: number): void {
    this.target = Math.max(0, Math.floor(n));
  }

  get targetAgents(): number {
    return this.target;
  }

  /** Amenazas para los peatones: vehículos que se acercan a cada paso (se reconstruyen en cada `step`). */
  threatsAt(crossingId: string): readonly CrossingThreat[] {
    return this.threats.get(crossingId) ?? [];
  }

  /** Estado del agente en el formato del motor de reglas (para evaluar a la IA con el mismo evaluador que al jugador). */
  engineState(a: Agent): VehicleState {
    const intent = a.seg.isConn ? [a.seg.id] : a.nextConn !== null ? [a.nextConn.data.id] : [];
    return { x: a.x, y: a.y, psi: a.psi, speed: a.v, intent, indicator: a.indicator, halfWidth: a.width / 2, length: a.length, kind: 'car' };
  }

  /** Vehículos que no gestiona este sistema (el jugador): se sitúan en la red y la IA los respeta como cualquier otro. */
  setExternal(list: ReadonlyArray<{ x: number; y: number; psi: number; speed: number; length?: number }>): void {
    for (const e of this.externals) {
      removeFrom(e.seg.agents, e);
    }
    this.externals = [];
    for (const v of list) {
      const loc = this.net.locate(v.x, v.y, v.psi);
      if (loc === null) continue;
      const seg = (loc.kind === 'lane' ? this.laneSegs : this.connSegs).get(loc.id);
      if (seg === undefined) continue;
      const e = new Agent(-1 - this.externals.length, seg, v.length ?? 4.2, sampleIdm(this.rng));
      e.external = true;
      e.s = loc.s;
      e.v = v.speed;
      e.x = v.x;
      e.y = v.y;
      e.psi = v.psi;
      insertSorted(seg.agents, e);
      this.externals.push(e);
    }
  }

  /** Crea un agente en `laneId` a `s` m. Devuelve null si no hay hueco. `route`: ids de carriles/movimientos a seguir (ruta fija). */
  spawnAt(laneId: string, s: number, opts: { v?: number; route?: readonly string[]; length?: number; idm?: Partial<IdmParams> } = {}): Agent | null {
    const seg = this.laneSegs.get(laneId);
    if (seg === undefined) return null;
    const length = opts.length ?? this.rng.range(3.8, 4.9);
    const idm: IdmParams = { ...sampleIdm(this.rng), ...(opts.idm ?? {}) };
    const a = new Agent(this.nextId, seg, length, idm);
    a.s = s;
    // hueco con el agente de delante y con el de detrás (incluidos los externos)
    const v0 = this.limitMs(seg, s) * idm.speedFactor;
    let v = Math.min(opts.v ?? v0 * 0.8, v0);
    let idx = 0;
    while (idx < seg.agents.length && (seg.agents[idx] as Agent).s < s) idx++;
    const lead = seg.agents[idx];
    const follow = seg.agents[idx - 1];
    if (lead !== undefined) {
      const gap = lead.s - s - (lead.length + length) / 2;
      if (gap < idm.s0 + 2 + v * idm.T) v = Math.min(v, lead.v);
      if (gap < idm.s0 + 3 + Math.max(0, v - lead.v) * 2) return null;
    }
    if (follow !== undefined) {
      const gap = s - follow.s - (follow.length + length) / 2;
      if (gap < follow.idm.s0 + 3 + follow.v * follow.idm.T) return null;
    }
    this.nextId++;
    a.v = v;
    a.route = opts.route ?? null;
    insertSorted(seg.agents, a);
    this.agents.push(a);
    this.enterLane(a);
    this.updatePose(a);
    this.stats.spawned++;
    return a;
  }

  /** Reparte `n` agentes por la red (arranque en caliente). Devuelve cuántos ha podido colocar. */
  populate(n: number): number {
    const lanes = [...this.laneSegs.values()].filter((l) => l.length > 40);
    const weights = lanes.map((l) => l.length);
    let placed = 0;
    for (let attempts = 0; placed < n && attempts < n * 40; attempts++) {
      const seg = lanes[this.rng.weighted(weights)] as Seg;
      const s = this.rng.range(8, seg.length - 25);
      if (this.spawnAt(seg.id, s, { v: this.rng.range(0, 8) }) !== null) placed++;
    }
    return placed;
  }

  get count(): number {
    return this.agents.length;
  }

  // ================================================================ paso de simulación

  step(dt: number, t: number): void {
    this.t = t;
    this.tick++;
    this.buildApproachIndex();
    this.spawnTick();
    this.cull();
    const n = this.agents.length;
    // acelerar: cada tick empieza por un agente distinto (las reservas dependen del orden)
    for (let k = 0; k < n; k++) {
      const a = this.agents[(k + this.tick) % n] as Agent;
      this.control(a);
    }
    for (const a of this.agents) this.advance(a, dt);
    for (const a of [...this.agents]) if (a.alive) this.postMove(a);
    for (const seg of this.laneSegs.values()) this.resort(seg);
    for (const seg of this.connSegs.values()) this.resort(seg);
    this.agents.splice(0, this.agents.length, ...this.agents.filter((a) => a.alive));
    for (const a of this.agents) this.updatePose(a);
    this.buildThreats();
  }

  // ================================================================ índices por tick

  private buildApproachIndex(): void {
    this.approach = new Map();
    this.ringLoad = new Map();
    for (const a of this.agents) {
      const ring = a.seg.isConn ? ((a.seg.conn as ConnRef).fromLane.data.ringOf ?? (a.seg.conn as ConnRef).toLane.data.ringOf) : a.seg.lane?.data.ringOf;
      if (ring !== undefined) this.ringLoad.set(ring, (this.ringLoad.get(ring) ?? 0) + 1);
    }
    const add = (id: string, a: Agent, d: number): void => {
      const l = this.approach.get(id);
      if (l === undefined) this.approach.set(id, [{ a, d }]);
      else l.push({ a, d });
    };
    const walk = (a: Agent, lane: Seg, d: number, depth: number): void => {
      // más allá del movimiento previsto el agente podría tomar cualquiera: se registran todos los posibles dentro de un horizonte de distancia
      // (en los anillos de glorieta, con tramos de 8–17 m, un coche llega a un conflicto tres movimientos más allá en menos de 6 s)
      if (depth > 4 || d > APPROACH_REGISTER_M) return;
      for (const c of this.allowed(lane.id)) {
        add(c.data.id, a, d);
        const conn = this.connSegs.get(c.data.id) as Seg;
        const to = this.laneSegs.get(c.data.to) as Seg;
        walk(a, to, d + conn.length + to.length, depth + 1);
      }
    };
    const consider = (a: Agent): void => {
      if (a.seg.isConn) {
        // dentro de un movimiento: figura en él con la distancia ya recorrida (negativa) y, después, en los movimientos posibles del carril al que sale
        const conn = a.seg.conn as ConnRef;
        add(conn.data.id, a, -a.s);
        const to = this.laneSegs.get(conn.data.to) as Seg;
        walk(a, to, a.seg.length - a.s + to.length, 0);
        return;
      }
      const remaining = a.seg.length - a.s;
      if (remaining > 140) return;
      if (a.external) {
        for (const c of this.net.connectionsFrom(a.seg.id)) add(c.data.id, a, remaining);
        return;
      }
      const c1 = a.nextConn;
      if (c1 === null) return;
      add(c1.data.id, a, remaining);
      const next = this.laneSegs.get(c1.data.to) as Seg;
      walk(a, next, remaining + (this.connSegs.get(c1.data.id) as Seg).length + next.length, 0);
    };
    for (const a of this.agents) consider(a);
    for (const a of this.externals) consider(a);
  }

  private buildThreats(): void {
    this.threats = new Map();
    if (this.probe === null) return;
    for (const a of this.agents) {
      this.forPathCrossings(a, (crId, dist, half) => {
        // un vehículo sigue ocupando el paso hasta que su cola lo despeja: morro más allá del centro del paso + longitud + semianchura
        if (dist < -(a.length + half + 0.5) || dist > 70) return;
        const stopDist = stoppingDistance(a.v, COMFORT_BRAKE, 0.6);
        const th: CrossingThreat = { dist, v: a.v, committed: a.claim !== null || a.seg.isConn || dist - 1.5 < stopDist };
        const l = this.threats.get(crId);
        if (l === undefined) this.threats.set(crId, [th]);
        else l.push(th);
      });
    }
    for (const a of this.externals) {
      this.forPathCrossings(a, (crId, dist, half) => {
        if (dist < -(a.length + half + 0.5) || dist > 70) return;
        const th: CrossingThreat = { dist, v: a.v, committed: true };
        const l = this.threats.get(crId);
        if (l === undefined) this.threats.set(crId, [th]);
        else l.push(th);
      });
    }
  }

  // ================================================================ planificación

  private allowed(laneId: string): ConnRef[] {
    let outs = this.allowedOuts.get(laneId);
    if (outs === undefined) {
      const rules = this.net.junctionRules(laneId);
      const arrows = this.net.arrowManeuvers(laneId);
      outs = this.net.connectionsFrom(laneId).filter((c) => {
        const m = c.data.maneuver;
        return m !== 'uturn' && c.toLane.data.kind === 'driving' && !rules.noTurn.has(m) && (rules.mandatory === null || rules.mandatory.allowed.has(m)) && (arrows === null || arrows.has(m));
      });
      this.allowedOuts.set(laneId, outs);
    }
    return outs;
  }

  /** Al entrar en un carril: elige el siguiente movimiento (ruta fija o paseo aleatorio) y reinicia el estado de control. */
  private enterLane(a: Agent): void {
    const lane = a.seg.lane as LaneRef;
    a.stopDone = false;
    a.amberGo = null;
    a.indicator = null;
    const outs = this.allowed(lane.data.id);
    if (outs.length === 0) {
      a.nextConn = null;
      return;
    }
    if (a.route !== null) {
      const i = a.route.indexOf(lane.data.id);
      const want = i >= 0 ? a.route[i + 1] : undefined;
      const c = outs.find((o) => o.data.id === want);
      if (c !== undefined) {
        a.nextConn = c;
        return;
      }
    }
    const ring = lane.data.ringOf !== undefined;
    const w = outs.map((c) => {
      const m: Maneuver = c.data.maneuver;
      if (ring) return c.toLane.data.ringOf === undefined ? 1.2 : 1.8;
      return m === 'straight' ? 3 : 1;
    });
    a.nextConn = outs[this.rng.weighted(w)] as ConnRef;
  }

  // ================================================================ control longitudinal

  private limitMs(seg: Seg, s: number): number {
    const id = seg.isConn ? (seg.conn as ConnRef).data.from : seg.id;
    const lane = this.net.lanes.get(id) as LaneRef;
    return this.net.speedLimitKmh(id, seg.isConn ? lane.line.length : s) / 3.6;
  }

  private turnCap(c: ConnRef): number {
    if (c.fromLane.data.ringOf !== undefined || c.toLane.data.ringOf !== undefined) return RING_CAP_MS;
    return c.data.maneuver === 'straight' ? Infinity : TURN_CAP_MS;
  }

  /** Vehículo (o fantasma) que va delante por la trayectoria prevista: hueco parachoques a parachoques y su velocidad. */
  private leader(a: Agent): { gap: number; v: number } | null {
    let best: { gap: number; v: number } | null = null;
    const consider = (g: number, v: number): void => {
      if (best === null || g < best.gap) best = { gap: g, v };
    };
    const scan = (seg: Seg): void => {
      const list = seg.agents;
      for (let i = 0; i < list.length; i++) {
        const o = list[i] as Agent;
        if (o === a || o.s <= a.s) continue;
        consider(o.s - a.s - (o.length + a.length) / 2, o.v);
        return;
      }
      // nada por delante en este segmento: seguir por la trayectoria prevista (hasta 2 tramos más)
      let dist = seg.length - a.s;
      const first = (s: Seg): Agent | undefined => s.agents.find((x) => x !== a);
      let next: Seg | null = null;
      if (!seg.isConn) next = a.nextConn !== null ? (this.connSegs.get(a.nextConn.data.id) as Seg) : null;
      else next = this.laneSegs.get((seg.conn as ConnRef).data.to) as Seg;
      for (let hop = 0; next !== null && hop < 2; hop++) {
        const o = first(next);
        if (o !== undefined) {
          consider(dist + o.s - (o.length + a.length) / 2, o.v);
          return;
        }
        dist += next.length;
        next = next.isConn ? (this.laneSegs.get((next.conn as ConnRef).data.to) as Seg) : null;
      }
    };
    scan(a.seg);
    if (a.alt !== null) scan(a.alt);
    return best;
  }

  /** Recorre los pasos de peatones por delante en la trayectoria prevista: (id, distancia del morro al centro del paso, semianchura). */
  private forPathCrossings(a: Agent, cb: (crId: string, dist: number, half: number) => void): void {
    const front = a.s + a.length / 2;
    const seg = a.seg;
    if (!seg.isConn) {
      for (const h of this.laneCross.get(seg.id) ?? []) cb(h.crId, h.s - front, h.half);
      const c = a.nextConn;
      if (c === null) return;
      const rest = seg.length - front;
      for (const h of this.net.crossingsOf(c.data.id)) {
        if (h.where === 'approach') continue;
        const half = (this.net.data.crossings.find((x) => x.id === h.crossingId) as { width: number }).width / 2;
        cb(h.crossingId, h.where === 'inside' ? rest + h.s : rest + (this.connSegs.get(c.data.id) as Seg).length + h.s, half);
      }
    } else {
      const c = seg.conn as ConnRef;
      for (const h of this.net.crossingsOf(c.data.id)) {
        if (h.where === 'approach') continue;
        const half = (this.net.data.crossings.find((x) => x.id === h.crossingId) as { width: number }).width / 2;
        cb(h.crossingId, h.where === 'inside' ? h.s - front : seg.length - front + h.s, half);
      }
    }
  }

  private control(a: Agent): void {
    const seg = a.seg;
    const front = a.s + a.length / 2;
    a.waiting = null;
    // velocidad deseada: límite × factor, y no más que la que permite llegar al siguiente giro a su velocidad máxima
    let v0 = this.limitMs(seg, a.s) * a.idm.speedFactor;
    let hardCap = 0;
    if (!seg.isConn && a.nextConn !== null) {
      const cap = this.turnCap(a.nextConn);
      // quien cruza en ámbar porque ya no puede parar mantiene la velocidad hasta la línea (si frenara para el giro llegaría con el semáforo en rojo)
      const runningAmber = a.amberGo === true && a.nextConn.stopS - front > -0.5;
      if (cap < Infinity && !runningAmber) v0 = Math.min(v0, Math.sqrt(cap * cap + 2 * 2 * Math.max(0, seg.length - front)));
      // un conductor modera la velocidad al acercarse a un ceda, un STOP o una entrada de glorieta si aún no ha reservado el paso
      const k = this.effectiveControl(a.nextConn).kind;
      if (a.nextConn.stopS - front > -1 && (k === 'yield' || k === 'stop' || k === 'roundabout-entry')) {
        const capV = Math.sqrt(APPROACH_CAP_MS * APPROACH_CAP_MS + 2 * 1.5 * Math.max(0, a.nextConn.stopS - front));
        v0 = Math.min(v0, capV);
        if (a.v > capV + 0.3) hardCap = Math.min(2.5, (a.v - capV) * 1.5 + 0.5);
      }
    } else if (seg.isConn) v0 = Math.min(v0, this.turnCap(seg.conn as ConnRef));
    let acc = idmFree(a.idm, a.v, v0);
    if (hardCap > 0) acc = Math.min(acc, -hardCap);
    const lead = this.leader(a);
    if (lead !== null) {
      const l = idmAccel(a.idm, a.v, v0, lead.gap, lead.v);
      if (l < acc) {
        acc = l;
        if (lead.v < 0.3) a.waiting = 'leader';
      }
    }
    const gap = this.obstacleGap(a, front, lead);
    if (gap !== null) {
      const o = idmAccel(a.idm, a.v, v0, gap, 0);
      if (o < acc) acc = o;
    }
    this.updateIndicator(a, front);
    a.a = acc > a.idm.a * 1.6 ? a.idm.a * 1.6 : acc < -MAX_BRAKE ? -MAX_BRAKE : acc;
    if (a.lc === null && this.cfg.mobil && seg.lane !== null && this.t >= a.lcNextEval) {
      a.lcNextEval = this.t + LC_INTERVAL_S + (a.id % 5) * 0.05;
      if (this.t >= a.lcCooldownUntil && this.inLod0(a)) this.tryLaneChange(a, v0);
    }
  }

  private inLod0(a: Agent): boolean {
    return this.focus === null || Math.hypot(a.x - this.focus.x, a.y - this.focus.y) <= this.cfg.lodNearM;
  }

  /** Hueco (m) hasta el obstáculo virtual inmóvil más cercano (línea de detención con el cruce cerrado, paso con peatones…), o null. */
  private obstacleGap(a: Agent, front: number, lead: { gap: number; v: number } | null): number | null {
    let best = Infinity;
    const seg = a.seg;
    // no entrar en un paso de peatones si hay una cola por delante y no cabe el vehículo después de él (no detenerse sobre el paso)
    if (lead !== null && lead.v < 2.5) {
      this.forPathCrossings(a, (crId, dist, half) => {
        void crId;
        if (dist + half <= 0.5 || dist - half >= lead.gap) return; // ya pasado, o el paso queda tras el vehículo de delante
        if (lead.gap - (dist + half) >= a.length + 1.5) return; // cabe
        const gap = dist - half - PED_MARGIN_M;
        if (gap < -half || gap + half < (a.v * a.v) / (2 * MAX_BRAKE * 0.8) - 1) return;
        if (gap < best) {
          best = Math.max(gap, 0.1);
          a.waiting = 'queue';
        }
      });
    }
    // pasos de peatones ocupados por delante en la trayectoria prevista
    if (this.probe !== null) {
      this.forPathCrossings(a, (crId, dist, half) => {
        if (!(this.probe as PedestrianProbe).isOccupied(crId)) return;
        const gap = dist - half - PED_MARGIN_M;
        if (gap < -half - 0.5) return; // ya lo estamos cruzando: seguir
        if (gap + half < (a.v * a.v) / (2 * MAX_BRAKE * 0.8) - 1) return; // ya no puede parar
        if (gap < best) {
          best = Math.max(gap, 0.1);
          a.waiting = 'ped';
        }
      });
    }
    // una reserva hecha con el semáforo en verde se revoca si, antes de cruzar la línea, pasa a ámbar/rojo y no se puede cruzar
    // una reserva solo vale mientras uno avanza: parado más de 3 s antes de la línea se suelta para no bloquear el cruce a los demás
    if (!seg.isConn && a.claim !== null && a.claim.stopS - front > 0.3 && a.v < 0.1 && a.stuck > CLAIM_IDLE_RELEASE_S) this.release(a);
    if (!seg.isConn && a.claim !== null && a.claim.stopS - front > 0.3) {
      let yieldBack = false;
      for (const cf of this.net.conflictsOf(a.claim.data.id)) {
        if (this.bodyNearConflict(a, cf.b, cf.sB)) {
          const g = Math.max(a.claim.stopS - front + STOP_LINE_MARGIN_M, 0.1);
          if (g < best) {
            best = g;
            a.waiting = 'body';
          }
          // quien CEDE en ese conflicto suelta su reserva: si no, el que tiene prioridad no puede avanzar y ambos se esperan para siempre
          if (this.net.mustYield(cf, this.flashingFn)) yieldBack = true;
          break;
        }
      }
      if (yieldBack) this.release(a);
    }
    if (!seg.isConn && a.claim !== null && this.effectiveControl(a.claim).kind === 'signal' && a.claim.stopS - front > -0.3 && !this.signalAllows(a, a.claim)) this.release(a);
    if (!seg.isConn && a.nextConn !== null && a.claim === null) {
      const c = a.nextConn;
      const dStop = c.stopS - front;
      if (dStop < CONTROL_HORIZON_M) {
        if (!this.gateOpen(a, c, front)) {
          const standoff = a.gateReason.startsWith('courtesy') ? COURTESY_STANDOFF_M : 0;
          const g = Math.max(dStop - standoff + STOP_LINE_MARGIN_M, 0.1);
          if (g < best) {
            best = g;
            a.waiting = 'gate';
          }
          if (c.data.control.kind === 'stop' && dStop < 2.5 && a.v < 0.12) a.stopDone = true;
        } else {
          // se reserva tarde (ya lento o a punto de cruzar la línea): reservar con antelación encadena reservas y deja sin hueco a la calle secundaria.
          // No hace falta anticiparse: quien cede solo reserva si nadie llega en < 6 s, así que el prioritario siempre tiene tiempo de frenar.
          const claimAt = stoppingDistance(a.v, COMFORT_BRAKE, 0) + 1.5;
          if (dStop <= claimAt) this.claim(a, c);
        }
      }
    }
    return best === Infinity ? null : best;
  }

  private effectiveControl(c: ConnRef): ControlData {
    if (c.data.control.kind === 'signal' && this.flashingFn(c)) return c.data.flashingControl ?? { kind: 'none' };
    return c.data.control;
  }

  /** Semáforo: verde pasa; rojo no; ámbar se decide UNA vez con el criterio de `AMBER_RUN` (distancia del centro a la línea ≥ v·1 s + v²/(2·3,05) → se podía parar). */
  private signalAllows(a: Agent, c: ConnRef): boolean {
    const ctl = this.effectiveControl(c);
    if (ctl.kind !== 'signal') return true;
    const color = this.signals.stateOf(ctl.group, this.t);
    if (color === 'red') return false;
    if (color === 'amber') {
      if (a.amberGo === null) {
        const need = a.v * AMBER_REACTION_S + (a.v * a.v) / (2 * AMBER_DECEL);
        const d = c.stopS - a.s;
        // cruza solo si NO podía parar (criterio de AMBER_RUN) y además llega a la línea antes de que acabe el ámbar (zona dilema: se frena)
        a.amberGo = d < need && (d <= 0 || (a.v > 0.1 && d / a.v <= this.signals.timeToChange(ctl.group, this.t) - 0.2));
      }
      return a.amberGo;
    }
    a.amberGo = null;
    return true;
  }

  /** ¿Puede el agente entrar ya en el movimiento `c`? (control, conflictos, salida libre y pasos de peatones). */
  private gateOpen(a: Agent, c: ConnRef, front: number): boolean {
    const ctl = this.effectiveControl(c);
    if (ctl.kind === 'signal') {
      if (!this.signalAllows(a, c)) return this.no(a, 'signal');
      // decidió cruzar en ámbar porque ya no podía parar: es un compromiso (frenar ahora lo dejaría cruzando la línea en rojo); lo demás no lo detiene
      if (a.amberGo === true && this.signals.stateOf(ctl.group, this.t) === 'amber') return true;
    } else if (ctl.kind === 'stop' && !a.stopDone) return this.no(a, 'stop');

    // conflictos con otros movimientos
    for (const cf of this.net.conflictsOf(c.data.id)) {
      const cl = this.claims.get(cf.b);
      if (cl !== undefined && cl.length > 0) return this.no(a, `claim:${cf.b}`);
      if (this.bodyNearConflict(a, cf.b, cf.sB)) return this.no(a, `body:${cf.b}`);
      if (!this.net.mustYield(cf, this.flashingFn)) {
        // tengo prioridad, pero cortesía con quien lleva mucho esperando en la línea (si no, una cola de prioritarios deja sin hueco a la secundaria indefinidamente)
        const waiting = this.approach.get(cf.b);
        if (waiting !== undefined && c.stopS - front > stoppingDistance(a.v, COURTESY_BRAKE, 0) + COURTESY_STANDOFF_M) {
          for (const { a: o, d } of waiting) if (o !== a && o.v < 0.3 && o.stuck > COURTESY_S && d < 8) return this.no(a, `courtesy:${o.id}`);
        }
        continue;
      }
      const other = this.net.connections.get(cf.b) as ConnRef;
      if (other.data.control.kind === 'signal' && !this.flashingFn(other) && this.signals.stateOf(other.data.control.group, this.t) === 'red') continue;
      const ap = this.approach.get(cf.b);
      if (ap === undefined) continue;
      for (const { a: o, d } of ap) {
        if (o === a) continue;
        const r = d + cf.sB;
        if (r < -(o.length + 1)) continue; // ya ha liberado el punto de conflicto
        if (o.v < 0.3 && o.stuck > STOPPED_IGNORE_S && r > o.length + 4) continue; // parado y esperando: no «llega»; si arranca, mi reserva le cierra el paso
        // el otro llega al conflicto antes de que yo lo haya despejado (con margen), suponiendo que aún puede acelerar un 15 %
        const myTime = timeToCover((a.seg.length - a.s) + cf.sA + a.length / 2, a.v, a.idm.a);
        // la paciencia (tras esperar > 15 s) reduce el margen hasta la mitad, nunca por debajo del horizonte mínimo
        const margin = YIELD_MARGIN_S - YIELD_PATIENCE_S * Math.min(1, Math.max(0, (a.stuck - 15) / 45));
        const horizon = Math.max(YIELD_HORIZON_S, myTime + margin);
        if (r / Math.max(o.v * 1.15, MIN_APPROACH_SPEED_MS) < horizon) return this.no(a, `ttc:${cf.b}:${o.id}`);
      }
    }
    // pasos de peatones dentro del cruce y en la salida
    if (this.probe !== null) for (const h of this.net.crossingsOf(c.data.id)) if (h.where !== 'approach' && this.probe.isOccupied(h.crossingId)) return this.no(a, `ped:${h.crossingId}`);
    // capacidad del anillo: no se entra en una glorieta que ya tiene su cupo de vehículos
    const entering = c.toLane.data.ringOf;
    if (entering !== undefined && c.fromLane.data.ringOf === undefined && (this.ringLoad.get(entering) ?? 0) >= RING_CAPACITY) return this.no(a, `ring-full:${entering}`);
    // salida libre: caben el vehículo y los que ya han reservado un movimiento hacia el mismo carril
    const to = this.laneSegs.get(c.data.to) as Seg;
    let req = a.length + 1.5 + (this.intoLoad.get(to.id) ?? 0);
    for (const h of this.laneCross.get(to.id) ?? []) if (h.s < 25) req = Math.max(req, h.s + h.half + 1 + a.length + 1.5);
    if (this.freeSpace(to, 0) < req) return this.no(a, `exit:${to.id}`);
    // no entrar en una calle de salida con una cola formándose junto a su inicio
    for (const o of to.agents) if (o.s < 40 && o.v < 1) return this.no(a, `jam:${to.id}`);
    return true;
  }

  /**
   * Metros libres desde el inicio del carril `to` hasta el primer vehículo. Si el carril está vacío y es más corto que un coche (los tramos `pass`
   * de las glorietas miden 4 m), se encadena el espacio libre del tramo siguiente: de lo contrario nunca cabría nadie y el anillo se bloquearía.
   */
  private freeSpace(to: Seg, depth: number): number {
    const first = to.agents[0];
    if (first !== undefined) return first.s - first.length / 2;
    let free = to.length;
    if (depth < 2 && free < 12) {
      const outs = this.allowed(to.id);
      if (outs.length > 0) free += Math.min(...outs.map((o) => (this.connSegs.get(o.data.id) as Seg).length + this.freeSpace(this.laneSegs.get(o.data.to) as Seg, depth + 1)));
    }
    return free;
  }

  /** ¿Hay un vehículo (distinto de `a`) con el cuerpo junto al punto de conflicto con el movimiento `otherId`, a `sB` m del inicio de ese movimiento? */
  private bodyNearConflict(a: Agent, otherId: string, sB: number): boolean {
    const ap = this.approach.get(otherId);
    if (ap === undefined) return false;
    for (const { a: o, d } of ap) if (o !== a && d + sB < o.length + 4 && d + sB > -(o.length + 1)) return true;
    return false;
  }

  private no(a: Agent, reason: string): false {
    a.gateReason = reason;
    return false;
  }

  private claim(a: Agent, c: ConnRef): void {
    a.claim = c;
    const l = this.claims.get(c.data.id);
    if (l === undefined) this.claims.set(c.data.id, [a]);
    else l.push(a);
    this.intoLoad.set(c.data.to, (this.intoLoad.get(c.data.to) ?? 0) + a.length + 2);
  }

  private release(a: Agent): void {
    const c = a.claim;
    if (c === null) return;
    this.releaseConn(a, c);
    a.claim = null;
  }

  private releaseTrail(a: Agent): void {
    const c = a.trail;
    if (c === null) return;
    this.releaseConn(a, c);
    a.trail = null;
  }

  private releaseConn(a: Agent, c: ConnRef): void {
    const l = this.claims.get(c.data.id);
    if (l !== undefined) removeFrom(l, a);
    this.intoLoad.set(c.data.to, Math.max(0, (this.intoLoad.get(c.data.to) ?? 0) - a.length - 2));
  }

  private updateIndicator(a: Agent, front: number): void {
    if (a.lc !== null) return;
    const seg = a.seg;
    if (seg.isConn) return; // se mantiene durante el giro
    const c = a.nextConn;
    let need: Indicator = null;
    if (c !== null) {
      const m = c.data.maneuver;
      const exitingRing = c.fromLane.data.ringOf !== undefined && c.toLane.data.ringOf === undefined;
      if (exitingRing) need = 'right';
      else if (c.toLane.data.ringOf === undefined) need = m === 'left' || m === 'uturn' ? 'left' : m === 'right' ? 'right' : null;
    }
    a.indicator = need !== null && seg.length - front <= Math.max(35, 3 * a.v) ? need : null;
  }

  // ================================================================ integración y transiciones

  private advance(a: Agent, dt: number): void {
    const v1 = Math.max(0, a.v + a.a * dt);
    a.s += ((a.v + v1) / 2) * dt;
    a.v = v1;
    if (a.v < 0.1) {
      a.stuck += dt;
      if (a.stuck > this.stats.maxStuckSeconds) this.stats.maxStuckSeconds = a.stuck;
      if (a.stuck > MAX_STUCK_S) {
        this.stats.deadlockRemovals++;
        this.remove(a);
      }
    } else a.stuck = 0;
  }

  private postMove(a: Agent): void {
    // transiciones de segmento
    while (a.alive && a.s >= a.seg.length) {
      const seg = a.seg;
      if (!seg.isConn) {
        const c = a.nextConn;
        if (c === null) {
          this.stats.despawned++;
          this.remove(a);
          return;
        }
        if (a.claim === null) {
          this.stats.forcedEntries++;
          if (this.forcedLog.length < 12) this.forcedLog.push(`t=${this.t.toFixed(1)} ag${a.id} lane=${seg.id} conn=${c.data.id} ctl=${c.data.control.kind} v=${a.v.toFixed(2)} a=${a.a.toFixed(2)} s=${a.s.toFixed(1)}/${seg.length.toFixed(1)} stopS=${c.stopS.toFixed(1)} wait=${a.waiting} why=${a.gateReason} len=${a.length.toFixed(1)}`);
          this.claim(a, c);
        }
        if (a.lc !== null) this.abortLaneChange(a);
        this.releaseTrail(a); // la cola ya despejó el movimiento anterior (el tramo es más largo que el vehículo)
        removeFrom(seg.agents, a);
        a.s -= seg.length;
        a.seg = this.connSegs.get(c.data.id) as Seg;
        insertSorted(a.seg.agents, a);
      } else {
        const c = seg.conn as ConnRef;
        removeFrom(seg.agents, a);
        a.s -= seg.length;
        a.seg = this.laneSegs.get(c.data.to) as Seg;
        insertSorted(a.seg.agents, a);
        this.releaseTrail(a);
        a.trail = a.claim;
        a.claim = null;
        this.enterLane(a);
      }
    }
    if (!a.alive) return;
    // liberar la reserva cuando la cola del vehículo ya ha salido del movimiento
    if (a.trail !== null && !a.seg.isConn && a.s - a.length / 2 >= 0.5) this.releaseTrail(a);
    if (a.lc !== null) this.progressLaneChange(a);
  }

  private resort(seg: Seg): void {
    const l = seg.agents;
    for (let i = 1; i < l.length; i++) {
      const x = l[i] as Agent;
      let j = i - 1;
      while (j >= 0 && (l[j] as Agent).s > x.s) {
        l[j + 1] = l[j] as Agent;
        j--;
      }
      l[j + 1] = x;
    }
  }

  private remove(a: Agent): void {
    if (!a.alive) return;
    a.alive = false;
    this.release(a);
    this.releaseTrail(a);
    removeFrom(a.seg.agents, a);
    if (a.alt !== null) removeFrom(a.alt.agents, a);
    a.alt = null;
  }

  // ================================================================ aparición y eliminación

  private effectiveTarget(): number {
    return this.target;
  }

  private spawnTick(): void {
    if (!this.cfg.autoSpawn) return;
    const want = this.effectiveTarget();
    let tries = 0;
    while (this.agents.length < want && tries < 3) {
      tries++;
      if (this.focus !== null) {
        // anillo de aparición alrededor del jugador, fuera del campo visual
        const seg = [...this.laneSegs.values()][this.rng.int(this.laneSegs.size)] as Seg;
        if (seg.length < 40) continue;
        const s = this.rng.range(10, seg.length - 30);
        const p = (seg.lane as LaneRef).line.pointAt(s);
        const d = Math.hypot(p[0] - this.focus.x, p[1] - this.focus.y);
        if (d < this.cfg.lodFarM * 0.7 || d > this.cfg.lodFarM) continue;
        this.spawnAt(seg.id, s);
      } else {
        const seg = this.sources[this.rng.int(this.sources.length)];
        if (seg === undefined) return;
        this.spawnAt(seg.id, 3.5);
      }
    }
  }

  /** Elimina (≤ 2 por tick) agentes sobrantes o lejanos que no estén comprometidos en un cruce. */
  private cull(): void {
    if (!this.cfg.autoSpawn) return;
    if (this.focus === null && this.agents.length <= this.target) return;
    let removed = 0;
    for (const a of this.agents) {
      if (removed >= 2) break;
      if (!a.alive || a.seg.isConn || a.claim !== null || a.lc !== null) continue;
      const far = this.focus !== null && Math.hypot(a.x - this.focus.x, a.y - this.focus.y) > this.cfg.lodFarM * 1.15;
      const surplus = this.agents.length - removed > this.target && (this.focus === null || Math.hypot(a.x - (this.focus as { x: number }).x, a.y - (this.focus as { y: number }).y) > this.cfg.lodNearM * 1.5);
      if (far || surplus) {
        this.stats.culled++;
        this.remove(a);
        removed++;
      }
    }
  }

  // ================================================================ cambio de carril (MOBIL)

  /** Hueco y velocidad del agente de delante y de detrás de la posición `s` en `seg` (sin contar a `me`). */
  private around(seg: Seg, s: number, me: Agent): { lead: Agent | null; follow: Agent | null } {
    let lead: Agent | null = null;
    let follow: Agent | null = null;
    for (const o of seg.agents) {
      if (o === me) continue;
      if (o.s >= s) {
        lead = o;
        break;
      }
      follow = o;
    }
    return { lead, follow };
  }

  private accelBehind(f: Agent, lead: Agent | null, v0: number): number {
    if (lead === null) return idmFree(f.idm, f.v, v0);
    return idmAccel(f.idm, f.v, v0, lead.s - f.s - (lead.length + f.length) / 2, lead.v);
  }

  private neighborSeg(a: Agent, side: 'left' | 'right'): Seg | null {
    const nb = this.net.neighbor(a.seg.id, side);
    if (nb === undefined || !nb.sameDirection) return null;
    const lane = this.net.lanes.get(nb.laneId);
    if (lane === undefined || lane.data.kind !== 'driving') return null;
    return this.laneSegs.get(nb.laneId) ?? null;
  }

  private lineClear(a: Agent, side: 'left' | 'right'): boolean {
    const nb = this.net.neighbor(a.seg.id, side);
    if (nb === undefined) return false;
    const opp = side === 'left' ? 'right' : 'left';
    const end = Math.min(a.seg.length, a.s + Math.max(40, a.v * 6));
    for (let s = Math.max(0, a.s - 6); s <= end; s += 4) {
      if (this.net.lineAt(a.seg.id, side, s) === 'solid' || this.net.lineAt(nb.laneId, opp, s) === 'solid') return false;
    }
    return true;
  }

  private compatible(a: Agent, to: Seg): ConnRef | null | undefined {
    // undefined = no compatible; null = no hace falta (sin movimiento siguiente); ConnRef = movimiento equivalente desde el carril de destino
    if (a.nextConn === null) return this.allowed(to.id).length === 0 ? null : undefined;
    return this.allowed(to.id).find((c) => c.data.to === (a.nextConn as ConnRef).data.to);
  }

  private safeToChange(a: Agent, to: Seg, v0: number): { safe: boolean; accels: Parameters<typeof mobilDecision>[1] } {
    const p = this.cfg.mobilParams;
    const cur = this.around(a.seg, a.s, a);
    const dst = this.around(to, a.s, a);
    const v = a.v;
    const gapFront = dst.lead === null ? Infinity : dst.lead.s - a.s - (dst.lead.length + a.length) / 2;
    const gapRear = dst.follow === null ? Infinity : a.s - dst.follow.s - (dst.follow.length + a.length) / 2;
    const geometric = gapFront >= Math.max(6, 1.4 * v) && gapRear >= Math.max(6, 1.6 * (dst.follow?.v ?? 0)) && (dst.lead === null || dst.lead.v >= v - 3);
    const meNew = dst.lead === null ? idmFree(a.idm, v, v0) : idmAccel(a.idm, v, v0, gapFront, dst.lead.v);
    const nfOld = dst.follow === null ? 0 : this.accelBehind(dst.follow, dst.lead, v0);
    const nfNew = dst.follow === null ? 0 : idmAccel(dst.follow.idm, dst.follow.v, v0, gapRear, v);
    const ofOld = cur.follow === null ? 0 : this.accelBehind(cur.follow, a, v0);
    const ofNew = cur.follow === null ? 0 : this.accelBehind(cur.follow, cur.lead, v0);
    const accels = { meOld: a.a, meNew, newFollowerOld: nfOld, newFollowerNew: nfNew, oldFollowerOld: ofOld, oldFollowerNew: ofNew };
    return { safe: geometric && mobilSafe(p, accels), accels };
  }

  private tryLaneChange(a: Agent, v0: number): void {
    if (a.v < 2 || a.claim !== null) return;
    const remaining = a.seg.length - a.s;
    if (remaining < Math.max(70, a.v * 6)) return;
    for (const side of ['right', 'left'] as const) {
      const to = this.neighborSeg(a, side);
      if (to === null || !this.lineClear(a, side)) continue;
      if (this.compatible(a, to) === undefined) continue;
      const { safe, accels } = this.safeToChange(a, to, v0);
      if (!safe || !mobilDecision(this.cfg.mobilParams, accels, side === 'right')) continue;
      a.lc = { from: a.seg, to, side, phase: 'signal', t0: this.t, swapped: false };
      a.alt = to;
      insertSorted(to.agents, a);
      a.indicator = side;
      return;
    }
  }

  private abortLaneChange(a: Agent): void {
    if (a.lc === null) return;
    if (a.alt !== null) removeFrom(a.alt.agents, a);
    a.alt = null;
    a.lc = null;
    a.indicator = null;
    a.lcCooldownUntil = this.t + LC_COOLDOWN_S;
    this.stats.laneChangesAborted++;
  }

  private progressLaneChange(a: Agent): void {
    const lc = a.lc as LaneChange;
    if (lc.phase === 'signal') {
      if (this.t - lc.t0 < LC_SIGNAL_S) return;
      // al terminar la señalización se vuelve a comprobar que sigue siendo seguro
      const to = lc.to;
      const v0 = this.limitMs(a.seg, a.s) * a.idm.speedFactor;
      removeFrom(to.agents, a);
      const { safe } = this.safeToChange(a, to, v0);
      insertSorted(to.agents, a);
      if (!safe || !this.lineClear(a, lc.side) || a.seg.length - a.s < Math.max(60, a.v * 5)) {
        this.abortLaneChange(a);
        return;
      }
      lc.phase = 'move';
      lc.t0 = this.t;
      return;
    }
    const p = (this.t - lc.t0) / LC_MOVE_S;
    if (p >= 0.5 && !lc.swapped) {
      lc.swapped = true;
      const old = a.seg;
      a.seg = lc.to;
      a.alt = old;
      const eq = this.compatible(a, lc.to);
      a.nextConn = eq === undefined ? null : eq === null ? null : eq;
    }
    if (p >= 1) {
      if (a.alt !== null) removeFrom(a.alt.agents, a);
      a.alt = null;
      a.lc = null;
      a.indicator = null;
      a.lcCooldownUntil = this.t + LC_COOLDOWN_S;
      this.stats.laneChanges++;
    }
  }

  // ================================================================ pose

  private updatePose(a: Agent): void {
    const seg = a.seg;
    const line = seg.isConn ? (seg.conn as ConnRef).line : (seg.lane as LaneRef).line;
    const s = a.s < 0 ? 0 : a.s > seg.length ? seg.length : a.s;
    const p = line.pointAt(s);
    let x = p[0];
    let y = p[1];
    let psi = line.headingAt(s);
    const lc = a.lc;
    if (lc !== null && lc.phase === 'move') {
      const u = (this.t - lc.t0) / LC_MOVE_S;
      const from = (lc.from.lane as LaneRef).line;
      const to = (lc.to.lane as LaneRef).line;
      const p1 = from.pointAt(Math.min(s, lc.from.length));
      const p2 = to.pointAt(Math.min(s, lc.to.length));
      const e = smooth(u);
      x = p1[0] + (p2[0] - p1[0]) * e;
      y = p1[1] + (p2[1] - p1[1]) * e;
      const h = from.headingAt(Math.min(s, lc.from.length));
      const lat = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const sign = Math.sin(angleDiff(Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), h)) >= 0 ? 1 : -1;
      psi = h + Math.atan2((sign * lat * smoothDeriv(u)) / LC_MOVE_S, Math.max(a.v, 0.5));
    }
    a.x = x;
    a.y = y;
    a.psi = psi;
  }
}
