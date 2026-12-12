import { PlanarVehicle } from './chassis.ts';
import type { ChassisParams } from './chassis.ts';
import type { PowertrainParams } from './params.ts';
import { Powertrain, RAD_PER_RPM } from './powertrain.ts';
import type { PowertrainEvent, PowertrainInput } from './powertrain.ts';
import { IBIZA_FOOTPRINT } from '../world/collision.ts';
import type { CollisionWorld, ContactEvent, VehicleFootprint } from '../world/collision.ts';
import { sampleSlope } from '../world/terrain.ts';
import type { SlopeSample, Terrain } from '../world/terrain.ts';

/**
 * Prototipo S-14: acopla el tren motriz de S-06 (motor, embrague con punto de fricción, caja, calado) con las ruedas del
 * chasis propio de S-05 (neumático con deslizamiento, transferencia de cargas, dirección), sobre un diferencial abierto
 * en el eje delantero (tracción delantera, como el Ibiza de referencia).
 *
 * El sistema motor-embrague-ruedas es RÍGIDO. Se resuelve por estados, como en S-06:
 *  · embrague abierto o punto muerto: motor y ruedas independientes;
 *  · deslizando: el embrague ejerce ±Tcap (rozamiento cinético) sobre el motor y, multiplicado por la relación total y el
 *    rendimiento, sobre las ruedas (par repartido a partes iguales); la rueda se integra de forma implícita no lineal;
 *  · bloqueado: ω_motor = i·(ωL + ωR)/2 y las TRES inercias (motor reflejado y las dos ruedas) se resuelven JUNTAS con un
 *    Newton 2×2 con línea de búsqueda sobre las ecuaciones implícitas de ambas ruedas (neumático no lineal). Si el par
 *    resultante del embrague excede su capacidad, pasa a deslizar; si el deslizamiento se anula, acopla de forma inelástica
 *    conservando el momento angular.
 *
 * Motor CALADO con marcha puesta: el motor no puede girar hacia atrás, así que la transmisión retiene al coche como un TRINQUETE.
 * No se resuelve como restricción aparte (se probó un solver ω_motor = 0 y no aportaba nada medible: ±2 % en la distancia de
 * parada): basta con declarar al chasis la retención (η·|i|·Tcap/2 por rueda delantera, solo en el sentido bloqueado) para el
 * rozamiento estático; mientras el coche rueda hacia atrás, el embrague desliza contra el motor parado y lo frena. Si el coche rueda
 * en el otro sentido, el motor se arrastra (freno motor).
 *
 * Qué NO modela (límites, ver docs/research/S14_DRIVETRAIN_COUPLING.md): tracción trasera/total, autoblocante,
 * sincronizadores/GEAR_GRIND, suspensión vertical. La inercia de ruedas es la del chasis (4 × `wheelInertia`), no la
 * agregada de `PowertrainParams.vehicle`.
 */

export interface CoupledInput extends PowertrainInput {
  /** Ángulo medio de las ruedas delanteras (rad), > 0 a la izquierda. */
  readonly steerAngle: number;
  /** Pendiente transversal (rad), > 0 = la calzada sube hacia la izquierda. Por defecto 0. Ignorada si hay `terrain`. */
  readonly crossGradeRad?: number;
  /** ABS activo. Por defecto desactivado (el laboratorio y el simulador lo activan). */
  readonly abs?: boolean;
}

const EPS_TORQUE = 1e-6;
/** Velocidad de rueda (rad/s) por debajo de la cual el freno del eje bloqueado se regulariza (Coulomb suavizado). */
const BRAKE_REG = 0.3;
const DW_EPS = 1e-4;

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);

export class CoupledVehicle {
  readonly chassis: PlanarVehicle;
  /** Solo se usa su estado de motor/embrague y sus utilidades; su dinámica longitudinal propia NO se ejecuta. */
  readonly engine: Powertrain;
  /** Distancia recorrida a lo largo de la calzada (m, negativa = retroceso). */
  position = 0;
  /** Terreno opcional: si está, la pendiente longitudinal y transversal salen de las alturas bajo las ruedas (T2-08). */
  terrain: Terrain | null = null;
  /** Mundo de colisión opcional (T2-07) y huella del coche. Los choques se leen con `drainCollisions()`. */
  world: CollisionWorld | null = null;
  footprint: VehicleFootprint = IBIZA_FOOTPRINT;
  private readonly collisionEvents: ContactEvent[] = [];
  private readonly slope: SlopeSample = { grade: 0, cross: 0 };

  private readonly eta: number;
  // Resultado del último solve bloqueado
  private lockedWl = 0;
  private lockedWr = 0;
  private lockedTc = 0;

  /** `engineState`: estado inicial opcional del motor (p. ej. `{ running: false, engineOmega: 0 }` para empezar con el motor parado). */
  constructor(powertrain: PowertrainParams, chassis: ChassisParams, engineState?: ConstructorParameters<typeof Powertrain>[1]) {
    if (Math.abs(powertrain.vehicle.wheelRadius - chassis.wheelRadius) > 1e-9) throw new Error('El radio de rueda del tren motriz y del chasis debe coincidir');
    if (Math.abs(powertrain.vehicle.mass - chassis.mass) > 1e-9) throw new Error('La masa del tren motriz y del chasis debe coincidir');
    this.chassis = new PlanarVehicle(chassis);
    this.engine = new Powertrain(powertrain, engineState);
    this.eta = powertrain.gearbox.efficiency;
  }

  get rpm(): number {
    return this.engine.rpm;
  }
  get speedKmh(): number {
    return this.chassis.speedKmh;
  }
  /** Marcha engranada y estado del embrague. */
  get clutchLocked(): boolean {
    return this.engine.state.clutchLocked;
  }
  get running(): boolean {
    return this.engine.state.running;
  }

  drainEvents(): PowertrainEvent[] {
    return this.engine.drainEvents();
  }

  /** Choques detectados desde la última llamada (edificios, muros, bordillos, peatones). */
  drainCollisions(): ContactEvent[] {
    return this.collisionEvents.splice(0, this.collisionEvents.length);
  }

  step(input: CoupledInput, dt: number, substeps = 4): void {
    const h = dt / substeps;
    for (let k = 0; k < substeps; k++) this.substep(input, h);
  }

  private substep(inp: CoupledInput, h: number): void {
    const ch = this.chassis;
    const pt = this.engine;
    const s = pt.state;
    const eng = pt.params.engine;
    const Je = eng.inertia;
    const gear = Math.trunc(inp.gear);
    if (gear !== s.gear) {
      s.gear = gear;
      s.clutchLocked = false; // al cambiar de marcha se vuelve a resolver el acoplamiento
    }
    const i = pt.overallRatio(gear);
    const eta = this.eta;

    let grade = inp.gradeRad;
    let cross = inp.crossGradeRad ?? 0;
    if (this.terrain !== null) {
      const cp = ch.params;
      sampleSlope(this.terrain, ch.x, ch.y, ch.psi, cp.cgToFront, cp.cgToRear, cp.trackFront, cp.trackRear, this.slope);
      grade = this.slope.grade;
      cross = this.slope.cross;
    }
    ch.evaluate(inp.steerAngle, grade, h, cross);
    const abs = inp.abs === true;

    const Te = pt.engineTorque(inp, h, gear);
    const Tcap = pt.clutchCapacity(inp.clutch);
    const connected = i !== 0 && Tcap > EPS_TORQUE;
    const parking = inp.parkingBrake;
    const bFL = ch.absBrake(0, ch.brakeTorque(0, inp.brake, parking), abs, h);
    const bFR = ch.absBrake(1, ch.brakeTorque(1, inp.brake, parking), abs, h);
    const bRL = ch.absBrake(2, ch.brakeTorque(2, inp.brake, parking), abs, h);
    const bRR = ch.absBrake(3, ch.brakeTorque(3, inp.brake, parking), abs, h);
    const wL0 = ch.omega[0] as number;
    const wR0 = ch.omega[1] as number;

    let frontDriveEach = 0; // par motor en cada rueda delantera (N·m) para la ruta no bloqueada
    let frontDone = false; // true si el solve bloqueado ya ha avanzado las ruedas delanteras
    let newEngineOmega = s.engineOmega;
    let lockAfter = false;
    let slipDir = 0;

    if (!connected) {
      s.clutchLocked = false;
      s.clutchTorque = 0;
      newEngineOmega = Math.max(0, s.engineOmega + (Te / Je) * h);
    } else {
      let handled = false;
      let slipHint = 0;
      const pinnedEngine = !s.running && s.engineOmega < 1e-6; // motor calado y sin girar
      if (s.clutchLocked || pinnedEngine) {
        const tc = this.solveLocked(i, eta, Je, Te, h, wL0, wR0, s.engineOmega, bFL, bFR);
        const omegaNew = (i * (this.lockedWl + this.lockedWr)) / 2;
        if (Math.abs(tc) <= Tcap && omegaNew >= 0) {
          s.clutchTorque = tc;
          newEngineOmega = omegaNew;
          ch.omega[0] = this.lockedWl;
          ch.omega[1] = this.lockedWr;
          s.clutchLocked = true;
          frontDone = true;
          handled = true;
        } else {
          s.clutchLocked = false;
          slipHint = tc !== 0 ? sign(tc) : 1;
        }
      }
      if (!handled) {
        // Embrague deslizando: ±Tcap en el sentido del deslizamiento (el actual; si es 0, el del par que no pudo transmitir)
        const omegaT = (i * (wL0 + wR0)) / 2;
        slipDir = sign(s.engineOmega - omegaT) || slipHint || 1;
        const tc = slipDir * Tcap;
        s.clutchTorque = tc;
        frontDriveEach = (tc * i * eta) / 2;
        newEngineOmega = Math.max(0, s.engineOmega + ((Te - tc) / Je) * h);
        lockAfter = true;
      }
    }

    // Ruedas: delanteras (si no las resolvió el solve bloqueado) y traseras, por la ruta implícita no lineal
    if (!frontDone) {
      ch.integrateWheel(0, frontDriveEach, bFL, h);
      ch.integrateWheel(1, frontDriveEach, bFR, h);
    }
    ch.integrateWheel(2, 0, bRL, h);
    ch.integrateWheel(3, 0, bRR, h);

    if (lockAfter) {
      const wl = ch.omega[0] as number;
      const wr = ch.omega[1] as number;
      const omegaTNew = (i * (wl + wr)) / 2;
      if (slipDir * (newEngineOmega - omegaTNew) <= 0) {
        // El deslizamiento se anula: acoplamiento inelástico conservando el momento angular reflejado (motor + 2 ruedas)
        // Inercia de las dos ruedas vista desde el eje del motor: ω_rueda = ω_motor / i  ⇒  J = 2·I / i²
        const jWheels = (2 * ch.params.wheelInertia) / (i * i);
        const common = (Je * newEngineOmega + jWheels * omegaTNew) / (Je + jWheels);
        if (common >= 0) {
          const shift = common / i - (wl + wr) / 2;
          ch.omega[0] = wl + shift;
          ch.omega[1] = wr + shift;
          newEngineOmega = common;
          s.clutchLocked = true;
        }
      }
    }

    s.engineOmega = newEngineOmega;
    if (connected && !s.running && newEngineOmega < 2) {
      // Motor calado con marcha puesta: la transmisión puede retener cada rueda delantera con η·|i|·Tcap/2, solo hacia el sentido
      // en que el motor tendría que girar hacia atrás (para i > 0, el retroceso).
      const hold = (eta * Math.abs(i) * Tcap) / 2;
      ch.setTransmissionHold(0, hold, -sign(i));
      ch.setTransmissionHold(1, hold, -sign(i));
    }
    ch.integrateBody(h);
    if (this.world !== null) this.world.resolve(ch, this.footprint, ch.time, this.collisionEvents);
    this.position += ch.u * h;
    s.speed = ch.u;
    s.position = this.position;

    if (s.running && s.engineOmega < eng.stallRpm * RAD_PER_RPM) {
      s.running = false;
      s.idleIntegral = 0;
      pt.emit('ENGINE_STALL');
    }
    s.time += h;
  }

  /**
   * Embrague BLOQUEADO: resuelve a la vez las velocidades de las dos ruedas delanteras (Newton 2×2 con búsqueda en línea)
   * con ω_motor = i·(ωL+ωR)/2. Residuo de cada rueda (Euler implícito, neumático no lineal, freno de Coulomb regularizado):
   *   I(ω − w0)/h + R·Fx(ω) + Tb(ω) − (η·i/2)·Tc = 0,   Tc = Te − (Je/h)·(i·(ωL+ωR)/2 − ω_motor0).
   * El jacobiano es simétrico definido positivo (diagonal I/h + R·dFx/dω + dTb/dω más el término cruzado c = η·i²·Je/(4h)),
   * de modo que Newton con búsqueda en línea converge globalmente. Devuelve Tc y deja las velocidades en `lockedWl/Wr`.
   */
  private solveLocked(i: number, eta: number, Je: number, Te: number, h: number, wL0: number, wR0: number, omegaE0: number, bL: number, bR: number): number {
    const ch = this.chassis;
    const R = ch.params.wheelRadius;
    const a = ch.params.wheelInertia / h;
    const c = (eta * i * i * Je) / (4 * h);
    const tb = (w: number, b: number): number => b * clamp(w / BRAKE_REG, -1, 1);
    const dtb = (w: number, b: number): number => (Math.abs(w) < BRAKE_REG ? b / BRAKE_REG : 0);
    const tcOf = (wl: number, wr: number): number => Te - (Je / h) * ((i * (wl + wr)) / 2 - omegaE0);
    const resL = (wl: number, wr: number): number => a * (wl - wL0) + R * ch.wheelFx(0, wl) + tb(wl, bL) - ((eta * i) / 2) * tcOf(wl, wr);
    const resR = (wl: number, wr: number): number => a * (wr - wR0) + R * ch.wheelFx(1, wr) + tb(wr, bR) - ((eta * i) / 2) * tcOf(wl, wr);

    let wl = wL0;
    let wr = wR0;
    let gl = resL(wl, wr);
    let gr = resR(wl, wr);
    for (let it = 0; it < 40; it++) {
      const kl = (ch.wheelFx(0, wl + DW_EPS) - ch.wheelFx(0, wl - DW_EPS)) / (2 * DW_EPS);
      const kr = (ch.wheelFx(1, wr + DW_EPS) - ch.wheelFx(1, wr - DW_EPS)) / (2 * DW_EPS);
      const j11 = a + Math.max(R * kl, -0.5 * a) + dtb(wl, bL) + c;
      const j22 = a + Math.max(R * kr, -0.5 * a) + dtb(wr, bR) + c;
      const det = j11 * j22 - c * c;
      const dl = -(j22 * gl - c * gr) / det;
      const dr = -(j11 * gr - c * gl) / det;
      if (Math.abs(dl) <= 1e-11 * (1 + Math.abs(wl)) && Math.abs(dr) <= 1e-11 * (1 + Math.abs(wr))) {
        wl += dl;
        wr += dr;
        break;
      }
      const merit = gl * gl + gr * gr;
      let t = 1;
      let nl = wl + dl;
      let nr = wr + dr;
      let ngl = resL(nl, nr);
      let ngr = resR(nl, nr);
      for (let ls = 0; ls < 20 && ngl * ngl + ngr * ngr > (1 - 1e-4 * t) * merit; ls++) {
        t *= 0.5;
        nl = wl + t * dl;
        nr = wr + t * dr;
        ngl = resL(nl, nr);
        ngr = resR(nl, nr);
      }
      wl = nl;
      wr = nr;
      gl = ngl;
      gr = ngr;
    }
    this.lockedWl = wl;
    this.lockedWr = wr;
    this.lockedTc = tcOf(wl, wr);
    return this.lockedTc;
  }
}
