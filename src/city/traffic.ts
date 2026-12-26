/** Fases 2–5 (versión básica): grafo dirigido desde OSM, semáforos sintéticos, tráfico IDM, peatones y faltas. */
import { idmAccel, idmFree, type IdmParams } from '../sim-core/traffic/idm.ts';
import { section, stopLines } from './lanes.ts';
import { speedLimit } from './limits.ts';
import type { CityDrive } from './drive.ts';

type V = [number, number]; // metros
export interface Edge { a: V; b: V; len: number; psi: number; v0: number; lanes: number; laneW: number; half: number; oneway: boolean; rank: number }
export interface Agent { e: Edge; s: number; v: number; x: number; y: number; psi: number; wait: number; passed: string; lane: number; id: number; route: Edge[]; turn: number; brake: boolean }
export interface Ped { x: number; y: number; id: string; psi: number; walking: boolean; waiting: boolean }
interface Control { x: number; y: number; type: string; id: string; psi: number | null; group?: number; wide?: number }
export type Category = 'E' | 'D' | 'L';
export interface Fault { t: number; x: number; y: number; kmh: number; cat: Category; text: string }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const IDM: IdmParams = { speedFactor: 0.9, T: 1.5, s0: 2, a: 1.3, b: 1.8 };
const RANK: Record<string, number> = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2 };
const NO_CARS = /^(footway|path|pedestrian|steps|cycleway|track|corridor|construction|proposed|platform|bridleway)$/;

/** Ciclo provisional de 60 s; no sustituye un plan semafórico oficial por cruce. */
export function signalState(t: number, psi: number): 'green' | 'amber' | 'red' {
  const p = (t + (Math.abs(Math.sin(psi)) > 0.7 ? 30 : 0)) % 60;
  return p < 27 ? 'green' : p < 30 ? 'amber' : 'red';
}

/** Criterio DGT: 1 eliminatoria, 2 deficientes, 1 deficiente + 5 leves o 10 leves. */
export function passed(faults: readonly { cat: Category }[]): boolean {
  const n = (c: Category): number => faults.filter((f) => f.cat === c).length;
  return !n('E') && n('D') < 2 && !(n('D') && n('L') >= 5) && n('L') < 10;
}

/** Posición de `p` respecto a un móvil: distancia por delante y desvío lateral. */
const rel = (o: { x: number; y: number; psi: number }, p: { x: number; y: number }): V => {
  const dx = p.x - o.x, dy = p.y - o.y, c = Math.cos(o.psi), s = Math.sin(o.psi);
  return [dx * c + dy * s, Math.abs(dy * c - dx * s)];
};

export class Traffic {
  t = 0;
  agents: Agent[] = [];
  peds: Ped[] = [];
  private walkers: { e: Edge; s: number; id: number; v: number; x: number; y: number; psi: number }[] = [];
  private uid = 0;
  controls: Control[] = [];
  faults: Fault[] = [];
  exam = false;
  private edges: Edge[] = [];
  private next = new Map<string, Edge[]>();
  private center: V | null = null;
  private readonly prev = new Map<string, number>();
  private readonly slow = new Map<string, number>();
  private readonly cooldown = new Map<string, number>();
  private stalled = false;
  private rngState: number;
  private maxAgents = 25;
  private maxPedestrians = 35;

  constructor(seed = 20261226) {
    this.rngState = seed >>> 0 || 1;
  }

  /** Ajusta la densidad del visor (la flota gráfica admite hasta 80 coches y 100 peatones). */
  setDensity(vehicles: number, pedestrians = this.maxPedestrians): void {
    this.maxAgents = Math.max(0, Math.min(80, Math.trunc(vehicles)));
    this.maxPedestrians = Math.max(0, Math.min(100, Math.trunc(pedestrians)));
    if (this.agents.length > this.maxAgents) this.agents.length = this.maxAgents;
  }

  /** PRNG reproducible para poder repetir una sesión de tráfico con la misma semilla. */
  setSeed(seed: number): void { this.rngState = seed >>> 0 || 1; this.uid = 0; }
  private random(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 0x1_0000_0000;
  }

  invalidate(): void { this.center = null; }
  toggleExam(): void { this.exam = !this.exam; if (this.exam) { this.faults = []; this.cooldown.clear(); } }

  private rebuild(d: CityDrive, x: number, y: number): void {
    this.center = [x, y];
    this.edges = []; this.controls = []; this.next.clear();
    const near = (p: V): boolean => Math.hypot(p[0] - x, p[1] - y) < 400;
    const add = (a: V, b: V, v0: number, s: { per: number; laneW: number; w: number }, oneway: boolean, rank: number): void => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.1) return;
      const e = { a, b, len, v0, lanes: Math.min(4, s.per), laneW: s.laneW, half: s.w / 2, oneway, rank, psi: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      this.edges.push(e);
      const k = a.join();
      this.next.set(k, [...(this.next.get(k) ?? []), e]);
    };
    for (const data of d.data.values()) {
      for (const r of data.roads) {
        if (NO_CARS.test(r.type) || (r.tunnel && r.tunnel !== 'no')) continue;
        const pts = r.pts.map(([px, py]): V => [px / 10, py / 10]);
        const v0 = (speedLimit(r).kmh || 50) / 3.6;
        const one = r.oneway === 'yes' || r.oneway === '-1';
        const sec = section(r);
        const rank = r.roundabout ? 10 : (RANK[r.type.replace('_link', '')] ?? 1);
        for (let i = 1; i < pts.length; i++) {
          if (!near(pts[i]!)) continue;
          if (r.oneway !== '-1') add(pts[i - 1]!, pts[i]!, v0, sec, one, rank);
          if (r.oneway !== 'yes') add(pts[i]!, pts[i - 1]!, v0, sec, one, rank);
        }
      }
    }
    const all = [...d.data.values()];
    const roads = all.flatMap((s) => s.roads).filter((r) => r.pts.some((p) => near([p[0] / 10, p[1] / 10])));
    const points = all.flatMap((s) => s.points ?? []).filter((p) => near([p.p[0] / 10, p.p[1] / 10]) && /^(traffic_signals|stop|give_way|crossing)$/.test(p.type));
    const { lines, rest } = stopLines(roads, points.filter((p) => p.type !== 'crossing'));
    for (const l of lines) this.controls.push({ x: l.x + Math.sin(l.psi) * l.off, y: l.y - Math.cos(l.psi) * l.off, type: l.type, id: `${l.type}${l.x.toFixed(1)},${l.y.toFixed(1)},${l.psi.toFixed(1)}`, psi: l.psi, group: l.group, wide: l.wide });
    for (const p of [...rest, ...points.filter((p) => p.type === 'crossing')]) {
      const q: V = [p.p[0] / 10, p.p[1] / 10];
      this.controls.push({ x: q[0], y: q[1], type: p.type, id: p.type + q.join(), psi: this.heading(d, q, p.dir) });
    }
  }

  /** Sentido al que afecta una señal (etiqueta OSM forward/backward); null = ambos. */
  private heading(d: CityDrive, q: V, dir?: string): number | null {
    if (dir !== 'forward' && dir !== 'backward') return null;
    const n = d.nearest(q[0], q[1]);
    return n ? n.psi + (dir === 'backward' ? Math.PI : 0) : null;
  }

  /** Cede en un cruce: glorieta, señal o rango de vía; a igualdad, al que viene por la derecha. */
  private mustYield(a: Agent): boolean {
    const node = a.e.b, left = a.e.len - a.s;
    if (left > 12 || left < 4 || (this.next.get(node.join())?.length ?? 0) < 3) return false;
    const rank = (x: Agent): number => x.e.rank - (this.controls.some((k) => (k.type === 'give_way' || k.type === 'stop') && Math.hypot(k.x - x.x, k.y - x.y) < 15) ? 10 : 0);
    const mine = rank(a);
    return this.agents.some((o) => {
      if (o === a || Math.hypot(o.x - node[0], o.y - node[1]) > 16 || Math.cos(o.psi - a.psi) > 0.7) return false;
      const right = (o.x - a.x) * Math.sin(a.psi) - (o.y - a.y) * Math.cos(a.psi) > 0;
      return o.v > 0.5 && (rank(o) > mine || (rank(o) === mine && right));
    });
  }

  private place(a: Agent, dt = 1): void {
    const f = a.s / a.e.len;
    const side = a.e.oneway ? (a.lane - (a.e.lanes - 1) / 2) * a.e.laneW : a.e.laneW * (a.lane + 0.5); // lane 0 = interior
    a.psi += wrap(a.e.psi - a.psi) * Math.min(1, dt * 5);
    const tx = a.e.a[0] + (a.e.b[0] - a.e.a[0]) * f + Math.sin(a.e.psi) * side;
    const ty = a.e.a[1] + (a.e.b[1] - a.e.a[1]) * f - Math.cos(a.e.psi) * side;
    const k = Math.min(1, dt * 8); // suaviza giros y cambios de carril
    a.x += (tx - a.x) * k;
    a.y += (ty - a.y) * k;
  }

  /** Decide la ruta con antelación (60 m) para poder señalizar el giro. */
  private plan(a: Agent): void {
    let len = a.route.reduce((t, e) => t + e.len, 0), last = a.route.at(-1) ?? a.e;
    while (len < 60) {
      const out = this.next.get(last.b.join()) ?? [], forward = out.filter((n) => Math.cos(n.psi - last.psi) > -0.8);
      const all = forward.length ? forward : out; // fondo de saco: dar la vuelta
      const n = all[Math.floor(this.random() * all.length)];
      if (!n) break;
      a.route.push(n); len += n.len; last = n;
    }
    a.turn = 0;
    let prev = a.e, dist = a.e.len - a.s;
    for (const n of a.route) {
      if (dist > 35) break;
      const d = wrap(n.psi - prev.psi);
      if ((this.next.get(prev.b.join())?.length ?? 0) >= 3 && Math.abs(d) > 0.6) { a.turn = Math.sign(d); break; }
      dist += n.len; prev = n;
    }
  }

  private fault(cat: Category, text: string, d: CityDrive): void {
    if (this.t < (this.cooldown.get(text) ?? 0)) return;
    this.cooldown.set(text, this.t + 10);
    const c = d.car.chassis;
    this.faults.push({ t: this.t, x: c.x, y: c.y, kmh: Math.abs(c.u) * 3.6, cat, text });
  }

  update(d: CityDrive, dt: number, hits: number): void {
    const c = d.car.chassis;
    this.t += dt;
    if (!this.center || Math.hypot(c.x - this.center[0], c.y - this.center[1]) > 100) this.rebuild(d, c.x, c.y);
    this.peds = this.controls.filter((k) => k.type === 'crossing' && Math.hypot(k.x - c.x, k.y - c.y) < 100).slice(0, Math.min(20, this.maxPedestrians)).flatMap((k): Ped[] => {
      const phase = (this.t + Math.abs(k.x * 7 + k.y * 13)) % 40; // espera 12 s, cruza 8 s
      const road = phase < 8 || phase >= 28 ? d.nearest(k.x, k.y) : null;
      if (!road) return [];
      const lit = this.controls.find((s) => s.type === 'traffic_signals' && Math.hypot(s.x - k.x, s.y - k.y) < 15 && Math.abs(Math.cos((s.psi ?? road.psi) - road.psi)) > 0.7);
      const walking = phase < 8 && !(lit && signalState(this.t, lit.group === undefined ? road.psi : lit.group * Math.PI / 2) !== 'red');
      const off = walking ? -5 + phase * 1.25 : -5;
      return [{ id: k.id, x: k.x - Math.sin(road.psi) * off, y: k.y + Math.cos(road.psi) * off, psi: road.psi + Math.PI / 2, walking, waiting: !walking }];
    });

    // peatones por las aceras
    const walkerLimit = Math.min(80, Math.max(0, this.maxPedestrians - this.peds.length));
    this.walkers = this.walkers.filter((w) => Math.hypot(w.x - c.x, w.y - c.y) < 150).slice(0, walkerLimit);
    const quiet = this.edges.filter((e) => e.rank <= 4 && Math.hypot(e.a[0] - c.x, e.a[1] - c.y) < 120);
    if (this.walkers.length < walkerLimit && quiet.length) {
      const e = quiet[Math.floor(this.random() * quiet.length)]!, side = e.half + 1;
      this.walkers.push({ e, s: 0, id: this.uid++, v: 1 + this.random() * 0.6, x: e.a[0] + Math.sin(e.psi) * side, y: e.a[1] - Math.cos(e.psi) * side, psi: e.psi });
    }
    for (const w of this.walkers) {
      w.s += w.v * dt;
      if (w.s > w.e.len) {
        const n = (this.next.get(w.e.b.join()) ?? []).filter((n) => Math.cos(n.psi - w.e.psi) > -0.8);
        if (n.length) w.e = n[Math.floor(this.random() * n.length)]!;
        w.s = 0;
      }
      const f = Math.min(1, w.s / w.e.len), side = w.e.half + 1;
      const dx = w.e.a[0] + (w.e.b[0] - w.e.a[0]) * f + Math.sin(w.e.psi) * side - w.x;
      const dy = w.e.a[1] + (w.e.b[1] - w.e.a[1]) * f - Math.cos(w.e.psi) * side - w.y;
      const dist = Math.hypot(dx, dy), move = Math.min(dist, w.v * 1.5 * dt);
      if (dist > 0.05) { w.x += (dx / dist) * move; w.y += (dy / dist) * move; w.psi += wrap(Math.atan2(dy, dx) - w.psi) * Math.min(1, dt * 5); }
      this.peds.push({ id: 'w' + w.id, x: w.x, y: w.y, psi: w.psi, walking: true, waiting: false });
    }

    this.agents = this.agents.filter((a) => Math.hypot(a.x - c.x, a.y - c.y) < 350);
    for (let i = 0; i < 20 && this.agents.length < this.maxAgents && this.edges.length; i++) {
      const e = this.edges[Math.floor(this.random() * this.edges.length)]!;
      const a: Agent = { e, s: 0, v: 0, x: e.a[0], y: e.a[1], psi: 0, wait: 0, passed: '', lane: Math.floor(this.random() * e.lanes), id: this.uid++, route: [], turn: 0, brake: false };
      a.psi = e.psi;
      this.place(a);
      const far = Math.hypot(a.x - c.x, a.y - c.y), behind = (a.x - c.x) * Math.cos(c.psi) + (a.y - c.y) * Math.sin(c.psi) < 0;
      if ((far > 150 || (far > 60 && behind)) && this.agents.every((o) => Math.hypot(a.x - o.x, a.y - o.y) > 12)) this.agents.push(a);
    }

    const player = { x: c.x, y: c.y, v: c.u };
    for (const a of this.agents) {
      let gap = Infinity, lead = 0;
      const see = (p: { x: number; y: number }, v: number, length: number): void => {
        const [ahead, lat] = rel(a, p);
        if (ahead > 0 && ahead < 50 && lat < 1.8 && ahead - length < gap) { gap = ahead - length; lead = v; }
      };
      for (const o of this.agents) if (o !== a) see(o, o.v, 4.2);
      see(player, player.v, 4.2);
      for (const p of this.peds) if (!p.waiting) see(p, 0, 3);
      this.plan(a);
      for (const k of this.controls) {
        const [ahead, lat] = rel(a, k);
        if (ahead <= 0 || ahead > 40 || lat > (k.wide ?? 6) / 2 + 1 || a.passed === k.id || (k.psi !== null && Math.cos(k.psi - a.psi) < 0)) continue;
        if (k.type === 'traffic_signals' && signalState(this.t, k.group === undefined ? a.psi : k.group * Math.PI / 2) !== 'green' && ahead > a.v * 1.2) see(k, 0, 2);
        if (k.type === 'stop') {
          see(k, 0, 1);
          if (a.v < 0.2 && ahead < 5 && (a.wait += dt) > 2) { a.passed = k.id; a.wait = 0; }
        }
      }
      if (this.mustYield(a) && a.wait < 6) { a.wait += dt; const stopAt = a.e.len - a.s - 4; if (stopAt < gap) { gap = stopAt; lead = 0; } }
      const v0 = (a.turn ? Math.min(a.e.v0, 6) : a.e.v0) * IDM.speedFactor;
      const acc = gap === Infinity ? idmFree(IDM, a.v, v0) : idmAccel(IDM, a.v, v0, gap, lead);
      a.brake = acc < -0.5 || a.v < 0.3;
      a.v = Math.max(0, a.v + acc * dt);
      a.s += a.v * dt;
      if (a.s > a.e.len) {
        const n = a.route.shift();
        if (n) {
          const turn = Math.sin(n.psi - a.e.psi);
          a.lane = turn > 0.5 ? 0 : turn < -0.5 ? n.lanes - 1 : Math.min(a.lane, n.lanes - 1);
          a.s -= a.e.len; a.e = n; a.wait = 0;
        } else {
          // Fondo de saco o extremo de una vía sin salida legal: se detiene en el extremo,
          // en vez de desaparecer (y reaparecer más tarde en otro punto).
          a.s = a.e.len;
          a.v = 0;
          a.brake = true;
          a.wait = 0;
        }
      }
      this.place(a, dt);
    }
    this.agents = this.agents.filter((a) => Number.isFinite(a.x));
    for (let i = 0; i < 80; i++) {
      const a = this.agents[i];
      d.car.world?.setVehicleBox(1 + i, a?.x ?? 1e9, a?.y ?? 1e9, 2.1, 0.9, a?.psi ?? 0, a ? Math.cos(a.psi) * a.v : 0, a ? Math.sin(a.psi) * a.v : 0);
    }
    for (let i = 0; i < 100; i++) d.car.world?.setCircle(100 + i, this.peds[i]?.x ?? 1e9, this.peds[i]?.y ?? 1e9, 0.35);
    this.judge(d, hits);
  }

  private judge(d: CityDrive, hits: number): void {
    const c = d.car.chassis, speed = Math.abs(c.u);
    if (hits) this.fault('E', 'Colisión', d);
    if (!d.car.engine.state.running && !this.stalled) this.fault('L', 'Calado del motor', d);
    this.stalled = !d.car.engine.state.running;
    for (const k of this.controls) {
      const [centre, lat] = rel(c, k), ahead = centre - 1.85, before = this.prev.get(k.id);
      this.prev.set(k.id, ahead);
      if (lat > (k.wide ?? 6) / 2 + 1 || ahead > 10 || ahead < -5) { this.slow.delete(k.id); continue; }
      if (ahead > 0) this.slow.set(k.id, Math.min(this.slow.get(k.id) ?? Infinity, speed));
      if (k.psi !== null && Math.cos(k.psi - c.psi) < 0) continue;
      if (before === undefined || before <= 0 || ahead > 0 || c.u <= 0) continue;
      if (k.type === 'traffic_signals' && signalState(this.t, k.group === undefined ? c.psi : k.group * Math.PI / 2) === 'red') this.fault('E', 'Rebasar un semáforo en rojo', d);
      if (k.type === 'stop' && (this.slow.get(k.id) ?? Infinity) > 0.3) this.fault('E', 'No detenerse en STOP', d);
      if (k.type === 'crossing' && this.peds.some((p) => !p.waiting && Math.hypot(p.x - k.x, p.y - k.y) < 5)) this.fault('E', 'No respetar la prioridad del peatón', d);
      if (k.type === 'give_way' && this.agents.some((a) => a.v > 1 && Math.hypot(a.x - k.x, a.y - k.y) < 12)) this.fault('E', 'No ceder el paso', d);
    }
    const n = d.nearest(c.x, c.y);
    if (!n || speed < 1) return;
    const limit = speedLimit(n.road).kmh;
    if (limit && speed * 3.6 > limit + 5) this.fault('D', 'Exceso de velocidad', d);
    if (n.dist > 7) this.fault('D', 'Salida de la calzada', d);
    const cos = Math.cos(c.psi - n.psi);
    if (c.u > 0 && ((n.road.oneway === 'yes' && cos < -0.5) || (n.road.oneway === '-1' && cos > 0.5))) this.fault('E', 'Circular en sentido contrario', d);
  }

  report(): string {
    const last = this.faults.slice(-4).map((f) => `${f.cat} · ${f.text}`);
    const total = (['E', 'D', 'L'] as const).map((k) => `${k}:${this.faults.filter((f) => f.cat === k).length}`).join(' ');
    return [this.exam ? `EXAMEN (formativo) ${passed(this.faults) ? 'APTO' : 'NO APTO'} · ${total}` : 'Práctica libre · F2 examen', ...last].join('\n');
  }
}
