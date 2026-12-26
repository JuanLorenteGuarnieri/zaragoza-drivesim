import { RoadNetwork } from '../road/network.ts';
import { RuleEngine } from '../road/rules.ts';
import type { RuleEvent } from '../road/rules-types.ts';
import { SignalSystem } from '../road/signal.ts';
import { buildTestGrid } from '../road/synthetic-grid.ts';
import type { GridOptions } from '../road/synthetic-grid.ts';
import type { RoadData } from '../road/types.ts';
import type { Agent, TrafficSystem } from './traffic.ts';

declare const performance: { now(): number };

/** Utilidades de prueba de la Fase 4 (no forman parte del producto). */
export function gridWorld(o: GridOptions = {}, data?: RoadData) {
  const d = data ?? buildTestGrid(o);
  const net = new RoadNetwork(d);
  const sig = new SignalSystem(d.signalPlans);
  return { data: d, net, sig };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  readonly hl: number;
  readonly hw: number;
}

const corners = (b: Box): Array<[number, number]> => {
  const c = Math.cos(b.psi);
  const s = Math.sin(b.psi);
  return [[b.hl, b.hw], [b.hl, -b.hw], [-b.hl, -b.hw], [-b.hl, b.hw]].map(([u, v]) => [b.x + u! * c - v! * s, b.y + u! * s + v! * c] as [number, number]);
};

/** ¿Se solapan dos rectángulos orientados? (teorema del eje separador). `shrink` reduce cada rectángulo para ignorar contactos rasantes. */
export function boxesOverlap(a: Box, b: Box, shrink = 0): boolean {
  const A = { ...a, hl: a.hl - shrink, hw: a.hw - shrink };
  const B = { ...b, hl: b.hl - shrink, hw: b.hw - shrink };
  for (const base of [A, B]) {
    for (const ang of [base.psi, base.psi + Math.PI / 2]) {
      const ax = Math.cos(ang);
      const ay = Math.sin(ang);
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const [x, y] of corners(A)) {
        const p = x * ax + y * ay;
        minA = Math.min(minA, p);
        maxA = Math.max(maxA, p);
      }
      for (const [x, y] of corners(B)) {
        const p = x * ax + y * ay;
        minB = Math.min(minB, p);
        maxB = Math.max(maxB, p);
      }
      if (maxA < minB || maxB < minA) return false;
    }
  }
  return true;
}

/** Pares de agentes cuyos cuerpos se solapan (rejilla de 12 m para no comparar todos con todos). */
export function collisions(agents: readonly Agent[]): Array<[Agent, Agent]> {
  const cell = 12;
  const grid = new Map<string, Agent[]>();
  for (const a of agents) {
    const k = `${Math.floor(a.x / cell)},${Math.floor(a.y / cell)}`;
    const l = grid.get(k);
    if (l === undefined) grid.set(k, [a]);
    else l.push(a);
  }
  const out: Array<[Agent, Agent]> = [];
  for (const a of agents) {
    const cx = Math.floor(a.x / cell);
    const cy = Math.floor(a.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const b of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (b.id <= a.id) continue;
          if (boxesOverlap({ x: a.x, y: a.y, psi: a.psi, hl: a.length / 2, hw: a.width / 2 }, { x: b.x, y: b.y, psi: b.psi, hl: b.length / 2, hw: b.width / 2 })) out.push([a, b]);
        }
      }
    }
  }
  return out;
}

export interface RunReport {
  readonly seconds: number;
  readonly collisions: number;
  readonly collisionSamples: string[];
  readonly events: RuleEvent[];
  readonly maxAgents: number;
  readonly minAgents: number;
  readonly tickMs: { mean: number; p95: number; max: number };
}

/**
 * Ejecuta el tráfico `seconds` s a `hz` Hz. Con `oracle`, un `RuleEngine` juzga a CADA agente a `oracleHz` (el mismo evaluador que juzgará al jugador).
 * `onTick` permite inyectar peatones, etc.
 */
export function runTraffic(traffic: TrafficSystem, seconds: number, opts: { hz?: number; oracle?: RuleEngine | null; oracleEvery?: number; onTick?: (t: number) => void; t0?: number } = {}): RunReport {
  const hz = opts.hz ?? 20;
  const dt = 1 / hz;
  const steps = Math.round(seconds * hz);
  const events: RuleEvent[] = [];
  const samples: string[] = [];
  let coll = 0;
  let maxA = 0;
  let minA = Infinity;
  const ms: number[] = [];
  const known = new Set<number>();
  for (let k = 0; k < steps; k++) {
    const t = (opts.t0 ?? 0) + k * dt;
    opts.onTick?.(t);
    const t0 = performance.now();
    traffic.step(dt, t);
    ms.push(performance.now() - t0);
    maxA = Math.max(maxA, traffic.count);
    minA = Math.min(minA, traffic.count);
    const pairs = collisions(traffic.agents);
    if (pairs.length > 0) {
      coll += pairs.length;
      if (samples.length < 5) samples.push(`t=${t.toFixed(1)} ${pairs[0]![0].id}/${pairs[0]![1].id} en ${pairs[0]![0].seg.id}/${pairs[0]![1].seg.id}`);
    }
    if (opts.oracle != null && k % (opts.oracleEvery ?? 2) === 0) {
      const alive = new Set<number>();
      for (const a of traffic.agents) {
        alive.add(a.id);
        known.add(a.id);
        events.push(...opts.oracle.update(`ai${a.id}`, t, traffic.engineState(a)).events);
      }
      for (const id of known) if (!alive.has(id)) {
        opts.oracle.forget(`ai${id}`);
        known.delete(id);
      }
    }
  }
  ms.sort((a, b) => a - b);
  return { seconds, collisions: coll, collisionSamples: samples, events, maxAgents: maxA, minAgents: minA === Infinity ? 0 : minA, tickMs: { mean: ms.reduce((s, x) => s + x, 0) / Math.max(ms.length, 1), p95: ms[Math.floor(ms.length * 0.95)] ?? 0, max: ms[ms.length - 1] ?? 0 } };
}

export const summarize = (events: readonly RuleEvent[]): Record<string, number> => events.reduce<Record<string, number>>((a, e) => ((a[e.type] = (a[e.type] ?? 0) + 1), a), {});

export function newOracle(net: RoadNetwork, sig: SignalSystem): RuleEngine {
  return new RuleEngine(net, sig);
}

import type { TrafficWorld } from './world.ts';

export interface WorldReport extends RunReport {
  /** Peatones cuyo punto cae dentro del cuerpo de un vehículo (atropello). */
  readonly pedestrianHits: number;
  readonly pedestrianHitSamples: string[];
  readonly crossings: number;
  readonly maxPedWait: number;
  readonly pedMax: number;
}

/** Como `runTraffic`, pero con el mundo completo (tráfico + peatones + gobernador) y el evaluador viendo a los peatones. */
export function runWorld(world: TrafficWorld, seconds: number, opts: { hz?: number; oracle?: RuleEngine | null; oracleEvery?: number; onTick?: (t: number) => void } = {}): WorldReport {
  const hz = opts.hz ?? 20;
  const dt = 1 / hz;
  const steps = Math.round(seconds * hz);
  const events: RuleEvent[] = [];
  const samples: string[] = [];
  const hitSamples: string[] = [];
  let coll = 0;
  let hits = 0;
  let maxA = 0;
  let minA = Infinity;
  let pedMax = 0;
  const ms: number[] = [];
  const known = new Set<number>();
  for (let k = 0; k < steps; k++) {
    const t = k * dt;
    opts.onTick?.(t);
    const t0 = performance.now();
    world.step(dt);
    ms.push(performance.now() - t0);
    const tr = world.traffic;
    maxA = Math.max(maxA, tr.count);
    minA = Math.min(minA, tr.count);
    pedMax = Math.max(pedMax, world.pedestrians.count);
    const pairs = collisions(tr.agents);
    if (pairs.length > 0) {
      coll += pairs.length;
      if (samples.length < 5) samples.push(`t=${t.toFixed(1)} ${pairs[0]![0].id}/${pairs[0]![1].id} en ${pairs[0]![0].seg.id}/${pairs[0]![1].seg.id}`);
    }
    for (const p of world.pedestrians.peds) {
      for (const a of tr.agents) {
        if (Math.abs(a.x - p.x) > 6 || Math.abs(a.y - p.y) > 6) continue;
        if (boxesOverlap({ x: a.x, y: a.y, psi: a.psi, hl: a.length / 2, hw: a.width / 2 }, { x: p.x, y: p.y, psi: 0, hl: 0.2, hw: 0.2 })) {
          hits++;
          if (hitSamples.length < 5) hitSamples.push(`t=${t.toFixed(1)} ped${p.id}(${p.state}) vs ag${a.id} v=${a.v.toFixed(1)} en ${a.seg.id}`);
        }
      }
    }
    if (opts.oracle != null && k % (opts.oracleEvery ?? 2) === 0) {
      opts.oracle.setPedestrians(world.pedestriansForEngine());
      const alive = new Set<number>();
      for (const a of tr.agents) {
        alive.add(a.id);
        known.add(a.id);
        events.push(...opts.oracle.update(`ai${a.id}`, t, tr.engineState(a)).events);
      }
      for (const id of known) if (!alive.has(id)) {
        opts.oracle.forget(`ai${id}`);
        known.delete(id);
      }
    }
  }
  ms.sort((a, b) => a - b);
  return {
    seconds, collisions: coll, collisionSamples: samples, events, maxAgents: maxA, minAgents: minA === Infinity ? 0 : minA,
    tickMs: { mean: ms.reduce((s, x) => s + x, 0) / Math.max(ms.length, 1), p95: ms[Math.floor(ms.length * 0.95)] ?? 0, max: ms[ms.length - 1] ?? 0 },
    pedestrianHits: hits, pedestrianHitSamples: hitSamples, crossings: world.pedestrians.stats.crossings, maxPedWait: world.pedestrians.stats.maxWaitSeconds, pedMax,
  };
}
