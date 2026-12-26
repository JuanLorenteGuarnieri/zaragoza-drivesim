/** Conducción en la ciudad: física del coche + colisión con fachadas + lectura de la calle. Sin DOM ni three.js. */
import { FixedStepClock } from '../sim-core/clock.ts';
import { DEFAULT_HOST_CONFIG as CFG } from '../sim-core/host/protocol.ts';
import { DriverModel, type DriverControls, type DriverSettings } from '../sim-core/input/driver.ts';
import { IBIZA_CHASSIS } from '../sim-core/vehicle/chassis.ts';
import { IBIZA_1_0_MPI } from '../sim-core/vehicle/params.ts';
import { CoupledVehicle } from '../sim-core/vehicle/coupled.ts';
import { CollisionWorld } from '../sim-core/world/collision.ts';
import { footprints } from './footprints.ts';
import { speedLimit } from './limits.ts';
import { Traffic } from './traffic.ts';
import type { P } from './geo.ts';

export interface CityData {
  buildings: { id?: string | number; pts: P[]; h?: number; holes?: P[][] }[];
  areas?: { pts: P[]; kind: string; width?: number; surface?: string; name?: string; access?: string; closed?: boolean }[];
  points?: { p: P; type: string; dir?: string; sign?: string; signal?: string; crossing?: string; crossingSignals?: string; crossingMarkings?: string; tactilePaving?: string; species?: string; leafType?: string; height?: number; crownDiameter?: number; protected?: boolean; source?: string; sourceDataset?: string; sourceId?: string; updatedAt?: string; stopName?: string; stopCode?: string; direction?: string; municipalData?: { species?: string; height?: number; crownDiameter?: number; protected?: boolean; source?: string; sourceDataset?: string; sourceId?: string; updatedAt?: string } }[];
  roads: { pts: P[]; type: string; name?: string; ref?: string; oneway?: string; lanes?: number; lanesForward?: number; lanesBackward?: number; roundabout?: boolean; maxspeed?: string; width?: number; surface?: string; smoothness?: string; turnLanes?: string; turnLanesForward?: string; turnLanesBackward?: string; sidewalk?: string; cycleway?: string; busway?: string; parkingLaneLeft?: string; parkingLaneRight?: string; access?: string; tunnel?: string; bridge?: string; layer?: number }[];
}
type Road = CityData['roads'][number];
const NO_CARS = new Set(['footway', 'path', 'pedestrian', 'steps', 'cycleway', 'track', 'corridor', 'construction', 'proposed', 'platform', 'bridleway']);
const SETTINGS: DriverSettings = { clutchReleaseSeconds: 0.6, clutchBiteSeconds: 2, takeOffAssist: true, requireClutchToShift: true, antiStall: false };

export interface Seg { road: Road; ax: number; ay: number; dx: number; dy: number }
function grid(d: CityData): Map<string, Seg[]> {
  const cells = new Map<string, Seg[]>();
  for (const road of d.roads) {
    if (NO_CARS.has(road.type) || (road.tunnel && road.tunnel !== 'no')) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const ax = road.pts[i - 1]![0] / 10, ay = road.pts[i - 1]![1] / 10, bx = road.pts[i]![0] / 10, by = road.pts[i]![1] / 10;
      const seg = { road, ax, ay, dx: bx - ax, dy: by - ay };
      for (let cx = Math.floor(Math.min(ax, bx) / 50); cx <= Math.floor(Math.max(ax, bx) / 50); cx++)
        for (let cy = Math.floor(Math.min(ay, by) / 50); cy <= Math.floor(Math.max(ay, by) / 50); cy++) {
          const k = `${cx},${cy}`, list = cells.get(k);
          if (list) list.push(seg); else cells.set(k, [seg]);
        }
    }
  }
  return cells;
}

export class CityDrive {
  private readonly index = new Map<string, Map<string, Seg[]>>();
  readonly car = new CoupledVehicle(IBIZA_1_0_MPI, IBIZA_CHASSIS);
  readonly driver = new DriverModel({ from: 1 - IBIZA_1_0_MPI.clutch.fullPoint, to: 1 - IBIZA_1_0_MPI.clutch.touchPoint });
  spawned = false;
  heightAt: (x: number, y: number) => number = () => 0;
  readonly traffic = new Traffic();
  private readonly clock = new FixedStepClock(1 / CFG.physicsHz, CFG.maxStepsPerFrame);
  readonly data = new Map<string, CityData>();
  private center: [number, number] | null = null;
  private readonly rings = new Map<string, ReturnType<typeof footprints>>();

  add(key: string, d: CityData): void { this.data.set(key, d); this.index.set(key, grid(d)); this.rings.set(key, footprints(d.buildings.map((b) => ({ id: b.id, pts: b.pts, h: b.h ?? 9, holes: b.holes })))); this.center = null; this.traffic.invalidate(); }
  remove(key: string): void { this.data.delete(key); this.index.delete(key); this.rings.delete(key); this.center = null; this.traffic.invalidate(); }

  /** Tramos en las celdas de 50 m a `r` celdas o menos. */
  *near(x: number, y: number, r: number): Generator<Seg> {
    const cx = Math.floor(x / 50), cy = Math.floor(y / 50);
    for (const grid of this.index.values())
      for (let i = cx - r; i <= cx + r; i++) for (let j = cy - r; j <= cy + r; j++) yield* grid.get(`${i},${j}`) ?? [];
  }

  /** Tramo transitable más cercano (metros), o null si no hay datos cerca. */
  nearest(x: number, y: number): { road: Road; dist: number; x: number; y: number; psi: number } | null {
    let best: ReturnType<CityDrive['nearest']> = null;
    for (const r of [1, 4, 12]) {
      for (const { road, ax, ay, dx, dy } of this.near(x, y, r)) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const px = ax + t * dx, py = ay + t * dy, dist = Math.hypot(x - px, y - py);
        if (!best || dist < best.dist) best = { road, dist, x: px, y: py, psi: Math.atan2(dy, dx) };
      }
      if (best && best.dist <= r * 50) break;
    }
    return best;
  }

  /** Coloca el coche parado en la calle más cercana, orientado según el sentido y en el carril derecho. */
  spawn(x: number, y: number): boolean {
    const n = this.nearest(x, y);
    if (!n) return false;
    const psi = n.road.oneway === '-1' ? n.psi + Math.PI : n.psi;
    const off = n.road.oneway === 'yes' || n.road.oneway === '-1' ? 0 : 1.6;
    const c = this.car.chassis;
    c.x = n.x + Math.sin(psi) * off;
    c.y = n.y - Math.cos(psi) * off;
    c.psi = psi;
    c.u = c.v = c.r = 0;
    c.omega.fill(0);
    this.spawned = true;
    return true;
  }

  private refreshWorld(): void {
    const { x, y } = this.car.chassis;
    if (this.center && Math.hypot(x - this.center[0], y - this.center[1]) < 100) return;
    this.center = [x, y];
    const world = new CollisionWorld();
    // mismos contornos que se dibujan: sin muros invisibles
    for (const rings of this.rings.values())
      for (const footprint of rings) {
        if (Math.hypot(footprint.ring[0]!.x - x, footprint.ring[0]!.y - y) > 350) continue;
        for (const ring of [footprint.ring, ...footprint.holes])
          ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; world.addWall(a.x, a.y, b.x, b.y, 0.3, 'building'); });
      }
    for (const d of this.data.values()) {
      for (const p of d.points ?? []) {
        const px = p.p[0] / 10, py = p.p[1] / 10;
        if (/^(tree|street_lamp|bollard)$/.test(p.type) && Math.hypot(px - x, py - y) < 200) {
          const info = p.municipalData ?? p;
          const treeHeight = Number(info.height ?? p.height) || 8;
          const treeRadius = Math.max(0.18, Math.min(0.65, treeHeight * 0.018));
          const radius = p.type === 'tree' ? treeRadius : p.type === 'bollard' ? 0.12 : 0.09;
          world.addWall(px - radius, py, px + radius, py, radius * 2, 'wall');
        }
      }
      for (const a of d.areas ?? []) {
        if (!/^(wall|fence|hedge)$/.test(a.kind)) continue;
        for (let i = 1; i < a.pts.length; i++) {
          const ax = a.pts[i - 1]![0] / 10, ay = a.pts[i - 1]![1] / 10;
          if (Math.hypot(ax - x, ay - y) < 200) world.addWall(ax, ay, a.pts[i]![0] / 10, a.pts[i]![1] / 10, 0.2, 'wall');
        }
      }
    }
    this.car.world = world;
    this.car.terrain = { heightAt: (px, py) => this.heightAt(px, py) };
  }

  shift(gear: number): void {
    this.driver.requestGear(Math.max(-1, Math.min(5, gear)), this.car.chassis.u, SETTINGS);
  }

  step(seconds: number, controls: DriverControls): void {
    if (!this.spawned) return;
    this.refreshWorld();
    const dt = this.clock.stepSeconds;
    for (let k = this.clock.advance(seconds); k > 0; k--) {
      this.driver.update(dt, controls, SETTINGS, this.car.engine.rpm, this.car.engine.state.running, this.car.chassis.u);
      this.car.step(this.driver.toCoupledInput(0, true, true), dt, CFG.substeps);
    }
    this.traffic.update(this, Math.min(seconds, 0.1), this.car.drainCollisions().length);
    this.car.drainEvents();
  }

  hud(): string {
    const c = this.car.chassis, n = this.nearest(c.x, c.y);
    const kmh = Math.abs(c.u) * 3.6, limit = n ? speedLimit(n.road).kmh : 0;
    const against = n?.road.oneway === 'yes' ? Math.cos(c.psi - n.psi) < -0.3 : n?.road.oneway === '-1' && Math.cos(c.psi - n.psi) > 0.3;
    const g = this.driver.gear;
    return [
      `${kmh.toFixed(0)} km/h · ${g === 0 ? 'N' : g < 0 ? 'R' : g}ª · ${this.car.engine.rpm.toFixed(0)} rpm${this.car.engine.state.running ? '' : ' · CALADO'}${this.driver.parkingBrake ? ' · FRENO DE MANO' : ''}`,
      `${n?.road.name ?? 'Vía sin nombre'} · límite ${limit || 'sin dato'}${n && limit && speedLimit(n.road).inferred ? ' (genérico)' : ''}`,
      [n && n.dist > 7 ? 'Fuera de la calzada' : '', against ? 'Sentido contrario' : '', limit && kmh > limit ? 'Exceso de velocidad' : ''].filter(Boolean).join(' · '),
    this.traffic.report(),
    ].join('\n');
  }
}
