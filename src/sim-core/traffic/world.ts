import type { RoadNetwork } from '../road/network.ts';
import type { Pedestrian } from '../road/rules-types.ts';
import type { SignalSystem } from '../road/signal.ts';
import { PerformanceGovernor } from './governor.ts';
import type { GovernorConfig } from './governor.ts';
import { PedestrianSystem } from './pedestrians.ts';
import type { PedestrianConfig } from './pedestrians.ts';
import { TrafficSystem } from './traffic.ts';
import type { TrafficConfig } from './traffic.ts';

/** Reloj de coste inyectable (por defecto `performance.now`); las pruebas del gobernador usan uno falso para ser deterministas. */
export type CostClock = () => number;

export interface WorldConfig {
  readonly traffic: Partial<TrafficConfig>;
  readonly pedestrians: Partial<PedestrianConfig>;
  readonly governor: Partial<GovernorConfig>;
  /** Frecuencias de simulación (Hz): el tráfico a 20 Hz y los peatones a 10 Hz (`PERFORMANCE.md`). */
  readonly trafficHz: number;
  readonly pedestrianHz: number;
  /** Si false, no hay gobernador (el objetivo no se reduce nunca). */
  readonly governed: boolean;
  /** Instante inicial del reloj del mundo (s): permite alinear los semáforos con el reloj de otra sesión (el laboratorio). */
  readonly startTime: number;
}

export const AGENT_STRIDE = 8;
export const PED_STRIDE = 6;

/**
 * Mundo con vida propia: tráfico autónomo + peatones + semáforos (que son función pura del tiempo), con pasos fijos independientes del
 * renderizado y el gobernador de rendimiento. No depende de React ni del renderizado: expone las poses en `Float32Array` planos (SoA por
 * estructura de pasos fijos) para el host y la visualización.
 */
export class TrafficWorld {
  readonly net: RoadNetwork;
  readonly signals: SignalSystem;
  readonly traffic: TrafficSystem;
  readonly pedestrians: PedestrianSystem;
  readonly governor: PerformanceGovernor;
  readonly cfg: WorldConfig;

  private readonly baseTraffic: number;
  private readonly basePeds: number;
  private readonly baseMobil: boolean;
  private readonly baseLodNear: number;
  private readonly now: CostClock;
  private t = 0;
  private accTraffic = 0;
  private accPed = 0;

  constructor(net: RoadNetwork, signals: SignalSystem, cfg: Partial<WorldConfig> = {}, now?: CostClock) {
    this.net = net;
    this.signals = signals;
    this.cfg = { traffic: {}, pedestrians: {}, governor: {}, trafficHz: 20, pedestrianHz: 10, governed: true, startTime: 0, ...cfg };
    this.t = this.cfg.startTime;
    this.traffic = new TrafficSystem(net, signals, this.cfg.traffic);
    this.pedestrians = new PedestrianSystem(net, signals, this.cfg.pedestrians);
    this.traffic.setPedestrianProbe(this.pedestrians);
    this.pedestrians.setThreatSource(this.traffic);
    this.governor = new PerformanceGovernor(this.cfg.governor);
    this.baseTraffic = this.traffic.targetAgents;
    this.basePeds = this.pedestrians.targetPedestrians;
    this.baseMobil = this.traffic.cfg.mobil;
    this.baseLodNear = this.traffic.cfg.lodNearM;
    const g = globalThis as { performance?: { now(): number } };
    this.now = now ?? (() => (g.performance !== undefined ? g.performance.now() : Date.now()));
  }

  get time(): number {
    return this.t;
  }

  /** Arranque en caliente: reparte los agentes y peatones objetivo. */
  populate(): { vehicles: number; pedestrians: number } {
    return { vehicles: this.traffic.populate(this.baseTraffic), pedestrians: this.pedestrians.populate(this.basePeds) };
  }

  setFocus(f: { x: number; y: number } | null): void {
    this.traffic.setFocus(f);
    this.pedestrians.setFocus(f);
  }

  /** Vehículos que no gestiona el mundo (el jugador): la IA los respeta. */
  setExternal(list: ReadonlyArray<{ x: number; y: number; psi: number; speed: number; length?: number }>): void {
    this.traffic.setExternal(list);
  }

  /** Avanza `dt` s de tiempo de simulación con pasos fijos (tráfico y peatones a su frecuencia). */
  step(dt: number): void {
    const t0 = this.now();
    this.accTraffic += dt;
    this.accPed += dt;
    const dtT = 1 / this.cfg.trafficHz;
    const dtP = 1 / this.cfg.pedestrianHz;
    let steps = 0;
    while (this.accPed >= dtP - 1e-9) {
      this.accPed -= dtP;
      this.pedestrians.step(dtP, this.t);
      steps++;
    }
    while (this.accTraffic >= dtT - 1e-9) {
      this.accTraffic -= dtT;
      this.t += dtT;
      this.traffic.step(dtT, this.t);
      steps++;
    }
    if (steps > 0 && this.cfg.governed && this.governor.record(this.now() - t0)) this.applyLevel();
  }

  /** Aplica el nivel de degradación vigente a los objetivos y al nivel de detalle. */
  applyLevel(): void {
    const lv = this.governor.current;
    this.traffic.setTarget(Math.round(this.baseTraffic * lv.traffic));
    this.pedestrians.setTarget(Math.round(this.basePeds * lv.pedestrians));
    this.traffic.cfg = { ...this.traffic.cfg, mobil: this.baseMobil && lv.mobil, lodNearM: Math.min(this.baseLodNear, lv.lodNearM) };
  }

  /** Peatones para el motor de reglas del jugador (en cuyo `RuleEngine` se registran con `setPedestrians`). */
  pedestriansForEngine(): Pedestrian[] {
    return this.pedestrians.forEngine();
  }

  /** Escribe los vehículos en `out` (stride `AGENT_STRIDE`: id, x, y, psi, v, longitud, intermitente 0/1/2, frenando 0/1). Devuelve cuántos. */
  writeAgents(out: Float32Array): number {
    const n = Math.min(this.traffic.agents.length, Math.floor(out.length / AGENT_STRIDE));
    for (let i = 0; i < n; i++) {
      const a = this.traffic.agents[i]!;
      const o = i * AGENT_STRIDE;
      out[o] = a.id;
      out[o + 1] = a.x;
      out[o + 2] = a.y;
      out[o + 3] = a.psi;
      out[o + 4] = a.v;
      out[o + 5] = a.length;
      out[o + 6] = a.indicator === 'left' ? 1 : a.indicator === 'right' ? 2 : 0;
      out[o + 7] = a.a < -1 ? 1 : 0;
    }
    return n;
  }

  /** Escribe los peatones en `out` (stride `PED_STRIDE`: id, x, y, psi, estado 0 camina/1 espera/2 cruza, velocidad). */
  writePedestrians(out: Float32Array): number {
    const n = Math.min(this.pedestrians.peds.length, Math.floor(out.length / PED_STRIDE));
    for (let i = 0; i < n; i++) {
      const p = this.pedestrians.peds[i]!;
      const o = i * PED_STRIDE;
      out[o] = p.id;
      out[o + 1] = p.x;
      out[o + 2] = p.y;
      out[o + 3] = p.psi;
      out[o + 4] = p.state === 'crossing' ? 2 : p.state === 'waiting' ? 1 : 0;
      out[o + 5] = p.state === 'waiting' ? 0 : p.speed;
    }
    return n;
  }
}
