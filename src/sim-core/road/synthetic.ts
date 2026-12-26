import { angleDiff, arcPoints } from './geometry.ts';
import type { ConnectionData, ControlData, CrossingData, EdgeData, FunctionalClass, LaneData, MarkingData, Maneuver, NodeData, PedestrianGraphData, RoadData, SignalPlanData, SignData, Vec2 } from './types.ts';
import { SIGN_CODES } from './types.ts';

/**
 * Pueblo SINTÉTICO de pruebas (Fase 3): mismo formato que producirá el pipeline con los datos reales, sin ser Zaragoza. Calle Mayor
 * (este–oeste, y = 0, circulación por la derecha) con, de oeste a este:
 *   x = −100  T con CEDA (calle lateral al norte)         · x = −50  paso de cebra sin semáforo
 *   x =    0  cruce de 4 ramales con SEMÁFOROS y peatones · x = 100  T con STOP (calle lateral al sur)
 *   x =  250  GLORIETA de 4 ramales (anillo antihorario, radio 12 m)
 * Límites: 50 km/h (R-301 al inicio de la calle) y zona 30 en el ramal sur del cruce semaforizado.
 */
export const LANE_W = 3.2;
export const BOX = 8; // semilado de la caja de un cruce
const CW_OFFSET = 3; // el paso de peatones queda a BOX + 3 m del centro
export const STOP_OFFSET = 5.5; // línea de detención antes del paso de peatones
const RB_CENTER: Vec2 = [250, 0];
const RB_R = 12;
const RB_ARM = 15;

export type Leg = 'E' | 'N' | 'W' | 'S';
const LEG_ANGLE: Record<Leg, number> = { E: 0, N: Math.PI / 2, W: Math.PI, S: -Math.PI / 2 };
const LEGS: readonly Leg[] = ['E', 'N', 'W', 'S'];
/** Ángulos crecientes de los ramales de la glorieta (para los arcos del anillo antihorario). */
const ARC_ANGLE: Record<Leg, number> = { E: 0, N: Math.PI / 2, W: Math.PI, S: (3 * Math.PI) / 2 };

export class Builder {
  nodes: NodeData[] = [];
  edges: EdgeData[] = [];
  lanes: LaneData[] = [];
  connections: ConnectionData[] = [];
  signs: SignData[] = [];
  markings: MarkingData[] = [];
  crossings: CrossingData[] = [];
  plans: SignalPlanData[] = [];
  pedGraph: PedestrianGraphData | undefined = undefined;
  private nSign = 0;
  private nMark = 0;

  node(id: string, x: number, y: number, kind: NodeData['kind'] = 'junction'): void {
    this.nodes.push({ id, x, y, kind });
  }

  edge(id: string, name: string, from: string, to: string, cls: FunctionalClass, limitKmh: number, opts: { zone30?: boolean; oneWay?: boolean } = {}): void {
    this.edges.push({ id, name, from, to, functionalClass: cls, limitKmh, oneWay: opts.oneWay ?? false, ...(opts.zone30 === true ? { zone30: true } : {}) });
  }

  lane(id: string, edgeId: string, pts: Vec2[], opts: { terminal?: LaneData['terminal']; ringOf?: string } = {}): string {
    this.lanes.push({ id, edgeId, kind: 'driving', width: LANE_W, centerline: pts, ...opts });
    return id;
  }

  /**
   * Calle de dos sentidos entre `a` y `b` (ejes de la calzada): carril de ida `${id}f` (a→b) y de vuelta `${id}b` (b→a), cada uno a su derecha.
   * Devuelve los ids. Los extremos pueden marcarse como terminales de la red.
   */
  street(id: string, name: string, nodeA: string, nodeB: string, a: Vec2, b: Vec2, limit: number, opts: { zone30?: boolean; terminalA?: boolean; terminalB?: boolean } = {}): { f: string; b: string } {
    this.edge(id, name, nodeA, nodeB, 'secondary', limit, opts.zone30 === true ? { zone30: true } : {});
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const rx = (dy / len) * (LANE_W / 2); // derecha del sentido a→b = (dy, −dx)/len
    const ry = (-dx / len) * (LANE_W / 2);
    const f = this.lane(`${id}f`, id, [[a[0] + rx, a[1] + ry], [b[0] + rx, b[1] + ry]], { ...(opts.terminalA === true ? { terminal: 'source' as const } : {}), ...(opts.terminalB === true ? { terminal: 'sink' as const } : {}) });
    const bk = this.lane(`${id}b`, id, [[b[0] - rx, b[1] - ry], [a[0] - rx, a[1] - ry]], { ...(opts.terminalB === true ? { terminal: 'source' as const } : {}), ...(opts.terminalA === true ? { terminal: 'sink' as const } : {}) });
    return { f, b: bk };
  }

  connect(id: string, from: string, to: string, maneuver: Maneuver, control: ControlData, permissive = false): void {
    this.connections.push({ id, from, to, maneuver, control, ...(permissive ? { permissive: true } : {}) });
  }

  sign(code: string, laneId: string, s: number, value?: number): void {
    this.signs.push({ id: `sg${++this.nSign}`, code, laneId, s, ...(value !== undefined ? { value } : {}) });
  }

  stopLine(laneId: string, s: number, geometry: Vec2[]): void {
    this.markings.push({ id: `mk${++this.nMark}`, kind: 'stop-line', laneId, s, geometry });
  }

  crossing(id: string, geometry: Vec2[], group?: string): void {
    this.crossings.push({ id, geometry, width: 3, ...(group !== undefined ? { group } : {}) });
    this.markings.push({ id: `mk${++this.nMark}`, kind: 'crosswalk', geometry });
  }

  laneLength(id: string): number {
    const l = this.lanes.find((x) => x.id === id) as LaneData;
    let len = 0;
    for (let i = 1; i < l.centerline.length; i++) len += Math.hypot(l.centerline[i]![0] - l.centerline[i - 1]![0], l.centerline[i]![1] - l.centerline[i - 1]![1]);
    return len;
  }

  /** Línea de detención perpendicular al carril, a `back` metros antes de su final. */
  stopLineBefore(laneId: string, back: number): void {
    const lane = this.lanes.find((l) => l.id === laneId) as LaneData;
    const len = this.laneLength(laneId);
    const s = len - back;
    const [x0, y0] = lane.centerline[0] as Vec2;
    const [x1, y1] = lane.centerline[lane.centerline.length - 1] as Vec2;
    const h = Math.atan2(y1 - y0, x1 - x0);
    const px = x1 - Math.cos(h) * back;
    const py = y1 - Math.sin(h) * back;
    this.stopLine(laneId, s, [[px - Math.sin(h) * (LANE_W / 2), py + Math.cos(h) * (LANE_W / 2)], [px + Math.sin(h) * (LANE_W / 2), py - Math.cos(h) * (LANE_W / 2)]]);
  }

  /**
   * Cruce con `box` de semilado en (cx, cy). Para cada ramal presente se pasan el carril que LLEGA al cruce y el que SALE de él. Se generan
   * todos los movimientos (recto, derecha, izquierda) y `spec` decide el control de cada uno.
   */
  junction(cx: number, cy: number, legs: Partial<Record<Leg, { arr: string; dep: string }>>, spec: (from: Leg, to: Leg, m: Maneuver) => { control: ControlData; permissive?: boolean }, prefix: string): void {
    void cx;
    void cy;
    for (const a of LEGS) {
      const la = legs[a];
      if (la === undefined) continue;
      for (const b of LEGS) {
        const lb = legs[b];
        if (lb === undefined || a === b) continue;
        const turn = angleDiff(LEG_ANGLE[b], LEG_ANGLE[a] + Math.PI);
        const m: Maneuver = Math.abs(turn) < 0.3 ? 'straight' : turn > 0 ? 'left' : 'right';
        const sp = spec(a, b, m);
        this.connect(`${prefix}_${a}${b}`, la.arr, lb.dep, m, sp.control, sp.permissive === true);
      }
    }
  }

  build(name: string): RoadData {
    return { schemaVersion: 1, name, nodes: this.nodes, edges: this.edges, lanes: this.lanes, connections: this.connections, signs: this.signs, markings: this.markings, crossings: this.crossings, signalPlans: this.plans, ...(this.pedGraph !== undefined ? { pedestrianGraph: this.pedGraph } : {}) };
  }
}

export function buildTestTown(): RoadData {
  const t = new Builder();

  // ---------- nodos
  t.node('nW', -200, 0, 'end');
  t.node('nC', -100, 0);
  t.node('nA', 0, 0);
  t.node('nB', 100, 0);
  t.node('nR', RB_CENTER[0], RB_CENTER[1], 'roundabout');
  t.node('nE', 400, 0, 'end');
  t.node('nCN', -100, 100, 'end');
  t.node('nAN', 0, 100, 'end');
  t.node('nAS', 0, -100, 'end');
  t.node('nBS', 100, -100, 'end');
  t.node('nRN', 250, 100, 'end');
  t.node('nRS', 250, -100, 'end');

  // ---------- calle Mayor (E–O) por tramos; cada tramo acaba a BOX m del centro del cruce
  const M0 = t.street('M0', 'Calle Mayor', 'nW', 'nC', [-200, 0], [-100 - BOX, 0], 50, { terminalA: true });
  const M1 = t.street('M1', 'Calle Mayor', 'nC', 'nA', [-100 + BOX, 0], [-BOX, 0], 50);
  const M2 = t.street('M2', 'Calle Mayor', 'nA', 'nB', [BOX, 0], [100 - BOX, 0], 50);
  const M3 = t.street('M3', 'Calle Mayor', 'nB', 'nR', [100 + BOX, 0], [RB_CENTER[0] - RB_ARM, 0], 50);
  const M4 = t.street('M4', 'Calle Mayor', 'nR', 'nE', [RB_CENTER[0] + RB_ARM, 0], [400, 0], 50, { terminalB: true });
  // ramales laterales (N–S)
  const CN = t.street('CN', 'Calle Norte 1', 'nC', 'nCN', [-100, BOX], [-100, 100], 50, { terminalB: true }); // f: sube (sale del cruce), b: baja (llega)
  const AN = t.street('AN', 'Calle Norte 2', 'nA', 'nAN', [0, BOX], [0, 100], 50, { terminalB: true });
  const AS = t.street('AS', 'Calle Sur 2 (zona 30)', 'nA', 'nAS', [0, -BOX], [0, -100], 30, { zone30: true, terminalB: true }); // f: baja (sale), b: sube (llega)
  const BS = t.street('BS', 'Calle Sur 3', 'nB', 'nBS', [100, -BOX], [100, -100], 50, { terminalB: true });
  const RN = t.street('RN', 'Calle Norte 3', 'nR', 'nRN', [RB_CENTER[0], RB_ARM], [250, 100], 50, { terminalB: true });
  const RS = t.street('RS', 'Calle Sur 4', 'nR', 'nRS', [RB_CENTER[0], -RB_ARM], [250, -100], 50, { terminalB: true });

  // ---------- (1) T con CEDA en x = −100: ramal norte, la calle lateral cede
  t.junction(-100, 0, { W: { arr: M0.f, dep: M0.b }, E: { arr: M1.b, dep: M1.f }, N: { arr: CN.b, dep: CN.f } }, (from, _to, m) => {
    if (from === 'N') return { control: { kind: 'yield' } };
    void m;
    return { control: { kind: 'priority' } };
  }, 'C');
  t.stopLineBefore(CN.b, 1.5);
  t.sign(SIGN_CODES.YIELD, CN.b, t.laneLength(CN.b) - 6);

  // ---------- (2) paso de cebra sin semáforo en x = −50 (ambos carriles de la calle Mayor)
  t.crossing('zebra', [[-50, -4.5], [-50, 4.5]]);
  t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, M1.f, 50 - 8 - 6);
  t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, M1.b, 50 - 8 - 6);

  // ---------- (3) cruce de 4 ramales con SEMÁFOROS en x = 0
  t.junction(0, 0, { W: { arr: M1.f, dep: M1.b }, E: { arr: M2.b, dep: M2.f }, N: { arr: AN.b, dep: AN.f }, S: { arr: AS.b, dep: AS.f } }, (from, _to, m) => {
    const group = from === 'W' || from === 'E' ? 'A_EW' : 'A_NS';
    return { control: { kind: 'signal', group }, permissive: m !== 'straight' };
  }, 'A');
  for (const lane of [M1.f, M2.b, AN.b, AS.b]) t.stopLineBefore(lane, STOP_OFFSET + 1);
  // pasos de peatones en los cuatro ramales
  const cw = BOX + CW_OFFSET;
  t.crossing('crW', [[-cw, -5], [-cw, 5]], 'PA_X');
  t.crossing('crE', [[cw, -5], [cw, 5]], 'PA_X');
  t.crossing('crS', [[-5, -cw], [5, -cw]], 'PA_Y');
  t.crossing('crN', [[-5, cw], [5, cw]], 'PA_Y');
  t.plans.push({ id: 'planA', phases: [{ duration: 35, green: ['A_EW', 'PA_Y'] }, { duration: 25, green: ['A_NS', 'PA_X'] }], amberSeconds: 3, allRedSeconds: 2 });

  // ---------- (4) T con STOP en x = 100: ramal sur, la calle lateral hace stop
  t.junction(100, 0, { W: { arr: M2.f, dep: M2.b }, E: { arr: M3.b, dep: M3.f }, S: { arr: BS.b, dep: BS.f } }, (from) => (from === 'S' ? { control: { kind: 'stop' } } : { control: { kind: 'priority' } }), 'B');
  t.stopLineBefore(BS.b, 1.5);
  t.sign(SIGN_CODES.STOP, BS.b, t.laneLength(BS.b) - 6);

  // ---------- (5) glorieta en x = 250
  const arms: Record<Leg, { entry: string; exit: string }> = {
    W: { entry: M3.f, exit: M3.b },
    E: { entry: M4.b, exit: M4.f },
    N: { entry: RN.b, exit: RN.f },
    S: { entry: RS.b, exit: RS.f },
  };
  const eps = Math.asin(1.6 / RB_R);
  const order: Leg[] = ['E', 'N', 'W', 'S']; // sentido antihorario
  const ring: Record<Leg, { pass: string; next: string }> = { E: { pass: '', next: '' }, N: { pass: '', next: '' }, W: { pass: '', next: '' }, S: { pass: '', next: '' } };
  order.forEach((leg, i) => {
    const th = ARC_ANGLE[leg];
    const nextLeg = order[(i + 1) % 4] as Leg;
    const thNext = ARC_ANGLE[nextLeg] + (i === 3 ? 2 * Math.PI : 0);
    // pasa por el ramal: de la salida (θ − ε) a la entrada (θ + ε); sigue: de la entrada (θ + ε) a la salida del ramal siguiente (θ' − ε)
    ring[leg].pass = t.lane(`RB_${leg}_pass`, 'RBring', arcPoints(RB_CENTER[0], RB_CENTER[1], RB_R, th - eps, th + eps, 4), { ringOf: 'nR' });
    ring[leg].next = t.lane(`RB_${leg}_next`, 'RBring', arcPoints(RB_CENTER[0], RB_CENTER[1], RB_R, th + eps, thNext - eps, 12), { ringOf: 'nR' });
  });
  t.edge('RBring', 'Glorieta', 'nR', 'nR', 'secondary', 50, { oneWay: true });
  order.forEach((leg, i) => {
    const nextLeg = order[(i + 1) % 4] as Leg;
    t.connect(`RB_${leg}_ring1`, ring[leg].pass, ring[leg].next, 'straight', { kind: 'priority' });
    t.connect(`RB_${leg}_ring2`, ring[leg].next, ring[nextLeg].pass, 'straight', { kind: 'priority' });
    t.connect(`RB_${leg}_in`, arms[leg].entry, ring[leg].next, 'right', { kind: 'roundabout-entry' });
    t.connect(`RB_${nextLeg}_out`, ring[leg].next, arms[nextLeg].exit, 'right', { kind: 'priority' });
    t.sign(SIGN_CODES.ROUNDABOUT, arms[leg].entry, t.laneLength(arms[leg].entry) - 8);
    t.sign(SIGN_CODES.YIELD, arms[leg].entry, t.laneLength(arms[leg].entry) - 6);
    t.stopLineBefore(arms[leg].entry, 1.5);
  });
  // tramos de ramal de la glorieta para las curvas de entrada/salida: los carriles de los ramales ya acaban a RB_ARM del centro

  // ---------- señales de velocidad y zona 30
  t.sign(SIGN_CODES.SPEED_LIMIT, M0.f, 5, 50);
  t.sign(SIGN_CODES.SPEED_LIMIT, M4.b, 5, 50);
  t.sign(SIGN_CODES.ZONE_30_START, AS.b, 2); // carril que llega al cruce desde el sur: la zona 30 empieza al principio del ramal
  t.sign(SIGN_CODES.SPEED_LIMIT, AS.b, 3, 30);

  // ---------- movimientos de continuidad en los extremos y entre tramos que no pasan por un cruce explícito: ninguno (todos los tramos acaban en cruce o en extremo)
  return t.build('Pueblo sintético de pruebas (Fase 3)');
}
