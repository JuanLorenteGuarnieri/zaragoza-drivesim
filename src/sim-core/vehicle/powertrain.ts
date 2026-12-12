import type { PowertrainParams, TorqueCurve } from './params.ts';

/**
 * Prototipo S-06: tren motriz longitudinal de un coche manual (docs/modules/vehicle-physics.md §2).
 *
 * Qué modela: motor (par, arrastre, ralentí, limitador, calado, arranque), embrague con punto de
 * fricción y estados bloqueado/deslizando, caja de cambios, y la dinámica longitudinal del vehículo
 * (rodadura, aerodinámica, pendiente, freno de servicio y de estacionamiento).
 * Qué NO modela todavía: deslizamiento de neumáticos, transferencia de masas, dirección ni
 * suspensión (S-05 / Fase 2). Sin DOM ni dependencias: ejecutable en Worker, hilo principal y Node.
 *
 * Convenio: velocidad > 0 = avance; `gradeRad` > 0 = el coche mira cuesta arriba.
 */

export const RPM_PER_RAD = 30 / Math.PI;
export const RAD_PER_RPM = Math.PI / 30;
const G = 9.80665;
const EPS_TORQUE = 1e-6;
/** Por debajo de esta velocidad (m/s) se evalúa rozamiento estático. */
const V_EPS = 0.01;

export interface PowertrainInput {
  /** 0..1 */ readonly throttle: number;
  /** 0..1, 1 = pedal pisado a fondo */ readonly clutch: number;
  /** 0..1 */ readonly brake: number;
  readonly parkingBrake: boolean;
  /** -1 = marcha atrás, 0 = punto muerto, 1..N */ readonly gear: number;
  readonly starter: boolean;
  readonly gradeRad: number;
  /** Ayuda de arranque de la centralita (por defecto activa). */
  readonly takeOffAssist?: boolean;
}

export type PowertrainEventType = 'ENGINE_STALL' | 'ENGINE_START' | 'REV_LIMIT';
export interface PowertrainEvent {
  readonly type: PowertrainEventType;
  readonly t: number;
}

export interface PowertrainState {
  time: number;
  /** rad/s, siempre ≥ 0 */ engineOmega: number;
  running: boolean;
  /** m/s a lo largo de la calzada */ speed: number;
  /** m recorridos a lo largo de la calzada (negativo = retroceso) */ position: number;
  clutchLocked: boolean;
  /** Par transmitido por el embrague en el último subpaso (N·m) */ clutchTorque: number;
  idleIntegral: number;
  /** Régimen del subpaso anterior (rad/s), para el término derivativo del ralentí. */
  lastOmega: number;
  /** 0..1: la ayuda de arranque está activa mientras el embrague desliza y se retira al acoplar. */
  idleAssist: number;
  starterTime: number;
  gear: number;
  revLimiting: boolean;
}

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);
const smoothstep = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Interpolación lineal en una tabla (x creciente). Fuera de rango se satura. */
export function interpolateCurve(curve: TorqueCurve, x: number): number {
  const first = curve[0];
  const last = curve[curve.length - 1];
  if (first === undefined || last === undefined) return 0;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let k = 1; k < curve.length; k++) {
    const a = curve[k - 1];
    const b = curve[k];
    if (a === undefined || b === undefined) continue;
    if (x <= b[0]) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return last[1];
}

export class Powertrain {
  readonly params: PowertrainParams;
  readonly state: PowertrainState;
  private events: PowertrainEvent[] = [];

  constructor(params: PowertrainParams, initial: Partial<PowertrainState> = {}) {
    this.params = params;
    this.state = {
      time: 0,
      engineOmega: params.engine.idleRpm * RAD_PER_RPM,
      running: true,
      speed: 0,
      position: 0,
      clutchLocked: false,
      clutchTorque: 0,
      idleIntegral: 0,
      lastOmega: params.engine.idleRpm * RAD_PER_RPM,
      idleAssist: 0,
      starterTime: 0,
      gear: 0,
      revLimiting: false,
      ...initial,
    };
  }

  get rpm(): number {
    return this.state.engineOmega * RPM_PER_RAD;
  }
  get speedKmh(): number {
    return this.state.speed * 3.6;
  }

  /** Devuelve y vacía los eventos acumulados desde la última llamada. */
  drainEvents(): PowertrainEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Relación total (caja × final), con signo; 0 en punto muerto. */
  overallRatio(gear: number): number {
    const { ratios, reverse, finalDrive } = this.params.gearbox;
    if (gear === 0) return 0;
    if (gear === -1) return -reverse * finalDrive;
    const r = ratios[gear - 1];
    return r === undefined ? 0 : r * finalDrive;
  }

  /** Avanza `dt` segundos con `substeps` subpasos internos (el sistema motor-embrague es rígido). */
  step(input: PowertrainInput, dt: number, substeps = 4): void {
    const h = dt / substeps;
    for (let k = 0; k < substeps; k++) this.substep(input, h);
  }

  /** @internal usado también por `CoupledVehicle` (S-14). */
  emit(type: PowertrainEventType): void {
    this.events.push({ type, t: this.state.time });
  }

  /** Par máximo transmisible (N·m) para una posición de pedal; @internal usado también por `CoupledVehicle` (S-14). */
  clutchCapacity(clutchPedal: number): number {
    const { maxTorque, touchPoint, fullPoint } = this.params.clutch;
    const engagement = 1 - clamp(clutchPedal, 0, 1);
    return maxTorque * smoothstep((engagement - touchPoint) / (fullPoint - touchPoint));
  }

  /** Par neto del motor (incluye ralentí, limitador, arranque y arrastre). Actualiza el estado del ralentí/arranque. @internal usado también por `CoupledVehicle` (S-14). */
  engineTorque(inp: PowertrainInput, h: number, gear: number): number {
    const e = this.params.engine;
    const s = this.state;
    const omega = Math.max(s.engineOmega, 0);
    const drag = e.dragC0 * Math.tanh(omega / 5) + e.dragC1 * omega;

    if (!s.running) {
      const disconnected = gear === 0 || inp.clutch > 0.8;
      const canStart = inp.starter && disconnected;
      if (canStart) {
        s.starterTime += h;
        if (s.starterTime >= e.starterTime) {
          s.running = true;
          s.starterTime = 0;
          s.idleIntegral = 0;
          s.engineOmega = Math.max(s.engineOmega, 0.9 * e.idleRpm * RAD_PER_RPM);
          s.lastOmega = s.engineOmega;
          s.idleAssist = 0;
          this.emit('ENGINE_START');
        }
      } else {
        s.starterTime = 0;
      }
      return -drag + (canStart && omega < e.starterRpm * RAD_PER_RPM ? e.starterTorque : 0);
    }

    // Control de ralentí de la centralita:
    //  · objetivo = ralentí + "ayuda de arranque" (sube al soltar el pedal con marcha puesta);
    //  · aire base (alimentación directa) que equilibra el arrastre del motor en ese objetivo;
    //  · PI para recortar el error y término derivativo que reacciona a una caída rápida de régimen.
    const pedalReleased = 1 - clamp(inp.clutch, 0, 1);
    const slipping = gear !== 0 && !s.clutchLocked;
    s.idleAssist = slipping ? Math.min(1, s.idleAssist + 20 * h) : Math.max(0, s.idleAssist - 0.8 * h);
    const assistOn = inp.takeOffAssist !== false;
    const idleOmega = (e.idleRpm + (gear !== 0 && assistOn ? e.idleBoostRpm * pedalReleased * s.idleAssist : 0)) * RAD_PER_RPM;
    const err = idleOmega - omega;
    const targetRpm = idleOmega * RPM_PER_RAD;
    const dragAtTarget = e.dragC0 * Math.tanh(idleOmega / 5) + e.dragC1 * idleOmega;
    const baseThrottle = dragAtTarget / (interpolateCurve(e.torqueCurve, targetRpm) + dragAtTarget);
    s.idleIntegral = clamp(s.idleIntegral + err * h, -0.15 / e.idleKi, e.idleMaxThrottle / e.idleKi);
    const fallRate = Math.max(0, (s.lastOmega - omega) / h); // rad/s², solo cuando el régimen cae
    s.lastOmega = omega;
    const idleCmd = clamp(baseThrottle + e.idleKp * err + e.idleKi * s.idleIntegral + e.idleKd * fallRate, 0, e.idleMaxThrottle);
    const thr = Math.max(clamp(inp.throttle, 0, 1), idleCmd);

    const limiter = e.limiterRpm * RAD_PER_RPM;
    if (omega > limiter) {
      if (!s.revLimiting) {
        s.revLimiting = true;
        this.emit('REV_LIMIT');
      }
      return -drag;
    }
    if (omega < limiter * 0.97) s.revLimiting = false;

    return thr * interpolateCurve(e.torqueCurve, omega * RPM_PER_RAD) - (1 - thr) * drag;
  }

  private substep(rawInput: PowertrainInput, h: number): void {
    const { engine, gearbox, vehicle } = this.params;
    const s = this.state;
    const inp = rawInput;
    const gear = Math.trunc(inp.gear);
    if (gear !== s.gear) {
      s.gear = gear;
      s.clutchLocked = false; // al cambiar de marcha se vuelve a resolver el acoplamiento
    }

    const i = this.overallRatio(gear);
    const r = vehicle.wheelRadius;
    const eta = gearbox.efficiency;
    const Je = engine.inertia;
    const mEff = vehicle.mass + vehicle.wheelInertia / (r * r);
    const normal = vehicle.mass * G * Math.cos(inp.gradeRad);
    const fGrade = vehicle.mass * G * Math.sin(inp.gradeRad);
    const v = s.speed;
    const fAero = 0.5 * vehicle.airDensity * vehicle.cdA * v * Math.abs(v);
    const fricMax =
      vehicle.crr * normal +
      clamp(inp.brake, 0, 1) * vehicle.mu * normal +
      (inp.parkingBrake ? vehicle.parkingBrakeFraction * normal : 0);

    const Te = this.engineTorque(inp, h, gear);
    const Tcap = this.clutchCapacity(inp.clutch);
    const omegaT = (v * i) / r;
    const connected = i !== 0 && Tcap > EPS_TORQUE;

    let slipHint = 0;

    if (!connected) {
      // Embrague abierto o punto muerto: motor y vehículo independientes.
      s.clutchLocked = false;
      s.clutchTorque = 0;
      s.engineOmega = Math.max(0, s.engineOmega + (Te / Je) * h);
      this.moveVehicle(this.freeSpeed(0, fAero, fGrade, fricMax, mEff, h), h);
    } else {
      let handled = false;

      if (s.clutchLocked) {
        // Solución acoplada: ωmotor = ωcaja.
        const den = mEff + (Je * eta * i * i) / (r * r);
        const driveNF = (Te * i * eta) / r - fAero - fGrade;
        const stationary = Math.abs(v) <= V_EPS;
        let aL: number;
        if (stationary && Math.abs(driveNF) <= fricMax) {
          aL = 0;
        } else {
          const dir = stationary ? sign(driveNF) : sign(v);
          aL = (driveNF - dir * fricMax) / den;
        }
        const Tc = Te - (Je * aL * i) / r;
        let vNew = v + aL * h;
        if (v * vNew < 0 && Math.abs(driveNF) <= fricMax) vNew = 0; // el rozamiento no invierte el movimiento
        const omegaNew = (vNew * i) / r;

        if (Math.abs(Tc) <= Tcap && omegaNew >= 0) {
          s.clutchTorque = Tc;
          s.engineOmega = omegaNew;
          this.moveVehicle(vNew, h);
          handled = true;
        } else {
          s.clutchLocked = false;
          slipHint = Tc !== 0 ? sign(Tc) : 1;
        }
      }

      if (!handled) {
        // Embrague deslizando: par de fricción cinética ±Tcap en el sentido del deslizamiento.
        // Sentido del deslizamiento: el actual; si es 0 (venimos de bloqueado), el del par que no se pudo transmitir.
        const dir = sign(s.engineOmega - omegaT) || slipHint || 1;
        const Tc = dir * Tcap;
        const Fd = (Tc * i * eta) / r;
        const vNew = this.freeSpeed(Fd, fAero, fGrade, fricMax, mEff, h);
        const omegaE = Math.max(0, s.engineOmega + ((Te - Tc) / Je) * h);
        const omegaTNew = (vNew * i) / r;
        s.clutchTorque = Tc;

        if (dir * (omegaE - omegaTNew) <= 0) {
          // El deslizamiento se anula: acoplamiento inelástico conservando el momento angular reflejado.
          const Jv = (mEff * r * r) / (i * i);
          const common = (Je * omegaE + Jv * omegaTNew) / (Je + Jv);
          if (common >= 0) {
            s.engineOmega = common;
            this.moveVehicle((common * r) / i, h);
            s.clutchLocked = true;
          } else {
            s.engineOmega = omegaE;
            this.moveVehicle(vNew, h);
          }
        } else {
          s.engineOmega = omegaE;
          this.moveVehicle(vNew, h);
        }
      }
    }

    if (s.running && s.engineOmega < engine.stallRpm * RAD_PER_RPM) {
      s.running = false;
      s.idleIntegral = 0;
      this.emit('ENGINE_STALL');
    }
    s.time += h;
  }

  /** Velocidad tras un subpaso con fuerza de accionamiento `Fd` en ruedas y rozamiento estático/cinético. */
  private freeSpeed(Fd: number, fAero: number, fGrade: number, fricMax: number, mEff: number, h: number): number {
    const v = this.state.speed;
    const fnf = Fd - fAero - fGrade;
    if (Math.abs(v) <= V_EPS) {
      if (Math.abs(fnf) <= fricMax) return 0;
      return v + ((fnf - sign(fnf) * fricMax) / mEff) * h;
    }
    const vNew = v + ((fnf - sign(v) * fricMax) / mEff) * h;
    return v * vNew < 0 && Math.abs(fnf) <= fricMax ? 0 : vNew;
  }

  private moveVehicle(vNew: number, h: number): void {
    this.state.speed = vNew;
    this.state.position += vNew * h;
  }
}
