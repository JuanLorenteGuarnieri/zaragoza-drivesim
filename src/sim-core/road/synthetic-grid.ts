import { arcPoints } from './geometry.ts';
import { Builder, BOX, STOP_OFFSET } from './synthetic.ts';
import type { Leg } from './synthetic.ts';
import type { PedLinkData, PedNodeData, RoadData, Vec2 } from './types.ts';
import { SIGN_CODES } from './types.ts';

/**
 * Red SINTÉTICA de la Fase 4: una malla de `cols × rows` cruces separados `spacing` m, con calles de un carril por sentido que se prolongan
 * en tramos terminales (por donde entra y sale el tráfico). Sirve para probar 200 agentes durante 10 min; no es Zaragoza.
 *
 *   · (i + j) % 3 === 0  → cruce con SEMÁFOROS (4 pasos de peatones semaforizados)
 *   · (i + j) % 3 === 1  → calle principal E–O con prioridad; la N–S hace STOP
 *   · (i + j) % 3 === 2  → calle principal E–O con prioridad; la N–S cede el paso
 *   · el cruce central  → GLORIETA de 4 ramales
 *   · tramos con (i + j) par → paso de cebra a mitad de tramo
 *
 * Incluye el grafo peatonal (aceras, esquinas y pasos).
 */
export interface GridOptions {
  readonly cols?: number;
  readonly rows?: number;
  /** Distancia (m) entre centros de cruces contiguos. */
  readonly spacing?: number;
  /** Semilla de los desfases semafóricos. */
  readonly seed?: number;
}

const STUB = 80;
const RB_R = 16;
const RB_ARM = 22;
/** Separación lateral (m) entre los puntos de entrada y de salida de un ramal sobre el anillo (la isleta): con 1,6 m (la de los carriles) dos coches se solapan. */
const RB_SPLIT = 4;
const CW_OFFSET = 3;
const CW_HALF = 5; // semianchura del paso de peatones (ambos carriles + margen)

type JKind = 'signal' | 'stop' | 'yield' | 'roundabout';

export function buildTestGrid(o: GridOptions = {}): RoadData {
  const cols = o.cols ?? 6;
  const rows = o.rows ?? 5;
  const S = o.spacing ?? 120;
  const t = new Builder();
  const rbI = Math.floor(cols / 2);
  const rbJ = Math.floor(rows / 2);
  const kind = (i: number, j: number): JKind => (i === rbI && j === rbJ ? 'roundabout' : (i + j) % 3 === 0 ? 'signal' : (i + j) % 3 === 1 ? 'stop' : 'yield');
  const box = (i: number, j: number): number => (kind(i, j) === 'roundabout' ? RB_ARM : BOX);
  const cx = (i: number): number => i * S;
  const cy = (j: number): number => j * S;
  const jid = (i: number, j: number): string => `J${i}_${j}`;
  let seed = (o.seed ?? 1) >>> 0;
  const rnd = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  // ---- nodos
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) t.node(jid(i, j), cx(i), cy(j), kind(i, j) === 'roundabout' ? 'roundabout' : 'junction');
  type Street = { f: string; b: string };
  const H: Street[][] = []; // H[i][j]: del cruce (i,j) al (i+1,j); f = hacia el este
  const V: Street[][] = []; // V[i][j]: del cruce (i,j) al (i,j+1); f = hacia el norte
  const HW: Street[] = [];
  const HE: Street[] = [];
  const VS: Street[] = [];
  const VN: Street[] = [];
  const limit = 50;
  for (let j = 0; j < rows; j++) {
    t.node(`TW${j}`, -STUB, cy(j), 'end');
    t.node(`TE${j}`, cx(cols - 1) + STUB, cy(j), 'end');
    HW[j] = t.street(`HW${j}`, 'Calle (oeste)', `TW${j}`, jid(0, j), [-STUB, cy(j)], [cx(0) - box(0, j), cy(j)], limit, { terminalA: true });
    HE[j] = t.street(`HE${j}`, 'Calle (este)', jid(cols - 1, j), `TE${j}`, [cx(cols - 1) + box(cols - 1, j), cy(j)], [cx(cols - 1) + STUB, cy(j)], limit, { terminalB: true });
  }
  for (let i = 0; i < cols; i++) {
    t.node(`TS${i}`, cx(i), -STUB, 'end');
    t.node(`TN${i}`, cx(i), cy(rows - 1) + STUB, 'end');
    VS[i] = t.street(`VS${i}`, 'Avenida (sur)', `TS${i}`, jid(i, 0), [cx(i), -STUB], [cx(i), cy(0) - box(i, 0)], limit, { terminalA: true });
    VN[i] = t.street(`VN${i}`, 'Avenida (norte)', jid(i, rows - 1), `TN${i}`, [cx(i), cy(rows - 1) + box(i, rows - 1)], [cx(i), cy(rows - 1) + STUB], limit, { terminalB: true });
  }
  for (let i = 0; i < cols; i++) {
    H[i] = [];
    V[i] = [];
  }
  for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows; j++) H[i]![j] = t.street(`H${i}_${j}`, 'Calle', jid(i, j), jid(i + 1, j), [cx(i) + box(i, j), cy(j)], [cx(i + 1) - box(i + 1, j), cy(j)], limit);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows - 1; j++) V[i]![j] = t.street(`V${i}_${j}`, 'Avenida', jid(i, j), jid(i, j + 1), [cx(i), cy(j) + box(i, j)], [cx(i), cy(j + 1) - box(i, j + 1)], limit);

  // ---- cruces
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const w = i > 0 ? (H[i - 1]![j] as Street) : (HW[j] as Street);
      const e = i < cols - 1 ? (H[i]![j] as Street) : (HE[j] as Street);
      const s = j > 0 ? (V[i]![j - 1] as Street) : (VS[i] as Street);
      const n = j < rows - 1 ? (V[i]![j] as Street) : (VN[i] as Street);
      const arrW = w.f, depW = w.b, arrE = e.b, depE = e.f, arrS = s.f, depS = s.b, arrN = n.b, depN = n.f;
      const k = kind(i, j);
      const p = `J${i}_${j}`;
      if (k === 'roundabout') {
        addRoundabout(t, cx(i), cy(j), { W: { entry: arrW, exit: depW }, E: { entry: arrE, exit: depE }, N: { entry: arrN, exit: depN }, S: { entry: arrS, exit: depS } }, p);
        continue;
      }
      if (k === 'signal') {
        const ew = `${p}_EW`, ns = `${p}_NS`, px = `${p}_PX`, py = `${p}_PY`;
        t.junction(cx(i), cy(j), { W: { arr: arrW, dep: depW }, E: { arr: arrE, dep: depE }, N: { arr: arrN, dep: depN }, S: { arr: arrS, dep: depS } }, (from, _to, m) => ({ control: { kind: 'signal', group: from === 'W' || from === 'E' ? ew : ns }, permissive: m !== 'straight' }), p);
        for (const l of [arrW, arrE, arrN, arrS]) t.stopLineBefore(l, STOP_OFFSET + 1);
        const cw = BOX + CW_OFFSET;
        const X = cx(i), Y = cy(j);
        t.crossing(`${p}_cW`, [[X - cw, Y - CW_HALF], [X - cw, Y + CW_HALF]], px);
        t.crossing(`${p}_cE`, [[X + cw, Y - CW_HALF], [X + cw, Y + CW_HALF]], px);
        t.crossing(`${p}_cS`, [[X - CW_HALF, Y - cw], [X + CW_HALF, Y - cw]], py);
        t.crossing(`${p}_cN`, [[X - CW_HALF, Y + cw], [X + CW_HALF, Y + cw]], py);
        t.plans.push({ id: `plan_${p}`, phases: [{ duration: 32, green: [ew, py] }, { duration: 28, green: [ns, px] }], amberSeconds: 3, allRedSeconds: 2, offset: Math.floor(rnd() * 60) });
        continue;
      }
      // prioridad en la E–O; la N–S hace STOP o cede
      t.junction(cx(i), cy(j), { W: { arr: arrW, dep: depW }, E: { arr: arrE, dep: depE }, N: { arr: arrN, dep: depN }, S: { arr: arrS, dep: depS } }, (from) => (from === 'W' || from === 'E' ? { control: { kind: 'priority' } } : { control: { kind: k === 'stop' ? 'stop' : 'yield' } }), p);
      for (const l of [arrN, arrS]) {
        t.stopLineBefore(l, 1.5);
        t.sign(k === 'stop' ? SIGN_CODES.STOP : SIGN_CODES.YIELD, l, t.laneLength(l) - 6);
      }
    }
  }
  // límite de velocidad inicial en cada tramo terminal de entrada
  for (let j = 0; j < rows; j++) {
    t.sign(SIGN_CODES.SPEED_LIMIT, (HW[j] as Street).f, 3, limit);
    t.sign(SIGN_CODES.SPEED_LIMIT, (HE[j] as Street).b, 3, limit);
  }
  for (let i = 0; i < cols; i++) {
    t.sign(SIGN_CODES.SPEED_LIMIT, (VS[i] as Street).f, 3, limit);
    t.sign(SIGN_CODES.SPEED_LIMIT, (VN[i] as Street).b, 3, limit);
  }

  // ---- pasos de cebra a mitad de tramo
  const zebraH = (i: number, j: number): boolean => (i + j) % 2 === 0;
  const nodes: PedNodeData[] = [];
  const links: PedLinkData[] = [];
  let nLink = 0;
  const node = (id: string, x: number, y: number): string => {
    nodes.push({ id, x, y });
    return id;
  };
  const link = (a: string, b: string, kindL: 'sidewalk' | 'crossing', crossingId?: string): void => {
    links.push({ id: `pl${++nLink}`, from: a, to: b, kind: kindL, ...(crossingId !== undefined ? { crossingId } : {}) });
  };
  // nodos de esquina por cruce y ramal: lado `a` = norte (ramales O/E) o este (ramales N/S); `b` = el opuesto
  const nid = (i: number, j: number, leg: Leg, side: 'a' | 'b'): string => `${i}_${j}_${leg}${side}`;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const ow = box(i, j) + CW_OFFSET;
      const X = cx(i), Y = cy(j);
      node(nid(i, j, 'W', 'a'), X - ow, Y + CW_HALF);
      node(nid(i, j, 'W', 'b'), X - ow, Y - CW_HALF);
      node(nid(i, j, 'E', 'a'), X + ow, Y + CW_HALF);
      node(nid(i, j, 'E', 'b'), X + ow, Y - CW_HALF);
      node(nid(i, j, 'N', 'a'), X + CW_HALF, Y + ow);
      node(nid(i, j, 'N', 'b'), X - CW_HALF, Y + ow);
      node(nid(i, j, 'S', 'a'), X + CW_HALF, Y - ow);
      node(nid(i, j, 'S', 'b'), X - CW_HALF, Y - ow);
      // esquinas
      link(nid(i, j, 'W', 'a'), nid(i, j, 'N', 'b'), 'sidewalk');
      link(nid(i, j, 'N', 'a'), nid(i, j, 'E', 'a'), 'sidewalk');
      link(nid(i, j, 'E', 'b'), nid(i, j, 'S', 'a'), 'sidewalk');
      link(nid(i, j, 'S', 'b'), nid(i, j, 'W', 'b'), 'sidewalk');
      if (kind(i, j) === 'signal') {
        link(nid(i, j, 'W', 'a'), nid(i, j, 'W', 'b'), 'crossing', `J${i}_${j}_cW`);
        link(nid(i, j, 'E', 'a'), nid(i, j, 'E', 'b'), 'crossing', `J${i}_${j}_cE`);
        link(nid(i, j, 'N', 'a'), nid(i, j, 'N', 'b'), 'crossing', `J${i}_${j}_cN`);
        link(nid(i, j, 'S', 'a'), nid(i, j, 'S', 'b'), 'crossing', `J${i}_${j}_cS`);
      }
    }
  }
  // aceras a lo largo de cada tramo, con el paso de cebra intermedio cuando lo hay
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows; j++) {
      const xm = (cx(i) + cx(i + 1)) / 2;
      const Y = cy(j);
      for (const side of ['a', 'b'] as const) {
        const a = nid(i, j, 'E', side);
        const b = nid(i + 1, j, 'W', side);
        if (zebraH(i, j)) {
          const m = node(`zH${i}_${j}${side}`, xm, Y + (side === 'a' ? CW_HALF : -CW_HALF));
          link(a, m, 'sidewalk');
          link(m, b, 'sidewalk');
        } else link(a, b, 'sidewalk');
      }
      if (zebraH(i, j)) {
        t.crossing(`ZH${i}_${j}`, [[xm, Y - CW_HALF], [xm, Y + CW_HALF]]);
        t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, (H[i]![j] as Street).f, (t.laneLength((H[i]![j] as Street).f)) / 2 - 12);
        t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, (H[i]![j] as Street).b, (t.laneLength((H[i]![j] as Street).b)) / 2 - 12);
        link(`zH${i}_${j}b`, `zH${i}_${j}a`, 'crossing', `ZH${i}_${j}`);
      }
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const ym = (cy(j) + cy(j + 1)) / 2;
      const X = cx(i);
      for (const side of ['a', 'b'] as const) {
        const a = nid(i, j, 'N', side);
        const b = nid(i, j + 1, 'S', side);
        if (zebraH(i, j + 1)) {
          const m = node(`zV${i}_${j}${side}`, X + (side === 'a' ? CW_HALF : -CW_HALF), ym);
          link(a, m, 'sidewalk');
          link(m, b, 'sidewalk');
        } else link(a, b, 'sidewalk');
      }
      if (zebraH(i, j + 1)) {
        t.crossing(`ZV${i}_${j}`, [[X - CW_HALF, ym], [X + CW_HALF, ym]]);
        t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, (V[i]![j] as Street).f, (t.laneLength((V[i]![j] as Street).f)) / 2 - 12);
        t.sign(SIGN_CODES.PEDESTRIAN_CROSSING, (V[i]![j] as Street).b, (t.laneLength((V[i]![j] as Street).b)) / 2 - 12);
        link(`zV${i}_${j}b`, `zV${i}_${j}a`, 'crossing', `ZV${i}_${j}`);
      }
    }
  }
  // pasos de cebra en los tramos terminales (conectan el perímetro del grafo peatonal con el resto)
  const stubZebra = (id: string, side: Leg, i: number, j: number, x: number, y: number, horizontalStreet: boolean): void => {
    const pa = node(`z${id}a`, horizontalStreet ? x : x + CW_HALF, horizontalStreet ? y + CW_HALF : y);
    const pb = node(`z${id}b`, horizontalStreet ? x : x - CW_HALF, horizontalStreet ? y - CW_HALF : y);
    link(nid(i, j, side, 'a'), pa, 'sidewalk');
    link(nid(i, j, side, 'b'), pb, 'sidewalk');
    t.crossing(`Z${id}`, horizontalStreet ? [[x, y - CW_HALF], [x, y + CW_HALF]] : [[x - CW_HALF, y], [x + CW_HALF, y]]);
    link(pb, pa, 'crossing', `Z${id}`);
  };
  for (let j = 0; j < rows; j++) {
    stubZebra(`W${j}`, 'W', 0, j, -STUB / 2, cy(j), true);
    stubZebra(`E${j}`, 'E', cols - 1, j, cx(cols - 1) + STUB / 2, cy(j), true);
  }
  for (let i = 0; i < cols; i++) {
    stubZebra(`S${i}`, 'S', i, 0, cx(i), -STUB / 2, false);
    stubZebra(`N${i}`, 'N', i, rows - 1, cx(i), cy(rows - 1) + STUB / 2, false);
  }
  t.pedGraph = { nodes, links };
  return t.build(`Malla sintética ${cols}×${rows} de la Fase 4`);
}

/** Glorieta de 4 ramales (anillo antihorario, radio 16 m, con isletas de 4 m): mismo patrón que la del pueblo de la Fase 3, con centro y prefijo propios. */
function addRoundabout(t: Builder, X: number, Y: number, arms: Record<Leg, { entry: string; exit: string }>, p: string): void {
  const eps = Math.asin(RB_SPLIT / RB_R);
  const order: Leg[] = ['E', 'N', 'W', 'S'];
  const ANG: Record<Leg, number> = { E: 0, N: Math.PI / 2, W: Math.PI, S: (3 * Math.PI) / 2 };
  const ring = {} as Record<Leg, { pass: string; next: string }>;
  const nodeId = `${p}`;
  const edgeId = `${p}_ring`;
  order.forEach((leg, i) => {
    const th = ANG[leg];
    const nextLeg = order[(i + 1) % 4] as Leg;
    const thNext = ANG[nextLeg] + (i === 3 ? 2 * Math.PI : 0);
    ring[leg] = {
      pass: t.lane(`${p}_${leg}_pass`, edgeId, arcPoints(X, Y, RB_R, th - eps, th + eps, 4), { ringOf: nodeId }),
      next: t.lane(`${p}_${leg}_next`, edgeId, arcPoints(X, Y, RB_R, th + eps, thNext - eps, 12), { ringOf: nodeId }),
    };
  });
  t.edge(edgeId, 'Glorieta', nodeId, nodeId, 'secondary', 50, { oneWay: true });
  order.forEach((leg, i) => {
    const nextLeg = order[(i + 1) % 4] as Leg;
    t.connect(`${p}_${leg}_ring1`, ring[leg].pass, ring[leg].next, 'straight', { kind: 'priority' });
    t.connect(`${p}_${leg}_ring2`, ring[leg].next, ring[nextLeg].pass, 'straight', { kind: 'priority' });
    t.connect(`${p}_${leg}_in`, arms[leg].entry, ring[leg].next, 'right', { kind: 'roundabout-entry' });
    t.connect(`${p}_${nextLeg}_out`, ring[leg].next, arms[nextLeg].exit, 'right', { kind: 'priority' });
    t.sign(SIGN_CODES.ROUNDABOUT, arms[leg].entry, t.laneLength(arms[leg].entry) - 8);
    t.sign(SIGN_CODES.YIELD, arms[leg].entry, t.laneLength(arms[leg].entry) - 6);
    t.stopLineBefore(arms[leg].entry, 1.5);
  });
}

export type { Vec2 };
