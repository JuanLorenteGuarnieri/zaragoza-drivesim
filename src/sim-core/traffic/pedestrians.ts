import type { RoadNetwork } from '../road/network.ts';
import type { Pedestrian } from '../road/rules-types.ts';
import type { SignalSystem } from '../road/signal.ts';
import { stoppingDistance } from './idm.ts';
import { Rng } from './rng.ts';
import type { CrossingThreat, PedestrianProbe } from './traffic.ts';

/**
 * Peatones (Fase 4, ADR-0014): caminan por el grafo peatonal (aceras, esquinas, pasos), esperan en el borde, cruzan por los pasos respetando el
 * semáforo peatonal y el tráfico, y reaccionan a los vehículos. 🟡 Parámetros de partida de `docs/modules/traffic-pedestrians.md` §3.
 *
 * Semántica de «derecho a cruzar» (la que ve el tráfico y el evaluador): un peatón que espera **reclama** el paso (`entitled`) solo cuando puede
 * cruzar de verdad — su fase está en verde (si hay semáforo) y ningún vehículo está ya comprometido a pasar —. Mientras no, se queda atrás y no
 * obliga a nadie a detenerse: así un vehículo que ya no puede frenar nunca comete una infracción por un peatón que «de repente» reclama el paso.
 */
export interface PedestrianConfig {
  readonly seed: number;
  readonly targetPedestrians: number;
  /** Radios (m) al foco: más cerca, simulación completa a 10 Hz; entre ambos, a 2,5 Hz; más allá del lejano se elimina y no se genera. */
  readonly lodNearM: number;
  readonly lodFarM: number;
  /** Fracción de peatones que, al llegar a una esquina con paso, eligen cruzar. */
  readonly crossProbability: number;
}

export const DEFAULT_PEDESTRIANS: PedestrianConfig = { seed: 1, targetPedestrians: 100, lodNearM: 200, lodFarM: 450, crossProbability: 0.45 };

interface GNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly links: GLink[];
}

interface GLink {
  readonly from: GNode;
  readonly to: GNode;
  readonly len: number;
  readonly kind: 'sidewalk' | 'crossing';
  readonly crossingId: string | undefined;
  /** Grupo semafórico peatonal del paso, si lo tiene. */
  readonly group: string | undefined;
  reverse: GLink | null;
}

type PState = 'walking' | 'waiting' | 'crossing';

export class PedestrianAgent {
  readonly id: number;
  link: GLink;
  s = 0;
  speed: number;
  state: PState = 'walking';
  x = 0;
  y = 0;
  psi = 0;
  /** Enlace que tomará al llegar al final del actual (cuando es un paso, espera antes de entrar). */
  next: GLink | null = null;
  waitSince = 0;
  reaction = 1;
  /** Reclama el paso (los vehículos que pueden detenerse lo harán). */
  entitled = false;
  /** Peatón de escenario: cruza en `triggerAt` pase lo que pase (examen / pruebas). */
  scenario: { triggerAt: number } | null = null;
  acc = 0;
  alive = true;

  constructor(id: number, link: GLink, speed: number) {
    this.id = id;
    this.link = link;
    this.speed = speed;
  }
}

export interface PedestrianStats {
  spawned: number;
  culled: number;
  crossings: number;
  maxWaitSeconds: number;
}

/** Fuente de las amenazas del tráfico para cada paso (la implementa `TrafficSystem`). */
export interface ThreatSource {
  threatsAt(crossingId: string): readonly CrossingThreat[];
}

export class PedestrianSystem implements PedestrianProbe {
  readonly net: RoadNetwork;
  readonly signals: SignalSystem;
  cfg: PedestrianConfig;
  readonly peds: PedestrianAgent[] = [];
  readonly stats: PedestrianStats = { spawned: 0, culled: 0, crossings: 0, maxWaitSeconds: 0 };

  private readonly rng: Rng;
  private readonly nodes: GNode[] = [];
  private readonly nodeById = new Map<string, GNode>();
  private readonly crossingLinks: GLink[] = [];
  private readonly crossingGroup = new Map<string, string | undefined>();
  private threats: ThreatSource | null = null;
  private focus: { x: number; y: number } | null = null;
  private occupied = new Map<string, number>();
  private nextId = 1;
  private tick = 0;
  private target: number;
  private t = 0;

  constructor(net: RoadNetwork, signals: SignalSystem, cfg: Partial<PedestrianConfig> = {}) {
    this.net = net;
    this.signals = signals;
    this.cfg = { ...DEFAULT_PEDESTRIANS, ...cfg };
    this.rng = new Rng(this.cfg.seed);
    this.target = this.cfg.targetPedestrians;
    for (const c of net.data.crossings) this.crossingGroup.set(c.id, c.group);
    const g = net.data.pedestrianGraph;
    if (g === undefined) return;
    for (const n of g.nodes) {
      const gn: GNode = { id: n.id, x: n.x, y: n.y, links: [] };
      this.nodes.push(gn);
      this.nodeById.set(n.id, gn);
    }
    for (const l of g.links) {
      const a = this.nodeById.get(l.from);
      const b = this.nodeById.get(l.to);
      if (a === undefined || b === undefined) continue;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const group = l.crossingId === undefined ? undefined : this.crossingGroup.get(l.crossingId);
      const ab: GLink = { from: a, to: b, len, kind: l.kind, crossingId: l.crossingId, group, reverse: null };
      const ba: GLink = { from: b, to: a, len, kind: l.kind, crossingId: l.crossingId, group, reverse: ab };
      ab.reverse = ba;
      a.links.push(ab);
      b.links.push(ba);
      if (l.kind === 'crossing') this.crossingLinks.push(ab);
    }
  }

  // ================================================================ API

  setThreatSource(t: ThreatSource | null): void {
    this.threats = t;
  }

  setFocus(f: { x: number; y: number } | null): void {
    this.focus = f;
  }

  setTarget(n: number): void {
    this.target = Math.max(0, Math.floor(n));
  }

  get targetPedestrians(): number {
    return this.target;
  }

  get count(): number {
    return this.peds.length;
  }

  /** ¿Hay peatones en el paso o con derecho a cruzarlo? (lo consulta el tráfico). */
  isOccupied(crossingId: string): boolean {
    return (this.occupied.get(crossingId) ?? 0) > 0;
  }

  /** Peatones en el formato del motor de reglas: solo los que están cruzando o reclaman el paso. */
  forEngine(): Pedestrian[] {
    const out: Pedestrian[] = [];
    for (const p of this.peds) {
      if (p.state === 'crossing') out.push({ id: `ped${p.id}`, x: p.x, y: p.y, kind: 'pedestrian', state: 'crossing', psi: p.psi, speed: p.speed });
      else if (p.state === 'waiting' && p.entitled) out.push({ id: `ped${p.id}`, x: p.x, y: p.y, kind: 'pedestrian', state: 'waiting', psi: p.psi, speed: 0 });
    }
    return out;
  }

  /** Crea un peatón de escenario que espera junto al paso `crossingId` (en su extremo `side`) y cruza en `triggerAt` s, ocurra lo que ocurra. */
  spawnScenario(crossingId: string, side: 'start' | 'end', triggerAt: number, speed = 1.3): PedestrianAgent | null {
    const link = this.crossingLinks.find((l) => l.crossingId === crossingId);
    if (link === undefined) return null;
    const use = side === 'start' ? link : (link.reverse as GLink);
    const p = new PedestrianAgent(this.nextId++, use, speed);
    p.state = 'waiting';
    p.next = use;
    p.waitSince = this.t;
    p.reaction = 0;
    p.scenario = { triggerAt };
    this.place(p);
    this.peds.push(p);
    this.stats.spawned++;
    return p;
  }

  /** Reparte `n` peatones por las aceras. */
  populate(n: number): number {
    let placed = 0;
    for (let i = 0; i < n * 3 && placed < n; i++) if (this.spawnRandom(false)) placed++;
    return placed;
  }

  // ================================================================ paso

  step(dt: number, t: number): void {
    this.t = t;
    this.tick++;
    if (this.nodes.length === 0) return;
    // generar / eliminar hasta el objetivo
    let tries = 0;
    while (this.peds.length < this.target && tries < 3) {
      tries++;
      this.spawnRandom(this.focus !== null);
    }
    for (const p of this.peds) {
      if (!p.alive) continue;
      // nivel de detalle: lejos del foco se actualiza a menor frecuencia
      let step = dt;
      if (this.focus !== null && p.scenario === null) {
        const d = Math.hypot(p.x - this.focus.x, p.y - this.focus.y);
        if (d > this.cfg.lodFarM * 1.15 || (this.peds.length > this.target && d > this.cfg.lodNearM)) {
          p.alive = false;
          this.stats.culled++;
          continue;
        }
        if (d > this.cfg.lodNearM) {
          p.acc += dt;
          if ((this.tick + p.id) % 4 !== 0) continue;
          step = p.acc;
          p.acc = 0;
        }
      }
      this.update(p, step, t);
    }
    if (this.peds.some((p) => !p.alive)) this.peds.splice(0, this.peds.length, ...this.peds.filter((p) => p.alive));
    // ocupación de los pasos
    this.occupied = new Map();
    for (const p of this.peds) {
      if (p.state === 'crossing' || (p.state === 'waiting' && p.entitled)) {
        const id = (p.state === 'crossing' ? p.link : (p.next as GLink)).crossingId;
        if (id !== undefined) this.occupied.set(id, (this.occupied.get(id) ?? 0) + 1);
      }
    }
  }

  // ================================================================ comportamiento

  private spawnRandom(nearRing: boolean): boolean {
    const node = this.nodes[this.rng.int(this.nodes.length)] as GNode;
    if (nearRing && this.focus !== null) {
      const d = Math.hypot(node.x - this.focus.x, node.y - this.focus.y);
      if (d < this.cfg.lodFarM * 0.6 || d > this.cfg.lodFarM) return false;
    }
    const outs = node.links.filter((l) => l.kind === 'sidewalk');
    const link = (outs.length > 0 ? outs : node.links)[this.rng.int(outs.length > 0 ? outs.length : node.links.length)];
    if (link === undefined) return false;
    const p = new PedestrianAgent(this.nextId++, link, this.rng.range(1.2, 1.5));
    p.s = this.rng.range(0, link.len);
    p.reaction = this.rng.range(0.5, 2);
    this.place(p);
    this.peds.push(p);
    this.stats.spawned++;
    return true;
  }

  private place(p: PedestrianAgent): void {
    const l = p.link;
    const u = l.len > 0 ? Math.min(Math.max(p.s / l.len, 0), 1) : 0;
    p.x = l.from.x + (l.to.x - l.from.x) * u;
    p.y = l.from.y + (l.to.y - l.from.y) * u;
    p.psi = Math.atan2(l.to.y - l.from.y, l.to.x - l.from.x);
  }

  private chooseNext(p: PedestrianAgent, from: GLink): GLink {
    const node = from.to;
    const options = node.links.filter((l) => l !== from.reverse);
    if (options.length === 0) return from.reverse as GLink;
    const crossings = options.filter((l) => l.kind === 'crossing');
    const walks = options.filter((l) => l.kind === 'sidewalk');
    if (crossings.length > 0 && (walks.length === 0 || this.rng.next() < this.cfg.crossProbability)) return crossings[this.rng.int(crossings.length)] as GLink;
    return (walks.length > 0 ? walks : options)[this.rng.int(walks.length > 0 ? walks.length : options.length)] as GLink;
  }

  private update(p: PedestrianAgent, dt: number, t: number): void {
    if (p.state === 'waiting') {
      this.updateWaiting(p, t);
      return;
    }
    p.s += p.speed * dt;
    if (p.state === 'crossing' && this.hazardAhead(p)) p.s -= p.speed * dt; // se detiene un instante si un vehículo se echa encima
    if (p.s >= p.link.len) {
      const arrived = p.link;
      if (arrived.kind === 'crossing') {
        this.stats.crossings++;
        p.state = 'walking';
        if (p.scenario !== null) {
          // el peatón de escenario existe solo para su cruce
          p.entitled = false;
          p.alive = false;
          return;
        }
      }
      const next = this.chooseNext(p, arrived);
      p.s = 0;
      p.link = next;
      p.entitled = false;
      if (next.kind === 'crossing' && p.scenario === null) {
        p.state = 'waiting';
        p.next = next;
        p.waitSince = t;
        p.reaction = this.rng.range(0.5, 2);
        p.link = next;
      } else if (next.kind === 'crossing') {
        p.state = 'waiting';
        p.next = next;
        p.waitSince = t;
      } else p.state = 'walking';
    }
    this.place(p);
  }

  /** ¿Un vehículo que no va a poder frenar se acerca al punto donde está el peatón en el paso? Se detiene un instante (≤ 1,2 s de TTC y a menos de 6 m). */
  private hazardAhead(p: PedestrianAgent): boolean {
    if (this.threats === null || p.link.crossingId === undefined) return false;
    for (const th of this.threats.threatsAt(p.link.crossingId)) if (th.v > 2 && th.dist < 6 && th.dist / th.v < 1.2) return true;
    return false;
  }

  private updateWaiting(p: PedestrianAgent, t: number): void {
    const link = p.next as GLink;
    const waited = t - p.waitSince;
    if (waited > this.stats.maxWaitSeconds) this.stats.maxWaitSeconds = waited;
    // escenario: cruza en el instante fijado
    if (p.scenario !== null) {
      p.entitled = t >= p.scenario.triggerAt - 1.5;
      if (t >= p.scenario.triggerAt) this.beginCrossing(p, link);
      return;
    }
    const safe = this.canCross(p, link, t);
    p.entitled = safe;
    if (safe && waited >= p.reaction) this.beginCrossing(p, link);
  }

  private beginCrossing(p: PedestrianAgent, link: GLink): void {
    p.state = 'crossing';
    p.link = link;
    p.s = 0;
    p.entitled = false;
  }

  /** ¿Puede cruzar ahora? Fase peatonal en verde con tiempo suficiente y ningún vehículo comprometido a pasar por el paso. */
  private canCross(p: PedestrianAgent, link: GLink, t: number): boolean {
    const cr = link.crossingId as string;
    if (link.group !== undefined) {
      if (this.signals.stateOf(link.group, t) !== 'green') return false;
      const crossTime = link.len / p.speed;
      // los vehículos con conflicto reciben el verde tras el ámbar y el todo-rojo (≈ 5 s): se puede empezar si se termina antes
      if (this.signals.timeToChange(link.group, t) + 4 < crossTime) return false;
    }
    if (this.threats !== null) {
      for (const th of this.threats.threatsAt(cr)) {
        if (th.committed && th.dist < 30) return false;
        // un vehículo que aún puede detenerse lo hará, pero no si viene tan rápido que apenas le da tiempo
        if (th.dist - 1.5 < stoppingDistance(th.v, 4.5, 0.3)) return false;
      }
    }
    return true;
  }
}
