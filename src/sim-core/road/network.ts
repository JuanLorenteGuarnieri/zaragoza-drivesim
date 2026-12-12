import { angleDiff, bezierBetween, Polyline, segmentIntersection } from './geometry.ts';
import { SIGN_CODES } from './types.ts';
import type { ConnectionData, ControlData, CrossingData, EdgeData, LaneData, RoadData, SignData, Vec2 } from './types.ts';

export interface LaneRef {
  readonly data: LaneData;
  readonly line: Polyline;
  readonly edge: EdgeData;
}

export interface ConnRef {
  readonly data: ConnectionData;
  readonly line: Polyline;
  /** Ancho (m) del carril de destino (los movimientos internos usan el del destino). */
  readonly width: number;
  readonly fromLane: LaneRef;
  readonly toLane: LaneRef;
  /** Posición (m) de la línea de detención en el carril de origen: la marca `stop-line`, o el final del carril. */
  readonly stopS: number;
}

export interface Conflict {
  readonly a: string;
  readonly b: string;
  /** `cross`: las trayectorias se cortan; `merge`: confluyen en el mismo carril de destino. */
  readonly kind: 'cross' | 'merge';
  /** Posición del punto de conflicto a lo largo de cada conexión (m). */
  readonly sA: number;
  readonly sB: number;
  readonly x: number;
  readonly y: number;
}

export interface CrossingHit {
  readonly crossingId: string;
  /** Dónde corta el paso a la ruta del movimiento: en el carril de aproximación, dentro del cruce o en el carril de salida. */
  readonly where: 'approach' | 'inside' | 'exit';
  /** Posición a lo largo del carril (aproximación o salida) o de la conexión (dentro) donde corta (m). */
  readonly s: number;
}

export interface LocateResult {
  readonly kind: 'lane' | 'connection';
  readonly id: string;
  /** Posición a lo largo del carril o de la conexión (m) y desplazamiento lateral con signo (+ izquierda). */
  readonly s: number;
  readonly d: number;
  readonly length: number;
  /** Diferencia de rumbo (rad, 0…π) entre el vehículo y el sentido del carril. */
  readonly headingDiff: number;
}

const CELL = 20;
const DEFAULT_LIMIT_KMH = 50;

/**
 * Red viaria indexada: carriles, conexiones (con su curva interna), conflictos entre movimientos y prioridades.
 * Es de solo lectura tras construirse; la validación de topología vive en `validate.ts`.
 */
export class RoadNetwork {
  readonly data: RoadData;
  readonly lanes = new Map<string, LaneRef>();
  readonly connections = new Map<string, ConnRef>();
  private readonly edges = new Map<string, EdgeData>();
  private readonly from = new Map<string, ConnRef[]>();
  private readonly to = new Map<string, ConnRef[]>();
  private readonly signsByLane = new Map<string, SignData[]>();
  private readonly grid = new Map<number, Array<{ kind: 'lane' | 'connection'; id: string }>>();
  private conflictList: Conflict[] | null = null;
  private conflictsByConn = new Map<string, Conflict[]>();
  private crossingHits: Map<string, CrossingHit[]> | null = null;

  constructor(data: RoadData) {
    this.data = data;
    for (const e of data.edges) this.edges.set(e.id, e);
    for (const l of data.lanes) {
      const edge = this.edges.get(l.edgeId);
      if (edge === undefined) throw new Error(`El carril ${l.id} apunta a la arista inexistente ${l.edgeId}`);
      this.lanes.set(l.id, { data: l, line: new Polyline(l.centerline), edge });
    }
    for (const s of data.signs) {
      const list = this.signsByLane.get(s.laneId);
      if (list === undefined) this.signsByLane.set(s.laneId, [s]);
      else list.push(s);
    }
    for (const list of this.signsByLane.values()) list.sort((a, b) => a.s - b.s);

    for (const c of data.connections) {
      const fromLane = this.lanes.get(c.from);
      const toLane = this.lanes.get(c.to);
      if (fromLane === undefined || toLane === undefined) throw new Error(`La conexión ${c.id} apunta a un carril inexistente (${c.from} → ${c.to})`);
      const a = fromLane.line.pointAt(fromLane.line.length);
      const b = toLane.line.pointAt(0);
      const ha = fromLane.line.headingAt(fromLane.line.length);
      // Si los extremos coinciden (carriles consecutivos de un anillo) la curva sería de longitud cero: se usa un tramo mínimo en el sentido de la marcha.
      const pts: readonly Vec2[] =
        c.curve ?? (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05 ? [a, [a[0] + Math.cos(ha) * 0.05, a[1] + Math.sin(ha) * 0.05]] : bezierBetween(a, ha, b, toLane.line.headingAt(0)));
      const stop = data.markings.find((m) => m.kind === 'stop-line' && m.laneId === c.from);
      const ref: ConnRef = { data: c, line: new Polyline(pts), width: toLane.data.width, fromLane, toLane, stopS: stop?.s ?? fromLane.line.length };
      this.connections.set(c.id, ref);
      this.push(this.from, c.from, ref);
      this.push(this.to, c.to, ref);
    }

    for (const l of this.lanes.values()) this.index('lane', l.data.id, l.line, l.data.width);
    for (const c of this.connections.values()) this.index('connection', c.data.id, c.line, c.width);
  }

  private push(map: Map<string, ConnRef[]>, key: string, v: ConnRef): void {
    const list = map.get(key);
    if (list === undefined) map.set(key, [v]);
    else list.push(v);
  }

  private key(gx: number, gy: number): number {
    return gx * 73856093 + gy * 19349663;
  }

  private index(kind: 'lane' | 'connection', id: string, line: Polyline, width: number): void {
    const b = line.bbox(width / 2 + 1);
    for (let gx = Math.floor(b.minX / CELL); gx <= Math.floor(b.maxX / CELL); gx++) {
      for (let gy = Math.floor(b.minY / CELL); gy <= Math.floor(b.maxY / CELL); gy++) {
        const k = this.key(gx, gy);
        const list = this.grid.get(k);
        if (list === undefined) this.grid.set(k, [{ kind, id }]);
        else list.push({ kind, id });
      }
    }
  }

  connectionsFrom(laneId: string): readonly ConnRef[] {
    return this.from.get(laneId) ?? [];
  }

  connectionsTo(laneId: string): readonly ConnRef[] {
    return this.to.get(laneId) ?? [];
  }

  signsOnLane(laneId: string): readonly SignData[] {
    return this.signsByLane.get(laneId) ?? [];
  }

  /** Carril (o conexión) bajo el punto (x, y) que mejor encaja con el rumbo `psi`. `null` si no hay ninguno a menos de media anchura + 0,75 m. */
  locate(x: number, y: number, psi: number): LocateResult | null {
    const cell = this.grid.get(this.key(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (cell === undefined) return null;
    let best: LocateResult | null = null;
    let bestScore = Infinity;
    for (const c of cell) {
      const lane = c.kind === 'lane' ? this.lanes.get(c.id) : undefined;
      const conn = c.kind === 'connection' ? this.connections.get(c.id) : undefined;
      const line = lane?.line ?? (conn as ConnRef).line;
      const width = lane?.data.width ?? (conn as ConnRef).width;
      const p = line.project(x, y);
      if (Math.abs(p.d) > width / 2 + 0.75) continue;
      const hd = Math.abs(angleDiff(psi, line.headingAt(p.s)));
      const score = Math.abs(p.d) + (hd > Math.PI / 2 ? 3 : 0) + (c.kind === 'connection' ? 0.001 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { kind: c.kind, id: c.id, s: p.s, d: p.d, length: line.length, headingDiff: hd };
      }
    }
    return best;
  }

  /**
   * Límite en vigor (km/h) para un vehículo que circula por un carril: el del último R-301 pasado en ese carril o, si no lo hay, el de la
   * arista (30 en zona 30). `inheritedKmh` es el límite que arrastra del tramo anterior si no hay señal en este carril.
   */
  speedLimitKmh(laneId: string, s: number, inheritedKmh?: number): number {
    const lane = this.lanes.get(laneId);
    if (lane === undefined) return inheritedKmh ?? DEFAULT_LIMIT_KMH;
    let limit = inheritedKmh ?? (lane.edge.zone30 === true ? 30 : lane.edge.limitKmh);
    for (const sign of this.signsOnLane(laneId)) {
      if (sign.s > s) break;
      if (sign.code === SIGN_CODES.SPEED_LIMIT && sign.value !== undefined) limit = sign.value;
    }
    return limit;
  }

  // ---------------------------------------------------------------- conflictos y prioridades

  /** Conflictos entre movimientos: cruces (trayectorias que se cortan) y confluencias (mismo carril de destino). Los que divergen no entran en conflicto. */
  get conflicts(): readonly Conflict[] {
    if (this.conflictList === null) this.computeConflicts();
    return this.conflictList as Conflict[];
  }

  conflictsOf(connectionId: string): readonly Conflict[] {
    if (this.conflictList === null) this.computeConflicts();
    return this.conflictsByConn.get(connectionId) ?? [];
  }

  private computeConflicts(): void {
    const list: Conflict[] = [];
    const conns = [...this.connections.values()];
    const boxes = conns.map((c) => c.line.bbox(c.width / 2));
    for (let i = 0; i < conns.length; i++) {
      for (let j = i + 1; j < conns.length; j++) {
        const a = conns[i] as ConnRef;
        const b = conns[j] as ConnRef;
        if (a.data.from === b.data.from) continue; // divergen
        const ba = boxes[i] as ReturnType<Polyline['bbox']>;
        const bb = boxes[j] as ReturnType<Polyline['bbox']>;
        if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) continue;
        const hit = this.firstIntersection(a.line, b.line);
        if (hit !== null) list.push({ a: a.data.id, b: b.data.id, kind: 'cross', ...hit });
        else if (a.data.to === b.data.to) list.push({ a: a.data.id, b: b.data.id, kind: 'merge', sA: a.line.length, sB: b.line.length, x: a.line.pts[a.line.pts.length - 1]![0], y: a.line.pts[a.line.pts.length - 1]![1] });
      }
    }
    this.conflictList = list;
    this.conflictsByConn = new Map();
    for (const c of list) {
      for (const [self, other, sSelf, sOther] of [[c.a, c.b, c.sA, c.sB], [c.b, c.a, c.sB, c.sA]] as const) {
        const entry: Conflict = { a: self, b: other, kind: c.kind, sA: sSelf, sB: sOther, x: c.x, y: c.y };
        const l = this.conflictsByConn.get(self);
        if (l === undefined) this.conflictsByConn.set(self, [entry]);
        else l.push(entry);
      }
    }
  }

  private firstIntersection(a: Polyline, b: Polyline): { sA: number; sB: number; x: number; y: number } | null {
    let best: { sA: number; sB: number; x: number; y: number } | null = null;
    for (let i = 0; i < a.pts.length - 1; i++) {
      for (let j = 0; j < b.pts.length - 1; j++) {
        const p = a.pts[i] as Vec2;
        const q = a.pts[i + 1] as Vec2;
        const r = b.pts[j] as Vec2;
        const s = b.pts[j + 1] as Vec2;
        const h = segmentIntersection(p, q, r, s);
        if (h === null) continue;
        const sA = (a.cum[i] as number) + h.t * ((a.cum[i + 1] as number) - (a.cum[i] as number));
        if (best === null || sA < best.sA) {
          best = { sA, sB: (b.cum[j] as number) + h.u * ((b.cum[j + 1] as number) - (b.cum[j] as number)), x: p[0] + h.t * (q[0] - p[0]), y: p[1] + h.t * (q[1] - p[1]) };
        }
      }
    }
    return best;
  }

  /** Pasos de peatones que cruzan la ruta de cada movimiento: en su carril de aproximación, dentro del cruce o en el carril de salida. */
  crossingsOf(connectionId: string): readonly CrossingHit[] {
    if (this.crossingHits === null) {
      this.crossingHits = new Map();
      for (const conn of this.connections.values()) {
        const hits: CrossingHit[] = [];
        for (const cr of this.data.crossings) {
          const approach = this.hitCrossing(conn.fromLane.line, cr);
          if (approach !== null) hits.push({ crossingId: cr.id, where: 'approach', s: approach });
          const inside = this.hitCrossing(conn.line, cr);
          if (inside !== null) hits.push({ crossingId: cr.id, where: 'inside', s: inside });
          const exit = this.hitCrossing(conn.toLane.line, cr);
          if (exit !== null) hits.push({ crossingId: cr.id, where: 'exit', s: exit });
        }
        this.crossingHits.set(conn.data.id, hits);
      }
    }
    return this.crossingHits.get(connectionId) ?? [];
  }

  private hitCrossing(line: Polyline, cr: CrossingData): number | null {
    let best: number | null = null;
    for (let i = 0; i < line.pts.length - 1; i++) {
      for (let j = 0; j < cr.geometry.length - 1; j++) {
        const h = segmentIntersection(line.pts[i] as Vec2, line.pts[i + 1] as Vec2, cr.geometry[j] as Vec2, cr.geometry[j + 1] as Vec2);
        if (h === null) continue;
        const s = (line.cum[i] as number) + h.t * ((line.cum[i + 1] as number) - (line.cum[i] as number));
        if (best === null || s < best) best = s;
      }
    }
    return best;
  }

  /**
   * Prioridad ESTÁTICA entre dos movimientos en conflicto, por su control: `-1` si `a` debe ceder a `b`, `1` si `b` debe ceder a `a`, `0` si no
   * hay jerarquía (se resuelve por la regla de la derecha, `rightOfWay`). Los semáforos no entran aquí: sus fases evitan los conflictos
   * (el validador lo comprueba) salvo los giros permisivos, que ceden.
   */
  staticPriority(aId: string, bId: string): -1 | 0 | 1 {
    const a = this.connections.get(aId);
    const b = this.connections.get(bId);
    if (a === undefined || b === undefined) return 0;
    const ra = controlRank(a.data.control, a.data.permissive === true);
    const rb = controlRank(b.data.control, b.data.permissive === true);
    return ra === rb ? 0 : ra < rb ? 1 : -1;
  }

  /** Regla de la derecha en un conflicto sin jerarquía: `true` si `a` cede a `b` por venir `b` por su derecha. */
  aYieldsToRight(c: Conflict): boolean {
    const a = this.connections.get(c.a);
    const b = this.connections.get(c.b);
    if (a === undefined || b === undefined) return false;
    const ha = a.line.headingAt(c.kind === 'merge' ? 0 : c.sA);
    const hb = b.line.headingAt(c.kind === 'merge' ? 0 : c.sB);
    return Math.sin(hb - ha) > 1e-6;
  }

  /**
   * ¿Debe `a` ceder el paso a `b` en este conflicto? Orden: jerarquía por control; si no la hay, el giro a la izquierda cede a los demás
   * movimientos (los que circulan en sentido contrario o por su derecha); y si tampoco, la regla de la derecha. 🟡 La regla del giro a la
   * izquierda se contrasta con el Reglamento General de Circulación en la Fase 5.
   */
  mustYield(c: Conflict): boolean {
    const p = this.staticPriority(c.a, c.b);
    if (p !== 0) return p === -1;
    const a = this.connections.get(c.a);
    const b = this.connections.get(c.b);
    if (a !== undefined && b !== undefined) {
      const la = a.data.maneuver === 'left';
      const lb = b.data.maneuver === 'left';
      if (la !== lb) return la;
    }
    return this.aYieldsToRight(c);
  }
}

/** 0 = máxima prioridad. Un semáforo verde manda sobre lo que no es semáforo; un giro permisivo cede como un «ceda». */
function controlRank(c: ControlData, permissive: boolean): number {
  switch (c.kind) {
    case 'priority':
      return 0;
    case 'signal':
      return permissive ? 3 : 1;
    case 'none':
      return 2;
    case 'yield':
    case 'roundabout-entry':
      return 3;
    case 'stop':
      return 4;
  }
}
