import {
  AGENT_STRIDE,
  buildLabWorld,
  CoupledVehicle,
  DriverModel,
  DGT_2026_12,
  Evaluator,
  FixedStepClock,
  IBIZA_1_0_MPI,
  IBIZA_CHASSIS,
  IBIZA_FOOTPRINT,
  LAB_START,
  LAB_TERRAIN,
  RPM_PER_RAD,
  PED_STRIDE,
  RuleEngine,
  roadSnapshot,
  SignalSystem,
  TrafficWorld,
  verdictOf,
  boxesOverlap,
  boxOfVehicle,
} from '../sim-core/index.ts';
import { describeRuleEvent } from '../sim-core/index.ts';
import type { EvaluationFrame, Incident, ExaminerEvent, SessionMode, ContactEvent, EnvironmentSnapshot, EquipmentSnapshot, InstallationSnapshot, ShiftSnapshot, DriverControls, DriverSettings, ExamReport, Indicator, NearbyVehicle, Powertrain, PowertrainEvent, PowertrainParams, RoadContext, RuleEvent, Severity, ShiftResult } from '../sim-core/index.ts';
import { buildGridView, buildTownView } from './town-view.ts';
import type { TownView } from './town-view.ts';

const envOf = (e: LabSettings['environment']): EnvironmentSnapshot => (e === 'night' ? { light: 'night', weather: 'clear' } : { light: 'day', weather: e === undefined || e === 'day' ? 'clear' : e });

const roadCache: { town: { view: TownView; signals: SignalSystem } | null; grid: { view: TownView; signals: SignalSystem } | null } = { town: null, grid: null };
/** Geometría de dibujo del pueblo (la misma red que evalúa el motor de reglas). */
export function townViewAssets(grid = false): TownView {
  return roadAssets(grid).view;
}

/** El pueblo y la malla se construyen una sola vez por página (las redes son de solo lectura). */
function roadAssets(grid: boolean): { view: TownView; signals: SignalSystem } {
  const key = grid ? 'grid' : 'town';
  let c = roadCache[key];
  if (c === null) {
    const view = grid ? buildGridView() : buildTownView();
    c = { view, signals: new SignalSystem(view.data.signalPlans) };
    roadCache[key] = c;
  }
  return c;
}

/**
 * Banco de pruebas de conducción (S-06 → Fase 2): sesión sin DOM, probada en Node. Ejecuta el vehículo ACOPLADO (S-14: motor,
 * embrague, caja, neumáticos, ABS, pendiente, colisión) en el hilo principal con el modelo de conductor dentro del paso (latencia 0,
 * ADR-0004 enmendado). La UI vive en LabPage.tsx.
 */
const G = 9.80665;

export interface LabConfig {
  readonly physicsHz: number;
  readonly substeps: number;
}
export const DEFAULT_LAB_CONFIG: LabConfig = { physicsHz: 120, substeps: 4 };

export interface LabSettings extends DriverSettings {
  /** Pendiente de la calzada en %, positiva = cuesta arriba. Se ignora en el circuito (la da el terreno). */
  readonly gradePercent: number;
  /** Circuito del laboratorio: aparcamiento con muros, bordillo, edificios, conos, colina del 10 % y zona inclinada. */
  readonly circuit?: boolean;
  /** Pueblo de pruebas (Fase 3): calles, cruce con semáforos, STOP, ceda, glorieta y cebra, con el motor de reglas activo. Tiene prioridad sobre el circuito. */
  readonly town?: boolean;
  /** Malla con tráfico autónomo y peatones (Fase 4) con el motor de reglas y el evaluador (Fase 5). Tiene prioridad sobre el pueblo. */
  readonly grid?: boolean;
  /** Vehículos y peatones objetivo de la malla (por defecto 60 y 30). */
  readonly trafficVehicles?: number;
  readonly trafficPedestrians?: number;
  /** Entorno que ve el evaluador (no hay render): `rain` pide limpiaparabrisas, `fog` antiniebla, `mist` desempañado, `night` luces de cruce. */
  readonly environment?: 'day' | 'night' | 'rain' | 'fog' | 'mist' | 'sun';
}

export interface ExamHud {
  readonly counts: { readonly E: number; readonly D: number; readonly L: number };
  readonly verdict: 'APTO' | 'NO APTO';
  readonly total: number;
  /** Las últimas incidencias (la más reciente primero). */
  readonly recent: ReadonlyArray<{ readonly id: string; readonly t: number; readonly severity: Severity; readonly title: string; readonly provisional: boolean; readonly occurrences: number }>;
}

export interface LabLogEntry {
  readonly t: number;
  readonly level: 'info' | 'warn' | 'error';
  readonly text: string;
}

export interface HudSnapshot {
  readonly time: number;
  readonly rpm: number;
  readonly speedKmh: number;
  readonly gear: number;
  readonly gearLabel: string;
  readonly throttle: number;
  readonly brake: number;
  readonly clutch: number;
  readonly clutchEffective: number;
  readonly parkingBrake: boolean;
  readonly running: boolean;
  readonly locked: boolean;
  readonly revLimiting: boolean;
  readonly slipRpm: number;
  readonly clutchTorque: number;
  readonly antiStallActive: boolean;
  readonly position: number;
  readonly rollbackM: number;
  readonly stalls: number;
  readonly starts: number;
  readonly hint: string | null;
  readonly log: readonly LabLogEntry[];
  /** Rango de pedal (0 = suelto, 1 = pisado) donde el embrague transmite par parcial. */
  readonly clutchBite: { readonly from: number; readonly to: number };
  readonly carName: string;
  /** Pose del coche en el plano (m, rad) y ángulos visuales de carrocería (rad). */
  readonly pose: { readonly x: number; readonly y: number; readonly psi: number; readonly pitch: number; readonly roll: number };
  /** Ángulo de las ruedas delanteras (rad, > 0 a la izquierda) y volante −1..1. */
  readonly steerAngle: number;
  readonly steerWheel: number;
  /** Aceleración longitudinal y lateral en g (ejes del coche). */
  readonly gLong: number;
  readonly gLat: number;
  readonly absActive: boolean;
  /** El coche está retenido por rozamiento estático (freno, freno de mano o transmisión con el motor calado). */
  readonly held: boolean;
  readonly collisions: number;
  readonly circuit: boolean;
  readonly town: boolean;
  readonly grid: boolean;
  /** Intermitente (null = apagado) y giro de la cabeza (grados, > 0 a la izquierda). */
  readonly indicator: 'left' | 'right' | null;
  readonly equipment: EquipmentSnapshot;
  readonly installation: InstallationSnapshot;
  readonly lookYawDeg: number;
  /** Tráfico y peatones cercanos (solo en la malla). */
  readonly agents: ReadonlyArray<{ readonly x: number; readonly y: number; readonly psi: number; readonly length: number; readonly indicator: 0 | 1 | 2; readonly braking: boolean }>;
  readonly peds: ReadonlyArray<{ readonly x: number; readonly y: number; readonly state: 0 | 1 | 2 }>;
  /** Evaluación de conducción en curso (Fase 5) o null fuera de la vía. */
  readonly exam: ExamHud | null;
  /** Información de la vía bajo el coche (solo en el pueblo): límite en vigor y próximo control. */
  readonly road: {
    readonly limitKmh: number;
    readonly zone30: boolean;
    readonly onRing: boolean;
    /** Texto del próximo control (semáforo, STOP, ceda, glorieta) o null. */
    readonly next: string | null;
    readonly nextColor: 'green' | 'amber' | 'red' | null;
  } | null;
  /** Color actual de cada grupo semafórico (para pintar las luces en el mapa). */
  readonly signals: Readonly<Record<string, 'green' | 'amber' | 'red'>>;
  /** Faltas observadas por el motor de reglas en esta sesión. */
  readonly rules: RuleCounts;
}

export interface RuleCounts {
  readonly speedExcess: number;
  readonly redLight: number;
  readonly stopNotStopped: number;
  readonly yieldFailed: number;
  readonly wrongWay: number;
  readonly pedestrian: number;
}

export interface LabSummary {
  readonly lab: 'zgz-powertrain-lab';
  readonly version: 5;
  readonly car: string;
  readonly physicsHz: number;
  readonly substeps: number;
  readonly settings: LabSettings;
  readonly session: {
    readonly seconds: number;
    readonly stalls: number;
    readonly starts: number;
    readonly maxRpm: number;
    readonly maxSpeedKmh: number;
    readonly rollbackM: number;
    readonly rejectedShifts: number;
    readonly clutchSlipSeconds: number;
    readonly revLimiterHits: number;
    readonly distanceM: number;
    readonly circuit: boolean;
    readonly maxLatG: number;
    readonly maxBrakeG: number;
    readonly absSeconds: number;
    readonly collisions: number;
    readonly maxImpactKmh: number;
    readonly town: boolean;
    readonly grid: boolean;
    readonly rules: RuleCounts;
  };
  /** Informe de la evaluación en curso (null fuera de la vía). */
  readonly evaluation: ExamReport | null;
  readonly perf: {
    readonly frames: number;
    readonly avgStepMicros: number;
    readonly maxStepMicros: number;
    readonly frameP50Ms: number;
    readonly frameP95Ms: number;
    readonly frameMaxMs: number;
    readonly droppedSimSeconds: number;
  };
}

const FRAME_RING = 900;
const LOG_LIMIT = 60;
const round = (x: number, digits = 3): number => Math.round(x * 10 ** digits) / 10 ** digits;

export const GEAR_LABEL = (gear: number): string => (gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear));

export class LabSession {
  readonly config: LabConfig;
  readonly params: PowertrainParams;
  readonly driver: DriverModel;
  vehicle: CoupledVehicle;
  private clock: FixedStepClock;
  private readonly now: () => number;
  private log: LabLogEntry[] = [];
  private lastStallAt = -Infinity;

  // Métricas
  private stalls = 0;
  private starts = 0;
  private maxRpm = 0;
  private maxSpeedKmh = 0;
  private rollbackM = 0;
  private rejectedShifts = 0;
  private slipSeconds = 0;
  private revLimiterHits = 0;
  private stepMicrosSum = 0;
  private stepMicrosMax = 0;
  private stepCount = 0;
  private frameMs = new Float64Array(FRAME_RING);
  private frameCount = 0;
  private maxLatG = 0;
  private maxBrakeG = 0;
  private absSeconds = 0;
  private collisions = 0;
  private maxImpactKmh = 0;
  private circuitOn = false;
  private townOn = false;
  private gridOn = false;
  private rules: RuleEngine | null = null;
  private world: TrafficWorld | null = null;
  private knownAi = new Set<string>();
  private evaluator: Evaluator | null = new Evaluator(DGT_2026_12, { mode: 'free' });
  private indicator: 'left' | 'right' | null = null;
  private lookYawDeg = 0;
  private pendingPt: PowertrainEvent[] = [];
  private pendingContacts: ContactEvent[] = [];
  private others: NearbyVehicle[] = [];
  private touching = new Set<number>();
  private equipment: EquipmentSnapshot = { lights: 'low', fogLight: false, hazard: false, wipers: false, horn: false, demist: false, visor: false };
  private installation: InstallationSnapshot = { seatbelt: 'ok', mirrorsAdjusted: true, doorOpen: false };
  private pendingShifts: ShiftSnapshot[] = [];
  private pendingExaminer: ExaminerEvent[] = [];
  private odometer = 0;
  private shiftOkCount = 0;
  private shiftFailCount = 0;
  private road: RoadContext | null = null;
  private ruleCounts = { speedExcess: 0, redLight: 0, stopNotStopped: 0, yieldFailed: 0, wrongWay: 0, pedestrian: 0 };
  private lastSettings: LabSettings = { clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5, takeOffAssist: true, requireClutchToShift: true, antiStall: false, gradePercent: 0 };
  private lastControls: DriverControls | null = null;
  private readonly startPosition: { readonly x: number; readonly y: number; readonly psi: number } | undefined;

  constructor(options: { now?: () => number; engineRunning?: boolean; config?: LabConfig; params?: PowertrainParams; startPosition?: { readonly x: number; readonly y: number; readonly psi: number } } = {}) {
    this.config = options.config ?? DEFAULT_LAB_CONFIG;
    this.params = options.params ?? IBIZA_1_0_MPI;
    this.driver = new DriverModel({ from: 1 - this.params.clutch.fullPoint, to: 1 - this.params.clutch.touchPoint });
    this.now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.clock = new FixedStepClock(1 / this.config.physicsHz);
    this.startPosition = options.startPosition;
    this.vehicle = this.createVehicle(options.engineRunning ?? true);
    this.addLog('info', options.engineRunning === false ? 'Sesión nueva: motor parado.' : 'Sesión nueva: motor al ralentí en punto muerto.');
  }

  /** El tren motriz del vehículo acoplado (el estado de motor y embrague que lee la interfaz). */
  get powertrain(): Powertrain {
    return this.vehicle.engine;
  }

  private createVehicle(engineRunning: boolean): CoupledVehicle {
    const v = engineRunning
      ? new CoupledVehicle(this.params, IBIZA_CHASSIS)
      : new CoupledVehicle(this.params, IBIZA_CHASSIS, { running: false, engineOmega: 0 });
    this.attachScenario(v);
    return v;
  }

  /** Terreno, obstáculos y posición de salida según el escenario activo (llano, circuito o pueblo). */
  private attachScenario(v: CoupledVehicle): void {
    v.terrain = this.circuitOn ? LAB_TERRAIN : null;
    v.world = this.circuitOn ? buildLabWorld() : null;
    const start = this.startPosition ?? (this.townOn ? roadAssets(this.gridOn).view.start : LAB_START);
    v.chassis.x = start.x;
    v.chassis.y = start.y;
    v.chassis.psi = start.psi;
  }

  /** Reinicia la sesión (coche parado en punto muerto, métricas a cero). */
  reset(engineRunning: boolean): void {
    this.vehicle = this.createVehicle(engineRunning);
    this.driver.steer = 0;
    this.driver.steerAngle = 0;
    this.driver.throttle = 0;
    this.driver.brake = 0;
    this.driver.clutch = 1;
    this.driver.gear = 0;
    this.driver.parkingBrake = false;
    this.driver.starter = false;
    this.driver.antiStallAssist = 0;
    this.clock = new FixedStepClock(1 / this.config.physicsHz);
    this.log = [];
    this.lastStallAt = -Infinity;
    this.stalls = this.starts = this.rejectedShifts = this.revLimiterHits = this.stepCount = this.frameCount = 0;
    this.maxRpm = this.maxSpeedKmh = this.rollbackM = this.slipSeconds = this.stepMicrosSum = this.stepMicrosMax = 0;
    this.maxLatG = this.maxBrakeG = this.absSeconds = this.maxImpactKmh = 0;
    this.collisions = 0;
    this.ruleCounts = { speedExcess: 0, redLight: 0, stopNotStopped: 0, yieldFailed: 0, wrongWay: 0, pedestrian: 0 };
    this.road = null;
    this.startRoadScenario(this.lastSettings);
    this.addLog('info', engineRunning ? 'Sesión reiniciada: motor al ralentí.' : 'Sesión reiniciada: motor parado.');
  }

  private addLog(level: LabLogEntry['level'], text: string): void {
    this.log.push({ t: this.powertrain.state.time, level, text });
    if (this.log.length > LOG_LIMIT) this.log.shift();
  }

  private handleEvent(e: PowertrainEvent): void {
    this.pendingPt.push(e);
    if (e.type === 'ENGINE_STALL') {
      this.stalls++;
      this.lastStallAt = e.t;
      this.addLog('error', '¡Calado! El motor se ha parado.');
    } else if (e.type === 'ENGINE_START') {
      this.starts++;
      this.addLog('info', 'Motor en marcha.');
    } else if (e.type === 'REV_LIMIT') {
      this.revLimiterHits++;
      this.addLog('warn', 'Limitador de régimen.');
    }
  }

  private handleCollision(e: ContactEvent): void {
    this.pendingContacts.push(e);
    this.collisions++;
    const kmh = e.speed * 3.6;
    this.maxImpactKmh = Math.max(this.maxImpactKmh, kmh);
    const what = e.kind === 'pedestrian' ? 'peatón' : e.kind === 'vehicle' ? 'vehículo' : e.kind === 'curb' ? 'bordillo' : e.kind === 'building' ? 'edificio' : 'muro';
    this.addLog(e.kind === 'curb' ? 'warn' : 'error', `Contacto con ${what} a ${kmh.toFixed(0)} km/h.`);
  }

  /** Cambia de escenario (llano, circuito, pueblo, malla con tráfico); al cambiar, el coche vuelve a la salida en reposo (no puede quedar dentro de un edificio). */
  private setScenario(settings: LabSettings): void {
    const wantGrid = settings.grid === true;
    const wantTown = wantGrid || settings.town === true;
    const wantCircuit = !wantTown && settings.circuit === true;
    if (wantGrid && this.gridOn && this.world !== null) {
      // misma malla: la densidad se reajusta en caliente, sin mover el coche
      this.world.traffic.setTarget(settings.trafficVehicles ?? 60);
      this.world.pedestrians.setTarget(settings.trafficPedestrians ?? 30);
    }
    if (wantTown === this.townOn && wantCircuit === this.circuitOn && wantGrid === this.gridOn) return;
    this.townOn = wantTown;
    this.gridOn = wantGrid;
    this.circuitOn = wantCircuit;
    const c = this.vehicle.chassis;
    this.attachScenario(this.vehicle);
    c.u = c.v = c.r = 0;
    c.omega.fill(0);
    this.vehicle.position = 0;
    this.rollbackM = 0;
    this.startRoadScenario(settings);
    this.road = null;
    this.addLog('info', wantGrid ? 'Malla con tráfico activada: coche en la calle central, con vehículos y peatones.' : wantTown ? 'Pueblo activado: coche en la calle Mayor, extremo oeste.' : wantCircuit ? 'Circuito activado: coche en la salida.' : 'Escenario llano: pendiente manual.');
  }

  /** (Re)crea lo que depende de la vía: motor de reglas, evaluador de conducción y, en la malla, el mundo con tráfico. */
  private startRoadScenario(settings: LabSettings): void {
    this.rules?.forget('player');
    this.knownAi = new Set();
    this.touching = new Set();
    this.others = [];
    this.world = null;
    this.indicator = null;
    this.lookYawDeg = 0;
    this.pendingPt = [];
    this.pendingContacts = [];
    this.pendingShifts = [];
    this.equipment = { lights: 'low', fogLight: false, hazard: false, wipers: false, horn: false, demist: false, visor: false };
    this.installation = { seatbelt: 'ok', mirrorsAdjusted: true, doorOpen: false };
    this.pendingExaminer = [];
    if (!this.townOn) {
      // fuera de la vía no hay motor de reglas, pero SÍ evaluación de mandos (calados, cambios, arranques): la usan las lecciones de práctica
      this.rules = null;
      this.evaluator = new Evaluator(DGT_2026_12, { mode: 'free' });
      this.evaluator.start(this.vehicle.chassis.time);
      return;
    }
    const a = roadAssets(this.gridOn);
    this.rules = new RuleEngine(a.view.network, a.signals);
    this.evaluator = new Evaluator(DGT_2026_12, { mode: 'free' });
    this.evaluator.start(this.vehicle.chassis.time);
    if (this.gridOn) {
      const ch = this.vehicle.chassis;
      const nv = settings.trafficVehicles ?? 60;
      const np = settings.trafficPedestrians ?? 30;
      // el reloj del mundo se alinea con el de la sesión para que los semáforos de la IA y los del jugador coincidan
      const w = new TrafficWorld(a.view.network, a.signals, { traffic: { seed: 7, targetAgents: nv }, pedestrians: { seed: 7, targetPedestrians: np }, governed: false, startTime: ch.time });
      w.setExternal([{ x: ch.x, y: ch.y, psi: ch.psi, speed: 0, length: IBIZA_FOOTPRINT.front + IBIZA_FOOTPRINT.rear }]);
      w.setFocus({ x: ch.x, y: ch.y });
      w.populate();
      this.world = w;
    }
  }

  /** Avanza el tráfico y los peatones y los registra en el motor de reglas del jugador (para ceda, distancia y peatones). */
  private stepTraffic(simSeconds: number, t: number): void {
    const w = this.world;
    const rules = this.rules;
    if (w === null || rules === null) return;
    const ch = this.vehicle.chassis;
    w.setExternal([{ x: ch.x, y: ch.y, psi: ch.psi, speed: Math.max(0, ch.u), length: IBIZA_FOOTPRINT.front + IBIZA_FOOTPRINT.rear }]);
    w.setFocus({ x: ch.x, y: ch.y });
    w.step(simSeconds);
    rules.setPedestrians(w.pedestriansForEngine());
    const near = new Set<string>();
    const others: NearbyVehicle[] = [];
    for (const a of w.traffic.agents) {
      if (a.external) continue;
      const d = Math.hypot(a.x - ch.x, a.y - ch.y);
      if (d > 90) continue;
      const id = `ai${a.id}`;
      near.add(id);
      rules.update(id, t, w.traffic.engineState(a));
      if (d < 25) others.push({ id, x: a.x, y: a.y, psi: a.psi, speed: a.v, accel: a.a });
      if (d < 8) {
        const hit = boxesOverlap(boxOfVehicle(ch.x, ch.y, ch.psi, IBIZA_FOOTPRINT), { x: a.x, y: a.y, psi: a.psi, hl: a.length / 2, hw: a.width / 2 });
        if (hit && !this.touching.has(a.id)) {
          this.touching.add(a.id);
          const vp = { x: ch.u * Math.cos(ch.psi) - ch.v * Math.sin(ch.psi), y: ch.u * Math.sin(ch.psi) + ch.v * Math.cos(ch.psi) };
          const rel = Math.hypot(vp.x - a.v * Math.cos(a.psi), vp.y - a.v * Math.sin(a.psi));
          this.handleCollision({ type: 'COLLISION', kind: 'vehicle', obstacleId: a.id, speed: rel, x: (ch.x + a.x) / 2, y: (ch.y + a.y) / 2, t });
        } else if (!hit) this.touching.delete(a.id);
      }
    }
    for (const id of this.knownAi) if (!near.has(id)) rules.forget(id);
    this.knownAi = near;
    this.others = others;
  }

  private handleRule(e: RuleEvent): void {
    const ev = e.evidence;
    switch (e.type) {
      case 'SPEED_EXCESS':
        this.ruleCounts.speedExcess++;
        this.addLog('error', `Exceso de velocidad: ${ev['speedKmh']} km/h en un tramo de ${ev['limitKmh']} km/h (+${ev['excessKmh']}).`);
        return;
      case 'RED_LIGHT':
        this.ruleCounts.redLight++;
        this.addLog('error', `Semáforo en rojo: has cruzado la línea de detención a ${ev['speedKmh']} km/h.`);
        return;
      case 'STOP_NOT_STOPPED':
        this.ruleCounts.stopNotStopped++;
        this.addLog('error', `STOP: no te has detenido del todo (mínimo ${ev['minSpeedKmh']} km/h).`);
        return;
      case 'YIELD_FAILED':
        this.ruleCounts.yieldFailed++;
        this.addLog('error', 'No has cedido el paso.');
        return;
      case 'WRONG_WAY':
      case 'ROUNDABOUT_WRONG_WAY':
        this.ruleCounts.wrongWay++;
        this.addLog('error', e.type === 'WRONG_WAY' ? 'Circulas en sentido contrario.' : 'Circulas en sentido contrario en la glorieta.');
        return;
      case 'PEDESTRIAN_PRIORITY':
        this.ruleCounts.pedestrian++;
        this.addLog('error', 'No has respetado a un peatón en el paso.');
        return;
      default:
        // reglas de la Fase 3b: texto común del motor (el HUD dedicado llegará con el evaluador de la Fase 5)
        this.addLog('error', describeRuleEvent(e));
    }
  }

  /** Avanza la sesión un fotograma de `frameSeconds` con los controles y ajustes actuales. */
  frame(frameSeconds: number, controls: DriverControls, settings: LabSettings): void {
    this.setScenario(settings);
    this.lastSettings = settings;
    this.lastControls = controls;
    this.frameMs[this.frameCount % FRAME_RING] = frameSeconds * 1000;
    this.frameCount++;

    const steps = this.clock.advance(frameSeconds);
    const dt = this.clock.stepSeconds;
    const grade = Math.atan(settings.gradePercent / 100);
    const veh = this.vehicle;
    const pt = veh.engine;
    const ch = veh.chassis;
    const abs = settings.abs ?? true;
    for (let k = 0; k < steps; k++) {
      this.driver.update(dt, controls, settings, pt.rpm, pt.state.running, ch.u);
      const t0 = this.now();
      const before = pt.state.position;
      veh.step(this.driver.toCoupledInput(grade, settings.takeOffAssist, abs), dt, this.config.substeps);
      const micros = (this.now() - t0) * 1000;
      this.stepMicrosSum += micros;
      this.stepMicrosMax = Math.max(this.stepMicrosMax, micros);
      this.stepCount++;

      for (const e of pt.drainEvents()) this.handleEvent(e);
      for (const e of veh.drainCollisions()) this.handleCollision(e);
      const dx = pt.state.position - before;
      if (dx < 0 && this.driver.gear !== -1) this.rollbackM += -dx;
      if (!pt.state.clutchLocked && this.driver.gear !== 0 && Math.abs(pt.state.clutchTorque) > 5) this.slipSeconds += dt;
      if (ch.absActive) this.absSeconds += dt;
      this.maxLatG = Math.max(this.maxLatG, Math.abs(ch.ay) / G);
      this.maxBrakeG = Math.max(this.maxBrakeG, -ch.ax / G);
      this.maxRpm = Math.max(this.maxRpm, pt.rpm);
      this.maxSpeedKmh = Math.max(this.maxSpeedKmh, pt.speedKmh);
    }
    if (this.townOn && this.rules !== null) {
      const t = ch.time;
      this.stepTraffic(steps * dt, t);
      const speed = Math.max(0, ch.u);
      const r = this.rules.update('player', t, { x: ch.x, y: ch.y, psi: ch.psi, speed, indicator: this.indicator });
      this.road = r.context;
      for (const e of r.events) this.handleRule(e);
      if (this.evaluator !== null) {
        const net = roadAssets(this.gridOn).view.network;
        this.evaluator.observe({
          t,
          vehicle: this.vehicleSnapshot(speed, pt.rpm, pt.state.running),
          examiner: this.pendingExaminer,
          installation: this.installation,
          environment: envOf(settings.environment),
          equipment: this.equipment,
          shifts: this.pendingShifts,
          road: roadSnapshot(r.context, net),
          lookYawDeg: this.lookYawDeg,
          ruleEvents: r.events,
          powertrainEvents: this.pendingPt,
          contacts: this.pendingContacts,
          others: this.others,
        });
      }
    } else if (this.evaluator !== null) {
      this.evaluator.observe({
        t: ch.time,
        vehicle: this.vehicleSnapshot(Math.max(0, ch.u), pt.rpm, pt.state.running),
        examiner: this.pendingExaminer,
        installation: this.installation,
        environment: envOf(settings.environment),
        equipment: this.equipment,
        shifts: this.pendingShifts,
        lookYawDeg: this.lookYawDeg,
        powertrainEvents: this.pendingPt,
        contacts: this.pendingContacts,
      });
    }
    this.odometer += Math.abs(ch.u) * steps * dt;
    this.pendingExaminer = [];
    this.pendingPt = [];
    this.pendingContacts = [];
    this.pendingShifts = [];
  }

  private vehicleSnapshot(speed: number, rpm: number, running: boolean): EvaluationFrame['vehicle'] {
    const ch = this.vehicle.chassis;
    return {
      x: ch.x, y: ch.y, psi: ch.psi, speedKmh: speed * 3.6, rpm, gear: this.driver.gear, clutch: this.driver.clutch, brake: this.driver.brake,
      parkingBrake: this.driver.parkingBrake, running, indicator: this.indicator,
      ...(Math.abs(ch.u) > 0.5 ? { slipAngle: Math.atan2(ch.v, Math.abs(ch.u)) } : {}),
      throttle: this.driver.throttle, steer: this.driver.steer, yawRate: ch.r, longSpeed: ch.u,
    };
  }

  // ------------------------------------------------------------------ anfitrión del examen y de las lecciones (Fase 6)
  /** Lo que ve el examinador virtual (`ExamHost`). */
  observation(): { t: number; x: number; y: number; speedKmh: number; laneId: string | null; connectionId: string | null } | null {
    if (!this.townOn) return null;
    const ch = this.vehicle.chassis;
    const loc = this.road?.location ?? null;
    return { t: ch.time, x: ch.x, y: ch.y, speedKmh: Math.max(0, ch.u) * 3.6, laneId: loc !== null && loc.kind === 'lane' ? loc.id : null, connectionId: loc !== null && loc.kind === 'connection' ? loc.id : null };
  }
  incidents(): readonly Incident[] {
    return this.evaluator?.incidents ?? [];
  }
  /** Eventos del examinador (instrucción desobedecida, intervención…) para el siguiente fotograma del evaluador. */
  queueExaminerEvents(events: readonly ExaminerEvent[]): void {
    this.pendingExaminer.push(...events);
  }
  beginEvaluation(): void {
    this.restartEvaluation('exam');
  }
  simTime(): number {
    return this.vehicle.chassis.time;
  }
  distanceM(): number {
    return this.odometer;
  }
  /** Fotograma de lección: acumulados de la sesión (el corredor resta la línea base) y las incidencias actuales. */
  lessonFrame(): { t: number; speedKmh: number; running: boolean; stalls: number; shiftsOk: number; shiftsFailed: number; road?: { connectionId: string | null; control: string | null; nextControlM: number | null; signal: 'green' | 'amber' | 'red' | null; onRing: boolean }; incidents: readonly Incident[] } {
    const ch = this.vehicle.chassis;
    const r = this.road;
    const loc = r?.location ?? null;
    return {
      t: ch.time, speedKmh: Math.max(0, ch.u) * 3.6, running: this.powertrain.state.running, stalls: this.stalls, shiftsOk: this.shiftOkCount, shiftsFailed: this.shiftFailCount,
      ...(r !== null ? { road: { connectionId: loc !== null && loc.kind === 'connection' ? loc.id : null, control: r.next?.kind ?? null, nextControlM: r.next === null ? null : r.next.distanceToStopLine, signal: r.next?.signal?.color ?? null, onRing: r.onRing } } : {}),
      incidents: this.incidents(),
    };
  }

  /** Intermitente de ese lado: lo activa, o lo apaga si ya estaba puesto (el otro se apaga). */
  toggleIndicator(side: 'left' | 'right'): void {
    this.indicator = this.indicator === side ? null : side;
    this.addLog('info', this.indicator === null ? 'Intermitente apagado.' : `Intermitente ${side === 'left' ? 'izquierdo' : 'derecho'}.`);
  }

  /** Luces: apagadas → posición → cruce → carretera → apagadas. */
  cycleLights(): void {
    const order = ['off', 'position', 'low', 'high'] as const;
    const next = order[(order.indexOf(this.equipment.lights) + 1) % order.length] as EquipmentSnapshot['lights'];
    this.equipment = { ...this.equipment, lights: next };
    this.addLog('info', `Luces: ${{ off: 'apagadas', position: 'de posición', low: 'de cruce', high: 'de carretera' }[next]}.`);
  }

  toggleEquipment(item: 'fog' | 'hazard' | 'wipers' | 'demist'): void {
    const key = item === 'fog' ? 'fogLight' : item;
    this.equipment = { ...this.equipment, [key]: !this.equipment[key] };
    this.addLog('info', `${{ fog: 'Antiniebla', hazard: 'Luces de emergencia', wipers: 'Limpiaparabrisas', demist: 'Desempañado' }[item]}: ${this.equipment[key] ? 'activado' : 'apagado'}.`);
  }

  toggleInstallation(item: 'seatbelt' | 'door' | 'mirrors'): void {
    const i = this.installation;
    this.installation = item === 'seatbelt' ? { ...i, seatbelt: i.seatbelt === 'ok' ? 'off' : 'ok' } : item === 'door' ? { ...i, doorOpen: !i.doorOpen } : { ...i, mirrorsAdjusted: !i.mirrorsAdjusted };
    this.addLog('info', item === 'seatbelt' ? `Cinturón ${this.installation.seatbelt === 'ok' ? 'abrochado' : 'desabrochado'}.` : item === 'door' ? `Puerta ${this.installation.doorOpen ? 'abierta' : 'cerrada'}.` : `Espejos ${this.installation.mirrorsAdjusted ? 'regulados' : 'sin regular'}.`);
  }

  setHorn(on: boolean): void {
    if (this.equipment.horn !== on) this.equipment = { ...this.equipment, horn: on };
  }

  /** Giro de la cabeza (grados, > 0 a la izquierda): lo da la cámara de cabeza o las teclas J/L. */
  setLookYaw(deg: number): void {
    this.lookYawDeg = Math.max(-120, Math.min(120, deg));
  }

  /** Empieza una evaluación nueva sin mover el coche (incidencias a cero). */
  restartEvaluation(mode: SessionMode = 'free'): void {
    this.evaluator = new Evaluator(DGT_2026_12, { mode });
    this.evaluator.start(this.vehicle.chassis.time);
    this.addLog('info', 'Evaluación reiniciada.');
  }

  /** Informe de la evaluación en curso (null fuera de la vía). */
  finishReport(): ExamReport | null {
    return this.evaluator === null ? null : this.evaluator.finish(this.vehicle.chassis.time);
  }

  requestGear(target: number): ShiftResult {
    const previous = this.driver.gear;
    const result = this.driver.requestGear(target, this.powertrain.state.speed, this.lastSettings);
    if (target !== previous) {
      this.pendingShifts.push({ kind: result === 'ok' ? 'ok' : 'blocked', from: previous, to: target });
      if (result === 'ok') this.shiftOkCount++;
      else this.shiftFailCount++;
    }
    if (result === 'ok') {
      if (target !== previous) this.addLog('info', `Marcha ${GEAR_LABEL(target)} seleccionada.`);
    } else {
      this.rejectedShifts++;
      this.addLog('warn', result === 'needs-clutch' ? 'Cambio rechazado: pisa el embrague a fondo.' : 'Marcha atrás rechazada: el coche aún se mueve.');
    }
    return result;
  }

  /** Cambio secuencial: sube o baja una marcha. Bajar desde 1.ª llega a punto muerto; la R solo con la tecla R. */
  shiftSequential(direction: 1 | -1): ShiftResult {
    const g = this.driver.gear;
    const target = direction === 1 ? (g < 0 ? 0 : Math.min(5, g + 1)) : Math.max(0, g - 1);
    return this.requestGear(target);
  }

  toggleParkingBrake(): void {
    this.driver.toggleParkingBrake();
    this.addLog('info', this.driver.parkingBrake ? 'Freno de mano puesto.' : 'Freno de mano quitado.');
  }

  private hint(): string | null {
    const s = this.powertrain.state;
    if (!s.running) {
      return this.driver.gear === 0
        ? 'Motor parado. Mantén Intro para arrancar.'
        : 'Motor parado. Pisa el embrague (Shift) o pon punto muerto (N) y mantén Intro para arrancar.';
    }
    if (s.time - this.lastStallAt < 3) return null;
    if (this.driver.gear === 0 && s.speed < 0.2) return 'Punto muerto. Pisa el embrague (Shift) y pulsa 1 para engranar la primera.';
    return null;
  }

  snapshot(): HudSnapshot {
    const pt = this.powertrain;
    const s = pt.state;
    const i = pt.overallRatio(this.driver.gear);
    const transRpm = i === 0 ? 0 : ((s.speed * i) / this.params.vehicle.wheelRadius) * RPM_PER_RAD;
    const { touchPoint, fullPoint } = this.params.clutch;
    const input = this.driver.toInput(0);
    return {
      time: s.time,
      rpm: pt.rpm,
      speedKmh: pt.speedKmh,
      gear: this.driver.gear,
      gearLabel: GEAR_LABEL(this.driver.gear),
      throttle: this.driver.throttle,
      brake: this.driver.brake,
      clutch: this.driver.clutch,
      clutchEffective: input.clutch,
      parkingBrake: this.driver.parkingBrake,
      running: s.running,
      locked: s.clutchLocked,
      revLimiting: s.revLimiting,
      slipRpm: i === 0 ? 0 : pt.rpm - transRpm,
      clutchTorque: s.clutchTorque,
      antiStallActive: this.driver.antiStallAssist > 0.05,
      position: s.position,
      rollbackM: this.rollbackM,
      stalls: this.stalls,
      starts: this.starts,
      hint: this.hint(),
      log: this.log.slice(-8),
      clutchBite: { from: 1 - fullPoint, to: 1 - touchPoint },
      carName: this.params.name,
      pose: { x: this.vehicle.chassis.x, y: this.vehicle.chassis.y, psi: this.vehicle.chassis.psi, pitch: this.vehicle.chassis.pitch, roll: this.vehicle.chassis.roll },
      steerAngle: this.driver.steerAngle,
      steerWheel: this.driver.steer,
      gLong: this.vehicle.chassis.ax / G,
      gLat: this.vehicle.chassis.ay / G,
      absActive: this.vehicle.chassis.absActive,
      held: this.vehicle.chassis.stuck,
      collisions: this.collisions,
      circuit: this.circuitOn,
      town: this.townOn,
      grid: this.gridOn,
      indicator: this.indicator,
      equipment: this.equipment,
      installation: this.installation,
      lookYawDeg: this.lookYawDeg,
      agents: this.agentsHud(),
      peds: this.pedsHud(),
      exam: this.examHud(),
      road: this.roadHud(),
      signals: this.signalColors(),
      rules: { ...this.ruleCounts },
    };
  }

  private percentile(sorted: Float64Array, p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
    return sorted[idx] ?? 0;
  }

  private roadHud(): HudSnapshot['road'] {
    if (!this.townOn || this.road === null) return null;
    const r = this.road;
    let next: string | null = null;
    let color: 'green' | 'amber' | 'red' | null = null;
    if (r.next !== null && r.next.distanceToStopLine > -2) {
      const d = Math.max(0, Math.round(r.next.distanceToStopLine));
      switch (r.next.kind) {
        case 'signal':
          color = r.next.signal?.color ?? null;
          next = `Semáforo en ${color === 'green' ? 'verde' : color === 'amber' ? 'ámbar' : 'rojo'} a ${d} m`;
          break;
        case 'stop':
          next = `STOP a ${d} m: detención completa`;
          break;
        case 'yield':
          next = `Ceda el paso a ${d} m`;
          break;
        case 'roundabout-entry':
          next = `Glorieta a ${d} m: cede al anillo`;
          break;
        default:
          break;
      }
    }
    return { limitKmh: r.limitKmh, zone30: r.zone30, onRing: r.onRing, next, nextColor: color };
  }

  private agentsHud(): HudSnapshot['agents'] {
    const w = this.world;
    if (w === null) return [];
    const ch = this.vehicle.chassis;
    const buf = new Float32Array(Math.max(1, w.traffic.agents.length) * AGENT_STRIDE);
    const n = w.writeAgents(buf);
    const out: Array<HudSnapshot['agents'][number]> = [];
    for (let i = 0; i < n; i++) {
      const o = i * AGENT_STRIDE;
      const x = buf[o + 1] as number;
      const y = buf[o + 2] as number;
      if (Math.abs(x - ch.x) > 70 || Math.abs(y - ch.y) > 50) continue;
      out.push({ x, y, psi: buf[o + 3] as number, length: buf[o + 5] as number, indicator: (buf[o + 6] as 0 | 1 | 2), braking: buf[o + 7] === 1 });
    }
    return out;
  }

  private pedsHud(): HudSnapshot['peds'] {
    const w = this.world;
    if (w === null) return [];
    const ch = this.vehicle.chassis;
    const buf = new Float32Array(Math.max(1, w.pedestrians.peds.length) * PED_STRIDE);
    const n = w.writePedestrians(buf);
    const out: Array<HudSnapshot['peds'][number]> = [];
    for (let i = 0; i < n; i++) {
      const o = i * PED_STRIDE;
      const x = buf[o + 1] as number;
      const y = buf[o + 2] as number;
      if (Math.abs(x - ch.x) > 70 || Math.abs(y - ch.y) > 50) continue;
      out.push({ x, y, state: buf[o + 4] as 0 | 1 | 2 });
    }
    return out;
  }

  private examHud(): ExamHud | null {
    const e = this.evaluator;
    if (e === null) return null;
    const counts = e.counts();
    const list = e.incidents;
    const recent = list.slice(-6).reverse().map((i) => ({ id: i.id, t: i.simTime, severity: i.severity, title: i.title, provisional: i.status !== 'confirmed', occurrences: i.occurrences }));
    return { counts, verdict: verdictOf(counts, DGT_2026_12.baremo), total: list.length, recent };
  }

  private signalColors(): Record<string, 'green' | 'amber' | 'red'> {
    if (!this.townOn) return {};
    const t = this.vehicle.chassis.time;
    const a = roadAssets(this.gridOn);
    const sig = a.signals;
    const out: Record<string, 'green' | 'amber' | 'red'> = {};
    for (const plan of a.view.data.signalPlans) for (const ph of plan.phases) for (const g of ph.green) out[g] = sig.stateOf(g, t);
    return out;
  }

  summary(): LabSummary {
    const n = Math.min(this.frameCount, FRAME_RING);
    const sorted = this.frameMs.slice(0, n).sort();
    const s = this.powertrain.state;
    return {
      lab: 'zgz-powertrain-lab',
      version: 5,
      car: this.params.name,
      physicsHz: this.config.physicsHz,
      substeps: this.config.substeps,
      settings: this.lastSettings,
      session: {
        seconds: round(s.time, 1),
        stalls: this.stalls,
        starts: this.starts,
        maxRpm: Math.round(this.maxRpm),
        maxSpeedKmh: round(this.maxSpeedKmh, 1),
        rollbackM: round(this.rollbackM, 2),
        rejectedShifts: this.rejectedShifts,
        clutchSlipSeconds: round(this.slipSeconds, 1),
        revLimiterHits: this.revLimiterHits,
        distanceM: round(s.position, 1),
        circuit: this.circuitOn,
        maxLatG: round(this.maxLatG, 2),
        maxBrakeG: round(this.maxBrakeG, 2),
        absSeconds: round(this.absSeconds, 1),
        collisions: this.collisions,
        maxImpactKmh: round(this.maxImpactKmh, 1),
        town: this.townOn,
        grid: this.gridOn,
        rules: { ...this.ruleCounts },
      },
      evaluation: this.evaluator === null ? null : this.evaluator.finish(this.vehicle.chassis.time),
      perf: {
        frames: this.frameCount,
        avgStepMicros: round(this.stepCount === 0 ? 0 : this.stepMicrosSum / this.stepCount, 2),
        maxStepMicros: round(this.stepMicrosMax, 1),
        frameP50Ms: round(this.percentile(sorted, 0.5), 2),
        frameP95Ms: round(this.percentile(sorted, 0.95), 2),
        frameMaxMs: round(n === 0 ? 0 : (sorted[n - 1] ?? 0), 2),
        droppedSimSeconds: round(this.clock.droppedSeconds, 3),
      },
    };
  }
}
