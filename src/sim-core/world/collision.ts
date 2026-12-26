import type { PlanarVehicle } from '../vehicle/chassis.ts';

/**
 * Colisión propia 2D (T2-07, ADR-0005/ADR-0010). El coche es un rectángulo orientado (OBB) sobre el plano; el mundo son polígonos
 * estáticos (edificios, muros, bordillos con grosor) y círculos (peatones). Sin dependencias, determinista y probable en Node.
 *
 *  · Detección: puntos de muestreo del contorno del coche dentro de cada polígono (normal = la de la arista más cercana) más los
 *    vértices del polígono dentro del OBB (normal = la de la cara más cercana del coche). Los polígonos candidatos salen de una
 *    rejilla uniforme.
 *  · Respuesta: impulsos secuenciales con acumulación (normal con restitución + rozamiento de Coulomb) sobre (vx, vy, ω) del centro
 *    de gravedad, y corrección de posición Gauss-Seidel con holgura. Los peatones se tratan como cuerpos ligeros gestionados por el
 *    sistema de peatones; los coches del tráfico son OBB cinemáticos con velocidad relativa, sin impulso recíproco al agente.
 *
 * Límites (documentados en docs/modules/collision.md): sin detección continua (un muro de 0,3 m se atraviesa por encima de ~250 km/h
 * a 60 Hz), sin subir bordillos (el bordillo es un muro bajo con más rozamiento), sin geometría 3D, sin deformación ni daños, el
 * coche no hace rodar ni cabecear al chocar (solo plano).
 */

export type ObstacleKind = 'building' | 'wall' | 'curb';

export interface ContactEvent {
  readonly type: 'COLLISION' | 'PEDESTRIAN_HIT';
  readonly kind: ObstacleKind | 'pedestrian' | 'vehicle';
  readonly obstacleId: number;
  /** Velocidad de aproximación en la normal del contacto (m/s). */
  readonly speed: number;
  readonly x: number;
  readonly y: number;
  /** Tiempo de simulación del vehículo (s). */
  readonly t: number;
}

/** Huella del coche respecto a su centro de gravedad (m): hasta el paragolpes delantero, hasta el trasero y semiancho. */
export interface VehicleFootprint {
  readonly front: number;
  readonly rear: number;
  readonly halfWidth: number;
}

/** SEAT Ibiza (2017–): 4,06 m de largo, 1,78 m de ancho. CG a ~1,85 m del paragolpes delantero. */
export const IBIZA_FOOTPRINT: VehicleFootprint = { front: 1.85, rear: 2.21, halfWidth: 0.89 };

interface Material {
  readonly restitution: number;
  readonly friction: number;
}
const MATERIALS: Record<ObstacleKind, Material> = {
  building: { restitution: 0.15, friction: 0.5 },
  wall: { restitution: 0.15, friction: 0.5 },
  curb: { restitution: 0.05, friction: 0.7 },
};
const PEDESTRIAN_MASS = 75;
const MAX_CONTACTS = 64;
/** Con 6 iteraciones un choque frontal simétrico giraba el coche hasta 6° a 150 km/h (sesgo del orden secuencial); con 12+ queda en 0,1°. */
const SOLVER_ITERATIONS = 16;
/** Tras el primer contacto con un peatón, ese peatón deja de colisionar durante este tiempo (s): el sistema de peatones decide el resto. */
const PEDESTRIAN_DEAD_SECONDS = 2;
const PEDESTRIAN_EVENT_MIN_SPEED = 0.05;
const POSITION_BETA = 0.8;
const POSITION_SLOP = 0.005;
const SAMPLE_SPACING = 0.6;
const EVENT_MIN_SPEED = 0.3;
const EVENT_REARM_SECONDS = 0.5;

interface Poly {
  readonly id: number;
  readonly kind: ObstacleKind;
  /** Vértices en sentido antihorario: x0, y0, x1, y1, … */
  readonly pts: Float64Array;
  readonly n: number;
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}
export interface CircleOptions {
  /** `pedestrian` conserva el comportamiento histórico; `vehicle` es un obstáculo móvil cinemático. */
  readonly kind?: 'pedestrian' | 'vehicle';
  /** Velocidad de un vehículo del tráfico en ejes mundiales (m/s). */
  readonly velocityX?: number;
  readonly velocityY?: number;
  readonly restitution?: number;
  readonly friction?: number;
}
interface Circle {
  id: number;
  x: number;
  y: number;
  r: number;
  kind: 'pedestrian' | 'vehicle';
  velocityX: number;
  velocityY: number;
  restitution: number;
  friction: number;
  shape: 'circle' | 'box';
  psi: number;
  halfLength: number;
  halfWidth: number;
  /** Tiempo (s) hasta el que este peatón no colisiona, tras un atropello. */
  deadUntil: number;
}

export class CollisionWorld {
  private readonly cell: number;
  private readonly polys: Poly[] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly circles = new Map<number, Circle>();
  private nextId = 1;
  private readonly lastContact = new Map<number, number>();
  private stamp = 0;
  private seen = new Int32Array(16);

  // Contactos del subpaso (arrays reutilizados, sin asignaciones en el camino caliente)
  private readonly cx = new Float64Array(MAX_CONTACTS);
  private readonly cy = new Float64Array(MAX_CONTACTS);
  private readonly nx = new Float64Array(MAX_CONTACTS);
  private readonly ny = new Float64Array(MAX_CONTACTS);
  private readonly depth = new Float64Array(MAX_CONTACTS);
  private readonly accN = new Float64Array(MAX_CONTACTS);
  private readonly accT = new Float64Array(MAX_CONTACTS);
  private readonly owner = new Int32Array(MAX_CONTACTS); // índice de polígono o −1 − id de círculo
  private readonly approach = new Float64Array(MAX_CONTACTS);
  private readonly bounce = new Float64Array(MAX_CONTACTS);
  private count = 0;

  constructor(cellSize = 10) {
    this.cell = cellSize;
  }

  get polygonCount(): number {
    return this.polys.length;
  }

  /** Añade un polígono simple (cualquier orientación). Devuelve su id. */
  addPolygon(points: ReadonlyArray<readonly [number, number]>, kind: ObstacleKind): number {
    if (points.length < 3) throw new Error('Un polígono necesita al menos 3 vértices');
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i] as readonly [number, number];
      const [x1, y1] = points[(i + 1) % points.length] as readonly [number, number];
      area += x0 * y1 - x1 * y0;
    }
    const ordered = area >= 0 ? points : [...points].reverse();
    const pts = new Float64Array(ordered.length * 2);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    ordered.forEach(([x, y], i) => {
      pts[2 * i] = x;
      pts[2 * i + 1] = y;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    });
    const id = this.nextId++;
    const poly: Poly = { id, kind, pts, n: ordered.length, minX, minY, maxX, maxY };
    const index = this.polys.length;
    this.polys.push(poly);
    if (this.seen.length < this.polys.length) this.seen = new Int32Array(Math.max(16, this.polys.length * 2));
    for (let gx = Math.floor(minX / this.cell); gx <= Math.floor(maxX / this.cell); gx++) {
      for (let gy = Math.floor(minY / this.cell); gy <= Math.floor(maxY / this.cell); gy++) {
        const key = this.key(gx, gy);
        const list = this.grid.get(key);
        if (list === undefined) this.grid.set(key, [index]);
        else list.push(index);
      }
    }
    return id;
  }

  /** Muro o bordillo como rectángulo de `thickness` m centrado en el segmento a→b. */
  addWall(ax: number, ay: number, bx: number, by: number, thickness: number, kind: ObstacleKind = 'wall'): number {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len === 0) throw new Error('Segmento de longitud cero');
    const px = (-dy / len) * (thickness / 2);
    const py = (dx / len) * (thickness / 2);
    return this.addPolygon(
      [
        [ax + px, ay + py],
        [bx + px, by + py],
        [bx - px, by - py],
        [ax - px, ay - py],
      ],
      kind,
    );
  }

  /**
   * Crea o mueve un círculo. Por defecto es un peatón para mantener la API existente.
   * Los vehículos del tráfico se modelan con `setVehicleBox` como OBB cinemáticos; su velocidad se
   * considera al calcular el impacto, aunque todavía no reciben el impulso recíproco.
   */
  setCircle(id: number, x: number, y: number, r: number, options: CircleOptions = {}): void {
    const kind = options.kind ?? 'pedestrian';
    const c = this.circles.get(id);
    if (c === undefined) this.circles.set(id, {
      id, x, y, r, kind,
      velocityX: options.velocityX ?? 0,
      velocityY: options.velocityY ?? 0,
      restitution: options.restitution ?? (kind === 'vehicle' ? 0.1 : 0),
      friction: options.friction ?? (kind === 'vehicle' ? 0.35 : 0),
      shape: 'circle', psi: 0, halfLength: 0, halfWidth: 0,
      deadUntil: -Infinity,
    });
    else {
      c.x = x;
      c.y = y;
      c.r = r;
      c.kind = kind;
      c.velocityX = options.velocityX ?? 0;
      c.velocityY = options.velocityY ?? 0;
      c.restitution = options.restitution ?? (kind === 'vehicle' ? 0.1 : 0);
      c.friction = options.friction ?? (kind === 'vehicle' ? 0.35 : 0);
      c.shape = 'circle'; c.psi = 0; c.halfLength = 0; c.halfWidth = 0;
      if (kind !== 'pedestrian') c.deadUntil = -Infinity;
    }
  }

  /** Crea o mueve un vehículo de tráfico como caja orientada (no como círculo). */
  setVehicleBox(id: number, x: number, y: number, halfLength: number, halfWidth: number, psi: number, velocityX = 0, velocityY = 0): void {
    if (![x, y, halfLength, halfWidth, psi, velocityX, velocityY].every(Number.isFinite) || halfLength <= 0 || halfWidth <= 0) {
      throw new Error('Geometría o velocidad no válida para el vehículo de tráfico');
    }
    let c = this.circles.get(id);
    if (!c) {
      c = { id, x, y, r: 0, kind: 'vehicle', velocityX, velocityY, restitution: 0.1, friction: 0.35,
        shape: 'box', psi, halfLength, halfWidth, deadUntil: -Infinity };
      this.circles.set(id, c);
    } else {
      c.x = x; c.y = y; c.r = 0; c.kind = 'vehicle';
      c.velocityX = velocityX; c.velocityY = velocityY;
      c.restitution = 0.1; c.friction = 0.35;
      c.shape = 'box'; c.psi = psi; c.halfLength = halfLength; c.halfWidth = halfWidth; c.deadUntil = -Infinity;
    }
  }

  removeCircle(id: number): void {
    this.circles.delete(id);
  }

  private key(gx: number, gy: number): number {
    return gx * 73856093 + gy * 19349663;
  }

  /** Resuelve las colisiones del coche con el mundo en este subpaso. Devuelve el número de contactos detectados. */
  resolve(ch: PlanarVehicle, fp: VehicleFootprint, t: number, events: ContactEvent[]): number {
    const cp = Math.cos(ch.psi);
    const sp = Math.sin(ch.psi);
    const mid = (fp.front - fp.rear) / 2;
    const hl = (fp.front + fp.rear) / 2;
    const hw = fp.halfWidth;
    const ccx = ch.x + mid * cp;
    const ccy = ch.y + mid * sp;
    this.count = 0;

    // AABB del OBB para la consulta de la rejilla
    const ex = hl * Math.abs(cp) + hw * Math.abs(sp);
    const ey = hl * Math.abs(sp) + hw * Math.abs(cp);
    this.collectContacts(ccx, ccy, cp, sp, hl, hw, ccx - ex, ccy - ey, ccx + ex, ccy + ey, t);
    if (this.count === 0) return 0;

    const m = ch.params.mass;
    const inertia = ch.params.yawInertia;
    // Velocidades en ejes de mundo del CG
    let vx = ch.u * cp - ch.v * sp;
    let vy = ch.u * sp + ch.v * cp;
    let w = ch.r;
    const px = ch.x;
    const py = ch.y;

    // Velocidad de aproximación (antes de resolver) para eventos
    for (let k = 0; k < this.count; k++) {
      const rx = (this.cx[k] as number) - px;
      const ry = (this.cy[k] as number) - py;
      const o0 = this.owner[k] as number;
      const circle = o0 < 0 ? this.circles.get(-1 - o0) : undefined;
      const vn = (vx - (circle?.velocityX ?? 0) - w * ry) * (this.nx[k] as number) + (vy - (circle?.velocityY ?? 0) + w * rx) * (this.ny[k] as number);
      this.approach[k] = Math.max(0, -vn);
      // Objetivo de rebote fijado UNA vez con la velocidad relativa previa.
      this.bounce[k] = o0 >= 0
        ? (this.approach[k]! > 1 ? MATERIALS[(this.polys[o0] as Poly).kind].restitution * this.approach[k]! : 0)
        : circle?.kind === 'vehicle' ? circle.restitution * this.approach[k]! : 0;
      this.accN[k] = 0;
      this.accT[k] = 0;
    }

    // Impulsos secuenciales con acumulación (16 iteraciones)
    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      for (let k = 0; k < this.count; k++) {
        const o = this.owner[k] as number;
        const circle = o < 0 ? this.circles.get(-1 - o) : undefined;
        if (o < 0 && circle?.kind === 'pedestrian' && iter > 0) continue; // peatón: un único intercambio de momento
        const mat = o >= 0 ? MATERIALS[(this.polys[o] as Poly).kind] : { restitution: circle?.restitution ?? 0, friction: circle?.friction ?? 0 };
        // El vehículo del tráfico es cinemático: solo se integra el coche del jugador.
        // Para peatones se conserva la masa efectiva histórica de 75 kg.
        const invMass = o >= 0 || circle?.kind === 'vehicle' ? 1 / m : 1 / m + 1 / PEDESTRIAN_MASS;
        const nxk = this.nx[k] as number;
        const nyk = this.ny[k] as number;
        const rx = (this.cx[k] as number) - px;
        const ry = (this.cy[k] as number) - py;
        const rxn = rx * nyk - ry * nxk;
        const kN = invMass + (rxn * rxn) / inertia;
        const vn = (vx - (circle?.velocityX ?? 0) - w * ry) * nxk + (vy - (circle?.velocityY ?? 0) + w * rx) * nyk;
        let dj = (this.bounce[k]! - vn) / kN;
        const old = this.accN[k] as number;
        this.accN[k] = Math.max(0, old + dj);
        dj = (this.accN[k] as number) - old;
        vx += dj * nxk * (1 / m);
        vy += dj * nyk * (1 / m);
        w += (dj * rxn) / inertia;

        if (o < 0 && circle?.kind === 'pedestrian') continue;
        // Rozamiento de Coulomb en la tangente
        const tx = -nyk;
        const ty = nxk;
        const rxt = rx * ty - ry * tx;
        const kT = invMass + (rxt * rxt) / inertia;
        const vt = (vx - (circle?.velocityX ?? 0) - w * ry) * tx + (vy - (circle?.velocityY ?? 0) + w * rx) * ty;
        let djt = -vt / kT;
        const maxF = mat.friction * (this.accN[k] as number);
        const oldT = this.accT[k] as number;
        this.accT[k] = Math.max(-maxF, Math.min(maxF, oldT + djt));
        djt = (this.accT[k] as number) - oldT;
        vx += djt * tx * (1 / m);
        vy += djt * ty * (1 / m);
        w += (djt * rxt) / inertia;
      }
    }

    // Corrección de posición Gauss-Seidel: cada contacto descuenta lo que ya han empujado los anteriores
    let pushX = 0;
    let pushY = 0;
    for (let k = 0; k < this.count; k++) {
      const owner = this.owner[k] as number;
      if (owner < 0 && this.circles.get(-1 - owner)?.kind === 'pedestrian') continue; // el sistema de peatones gestiona el atropello
      const remaining = (this.depth[k] as number) - (pushX * (this.nx[k] as number) + pushY * (this.ny[k] as number));
      const corr = Math.max(0, remaining - POSITION_SLOP) * POSITION_BETA;
      pushX += corr * (this.nx[k] as number);
      pushY += corr * (this.ny[k] as number);
    }
    ch.x += pushX;
    ch.y += pushY;

    // De vuelta a ejes del coche
    ch.u = vx * cp + vy * sp;
    ch.v = -vx * sp + vy * cp;
    ch.r = w;

    // Eventos: el primer contacto de cada obstáculo tras un reposo, con la mayor velocidad de aproximación
    for (let k = 0; k < this.count; k++) {
      const o = this.owner[k] as number;
      const id = o >= 0 ? (this.polys[o] as Poly).id : -1 - o;
      const key = o >= 0 ? id : -1_000_000 - id;
      const speed = this.approach[k] as number;
      const last = this.lastContact.get(key);
      const circle = o < 0 ? this.circles.get(id) : undefined;
      const pedestrian = o < 0 && circle?.kind === 'pedestrian';
      const minSpeed = pedestrian ? PEDESTRIAN_EVENT_MIN_SPEED : EVENT_MIN_SPEED;
      if (speed >= minSpeed && (last === undefined || t - last > EVENT_REARM_SECONDS)) {
        events.push({
          type: pedestrian ? 'PEDESTRIAN_HIT' : 'COLLISION',
          kind: o >= 0 ? (this.polys[o] as Poly).kind : pedestrian ? 'pedestrian' : 'vehicle',
          obstacleId: id,
          speed,
          x: this.cx[k] as number,
          y: this.cy[k] as number,
          t,
        });
      }
      if (pedestrian && circle) circle.deadUntil = t + PEDESTRIAN_DEAD_SECONDS;
      this.lastContact.set(key, t);
    }
    return this.count;
  }

  private addContact(x: number, y: number, nx: number, ny: number, depth: number, owner: number): void {
    if (this.count >= MAX_CONTACTS) return;
    const k = this.count++;
    this.cx[k] = x;
    this.cy[k] = y;
    this.nx[k] = nx;
    this.ny[k] = ny;
    this.depth[k] = depth;
    this.owner[k] = owner;
  }

  private collectContacts(ccx: number, ccy: number, cp: number, sp: number, hl: number, hw: number, minX: number, minY: number, maxX: number, maxY: number, t: number): void {
    // Candidatos de la rejilla (sin duplicados, con marca)
    this.stamp++;
    for (let gx = Math.floor(minX / this.cell); gx <= Math.floor(maxX / this.cell); gx++) {
      for (let gy = Math.floor(minY / this.cell); gy <= Math.floor(maxY / this.cell); gy++) {
        const list = this.grid.get(this.key(gx, gy));
        if (list === undefined) continue;
        for (const idx of list) {
          const poly = this.polys[idx] as Poly;
          if (this.seen[idx] === this.stamp) continue;
          this.seen[idx] = this.stamp;
          if (poly.maxX < minX || poly.minX > maxX || poly.maxY < minY || poly.minY > maxY) continue;
          this.polygonContacts(idx, poly, ccx, ccy, cp, sp, hl, hw);
        }
      }
    }
    for (const c of this.circles.values()) {
      if (t < c.deadUntil) continue;
      if (c.shape === 'box') {
        const boxEx = c.halfLength * Math.abs(Math.cos(c.psi)) + c.halfWidth * Math.abs(Math.sin(c.psi));
        const boxEy = c.halfLength * Math.abs(Math.sin(c.psi)) + c.halfWidth * Math.abs(Math.cos(c.psi));
        if (c.x + boxEx < minX || c.x - boxEx > maxX || c.y + boxEy < minY || c.y - boxEy > maxY) continue;
        const bc = Math.cos(c.psi), bs = Math.sin(c.psi);
        const dx = ccx - c.x, dy = ccy - c.y;
        const axes: readonly [number, number][] = [[cp, sp], [-sp, cp], [bc, bs], [-bs, bc]];
        let minOverlap = Infinity, nxw = 0, nyw = 0, playerRadius = 0, boxRadius = 0;
        for (const [ax, ay] of axes) {
          const rp = hl * Math.abs(ax * cp + ay * sp) + hw * Math.abs(-ax * sp + ay * cp);
          const rb = c.halfLength * Math.abs(ax * bc + ay * bs) + c.halfWidth * Math.abs(-ax * bs + ay * bc);
          const signed = dx * ax + dy * ay;
          const overlap = rp + rb - Math.abs(signed);
          if (overlap <= 0) { minOverlap = -1; break; }
          if (overlap < minOverlap) {
            minOverlap = overlap;
            const sign = Math.abs(signed) > 1e-9 ? Math.sign(signed) : 1;
            nxw = ax * sign; nyw = ay * sign;
            playerRadius = rp; boxRadius = rb;
          }
        }
        if (minOverlap < 0 || !Number.isFinite(minOverlap)) continue;
        // Punto medio entre las caras de soporte en contacto; permite un momento de guiñada realista.
        const pax = ccx - nxw * playerRadius, pay = ccy - nyw * playerRadius;
        const pbx = c.x + nxw * boxRadius, pby = c.y + nyw * boxRadius;
        this.addContact((pax + pbx) * 0.5, (pay + pby) * 0.5, nxw, nyw, minOverlap, -1 - c.id);
        continue;
      }
      if (c.x + c.r < minX || c.x - c.r > maxX || c.y + c.r < minY || c.y - c.r > maxY) continue;
      // Punto del OBB del jugador más cercano al centro del círculo (peatón).
      const dx = c.x - ccx;
      const dy = c.y - ccy;
      const lx = dx * cp + dy * sp;
      const ly = -dx * sp + dy * cp;
      const qx = Math.max(-hl, Math.min(hl, lx));
      const qy = Math.max(-hw, Math.min(hw, ly));
      const ddx = lx - qx;
      const ddy = ly - qy;
      const dist = Math.hypot(ddx, ddy);
      if (dist >= c.r) continue;
      // Normal del círculo hacia el coche (de obstáculo a coche)
      let nxw: number;
      let nyw: number;
      if (dist > 1e-9) {
        const nlx = -ddx / dist;
        const nly = -ddy / dist;
        nxw = nlx * cp - nly * sp;
        nyw = nlx * sp + nly * cp;
      } else {
        nxw = -dx;
        nyw = -dy;
        const l = Math.hypot(nxw, nyw) || 1;
        nxw /= l;
        nyw /= l;
      }
      this.addContact(ccx + qx * cp - qy * sp, ccy + qx * sp + qy * cp, nxw, nyw, c.r - dist, -1 - c.id);
    }
  }

  private polygonContacts(index: number, poly: Poly, ccx: number, ccy: number, cp: number, sp: number, hl: number, hw: number): void {
    const pts = poly.pts;
    const n = poly.n;
    // A) puntos del contorno del coche dentro del polígono
    const nxs = Math.max(1, Math.ceil((2 * hl) / SAMPLE_SPACING));
    const nys = Math.max(1, Math.ceil((2 * hw) / SAMPLE_SPACING));
    const sample = (lx: number, ly: number): void => {
      const x = ccx + lx * cp - ly * sp;
      const y = ccy + lx * sp + ly * cp;
      if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) return;
      if (!pointInPolygon(pts, n, x, y)) return;
      // Arista de entrada: la más cercana de las que MIRAN AL CENTRO DEL COCHE (el centro queda del lado por el que llegó). Sin estado
      // y válido también tras un rebote; con una heurística por velocidad, un muro fino empujaba al coche hacia el otro lado. Si
      // ninguna mira al centro (el centro también está dentro del polígono), la más cercana de todas.
      let best = Infinity;
      let bnx = 0;
      let bny = 0;
      for (let pass = 0; pass < 2 && best === Infinity; pass++) {
        for (let i = 0; i < n; i++) {
          const ax = pts[2 * i] as number;
          const ay = pts[2 * i + 1] as number;
          const bx = pts[2 * ((i + 1) % n)] as number;
          const by = pts[2 * ((i + 1) % n) + 1] as number;
          const dx = bx - ax;
          const dy = by - ay;
          const len2 = dx * dx + dy * dy;
          const len = Math.sqrt(len2) || 1;
          const enx = dy / len; // normal saliente de un polígono antihorario
          const eny = -dx / len;
          if (pass === 0 && enx * (ccx - ax) + eny * (ccy - ay) <= 0) continue;
          const tt = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
          const d = Math.hypot(x - (ax + tt * dx), y - (ay + tt * dy));
          if (d < best) {
            best = d;
            bnx = enx;
            bny = eny;
          }
        }
      }
      this.addContact(x, y, bnx, bny, best, index);
    };
    for (let i = 0; i <= nxs; i++) {
      const lx = -hl + (2 * hl * i) / nxs;
      sample(lx, hw);
      sample(lx, -hw);
    }
    for (let j = 1; j < nys; j++) {
      const ly = -hw + (2 * hw * j) / nys;
      sample(hl, ly);
      sample(-hl, ly);
    }
    // B) vértices del polígono dentro del OBB
    for (let i = 0; i < n; i++) {
      const wx = pts[2 * i] as number;
      const wy = pts[2 * i + 1] as number;
      const dx = wx - ccx;
      const dy = wy - ccy;
      const lx = dx * cp + dy * sp;
      const ly = -dx * sp + dy * cp;
      if (Math.abs(lx) > hl || Math.abs(ly) > hw) continue;
      const dX = hl - Math.abs(lx);
      const dY = hw - Math.abs(ly);
      // Cara más cercana del coche (el vértice del obstáculo está dentro de él)
      const depths = [hl - lx, hl + lx, hw - ly, hw + ly]; // caras +x, −x, +y, −y
      let d = Infinity;
      let face = 0;
      for (let f = 0; f < 4; f++) {
        if ((depths[f] as number) < d) {
          d = depths[f] as number;
          face = f;
        }
      }
      const fx = face === 0 ? cp : face === 1 ? -cp : face === 2 ? -sp : sp;
      const fy = face === 0 ? sp : face === 1 ? -sp : face === 2 ? cp : -cp;
      this.addContact(wx, wy, -fx, -fy, d, index);
    }
  }
}

function pointInPolygon(pts: Float64Array, n: number, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i] as number;
    const yi = pts[2 * i + 1] as number;
    const xj = pts[2 * j] as number;
    const yj = pts[2 * j + 1] as number;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
