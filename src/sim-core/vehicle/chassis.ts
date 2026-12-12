/**
 * Prototipo S-05 ("modelo propio"): dinámica plana de un turismo con 4 neumáticos, en doble precisión (JS).
 *
 * Estados: pose (x, y, ψ), velocidades en ejes del coche (u adelante, v a la izquierda, r guiñada) y la
 * velocidad angular de cada rueda. Transferencia de cargas cuasi-estática (longitudinal y lateral) con filtro
 * de primer orden; neumático con deslizamiento combinado y sensibilidad a la carga; Ackermann; la rueda se
 * integra de forma IMPLÍCITA (el deslizamiento longitudinal es un sistema rígido a baja velocidad).
 *
 * Incluye (S-05/S-14/Fase 2): pendiente longitudinal y lateral, rozamiento ESTÁTICO de las ruedas retenidas por el freno o por la
 * transmisión, ABS opcional y cabeceo/balanceo del cuerpo (solo visual: no realimenta a la dinámica).
 * NO modela: suspensión vertical con curso de rueda, terreno 3D (el terreno entra como pendientes, ver `terrain.ts`) ni colisiones
 * (están en `../world/collision.ts`). El acoplamiento con el tren motriz está en `coupled.ts` (S-14); aquí la entrada es un par en el
 * eje delantero. Parámetros: docs/modules/vehicle-reference-data.md.
 * Convenio: x adelante, y izquierda, ψ antihorario; ángulo de volante > 0 = a la izquierda.
 */

export interface TireParams {
  /** Adherencia máxima nominal (seco ≈ 0,9). */
  readonly mu: number;
  /** Coeficiente de rigidez longitudinal (F/Fz por unidad de deslizamiento) a la carga nominal. */
  readonly kx: number;
  /** Coeficiente de rigidez lateral (F/Fz por radián) a la carga nominal. */
  readonly ky: number;
  /** Forma de la curva de saturación (≈1,5: el deslizamiento total conserva ~70 % del pico). */
  readonly shapeC: number;
  /** Velocidad de referencia mínima (m/s) que regulariza el deslizamiento a baja velocidad. */
  readonly vLow: number;
  /** Sensibilidad a la carga: mu y rigideces bajan al subir Fz respecto a la nominal. */
  readonly loadSens: number;
}

export interface ChassisParams {
  readonly name: string;
  readonly mass: number;
  /** Distancia del centro de gravedad al eje delantero y al trasero (m). */
  readonly cgToFront: number;
  readonly cgToRear: number;
  readonly trackFront: number;
  readonly trackRear: number;
  readonly cgHeight: number;
  readonly yawInertia: number;
  readonly wheelRadius: number;
  /** Inercia de CADA rueda (kg·m²). */
  readonly wheelInertia: number;
  /** Fracción del momento de balanceo que absorbe el eje delantero. */
  readonly rollFrontFraction: number;
  readonly cdA: number;
  readonly airDensity: number;
  readonly crr: number;
  /** Par de frenado total a pedal 1 (N·m en las ruedas) y reparto delantero. */
  readonly maxBrakeTorque: number;
  readonly brakeFrontFraction: number;
  /** Par del freno de estacionamiento (N·m en las ruedas, total), actúa en las ruedas traseras. */
  readonly parkingBrakeTorque: number;
  /** Constante de tiempo del filtro de transferencia de cargas (s). */
  readonly loadFilterSeconds: number;
  /** Cabeceo (rad) por g de aceleración longitudinal y balanceo (rad) por g lateral, en régimen. SOLO VISUAL. */
  readonly pitchPerG: number;
  readonly rollPerG: number;
  /** Frecuencia natural (Hz) y amortiguamiento relativo de la carrocería para el cabeceo/balanceo visual. */
  readonly bodyNaturalHz: number;
  readonly bodyDamping: number;
  readonly tire: TireParams;
}

export interface ChassisInput {
  /** Ángulo medio de las ruedas delanteras (rad), > 0 a la izquierda. */
  readonly steerAngle: number;
  /** Par motor total en el eje delantero (N·m en las ruedas), se reparte a partes iguales. */
  readonly driveTorque: number;
  /** Pedal de freno 0..1. */
  readonly brake: number;
  /** Freno de estacionamiento (ruedas traseras). */
  readonly parkingBrake?: boolean;
  /** Pendiente de la calzada (rad), > 0 = el coche mira cuesta arriba. Por defecto 0. */
  readonly gradeRad?: number;
  /** Pendiente transversal (rad), > 0 = la calzada sube hacia la izquierda del coche. Por defecto 0. */
  readonly crossGradeRad?: number;
  /** ABS: modula el par de freno de cada rueda para que no bloquee (inactivo por debajo de ~5 km/h). */
  readonly abs?: boolean;
}

const G = 9.80665;
const DW_EPS = 1e-4; // rad/s: paso de la derivada numérica de la fuerza respecto a la velocidad de rueda (solo para Newton)
/** Velocidad (m/s) bajo la cual puede aplicarse el rozamiento estático de las ruedas retenidas por el freno o la transmisión. */
const V_STICK = 0.05;
/** Una rueda está retenida si su velocidad periférica es menor que esto (m/s). */
const W_HELD = 0.01;
/** ABS: velocidad mínima del coche (m/s) para actuar; deslizamientos de liberación/reaplicación; velocidades de variación (1/s). */
const ABS_MIN_SPEED = 1.5;
const ABS_RELEASE_SLIP = 0.15;
const ABS_APPLY_SLIP = 0.09;
const ABS_RELEASE_RATE = 40;
const ABS_APPLY_RATE = 12;

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** Ángulos de las ruedas izquierda y derecha para un ángulo medio `delta` (geometría de Ackermann). */
export function ackermann(delta: number, wheelbase: number, trackFront: number): readonly [left: number, right: number] {
  const t = Math.tan(delta);
  if (Math.abs(t) < 1e-9) return [delta, delta];
  const radius = wheelbase / t; // con signo: > 0 el centro de giro queda a la izquierda
  return [Math.atan(wheelbase / (radius - trackFront / 2)), Math.atan(wheelbase / (radius + trackFront / 2))];
}

interface TireOut {
  fx: number;
  fy: number;
}

/**
 * Fuerza de un neumático a partir de la velocidad de deslizamiento longitudinal `sx` (= ω·R − vx) y la velocidad
 * lateral del contacto `vyw` (ejes de la rueda). Deslizamiento combinado: la fuerza sigue la dirección del vector de
 * deslizamiento con magnitud saturada ("círculo de fricción" isótropo con rigideces distintas).
 */
function tireForce(p: TireParams, fzNominal: number, sx: number, vxw: number, vyw: number, fz: number, out: TireOut): void {
  if (fz <= 0) {
    out.fx = 0;
    out.fy = 0;
    return;
  }
  const ls = clamp(1 - p.loadSens * (fz / fzNominal - 1), 0.6, 1.3);
  const mu = p.mu * ls;
  const vref = Math.max(Math.abs(vxw), p.vLow);
  const lx = p.kx * ls * (sx / vref);
  const ly = p.ky * ls * (-vyw / vref);
  const lin = Math.hypot(lx, ly);
  if (lin < 1e-12) {
    out.fx = 0;
    out.fy = 0;
    return;
  }
  const mag = mu * fz * Math.sin(p.shapeC * Math.atan(lin / mu / p.shapeC));
  out.fx = (mag * lx) / lin;
  out.fy = (mag * ly) / lin;
}

export class PlanarVehicle {
  readonly params: ChassisParams;
  x = 0;
  y = 0;
  psi = 0;
  u = 0;
  v = 0;
  r = 0;
  time = 0;
  /** Velocidad angular de cada rueda (FL, FR, RL, RR) en rad/s. */
  readonly omega = new Float64Array(4);
  /** Aceleraciones filtradas del centro de gravedad en ejes del coche (m/s²). */
  axFiltered = 0;
  ayFiltered = 0;
  // Telemetría del último subpaso
  readonly fz = new Float64Array(4);
  readonly fxWheel = new Float64Array(4);
  readonly fyWheel = new Float64Array(4);
  readonly slipRatio = new Float64Array(4);

  private readonly wx: Float64Array;
  private readonly wy: Float64Array;
  private readonly fzNominal: number;
  private readonly tmp: TireOut = { fx: 0, fy: 0 };
  private readonly steerBuf = new Float64Array(4);
  /** Velocidad del contacto en ejes de la rueda (longitudinal y lateral) del último `evaluate`. */
  private readonly vxw = new Float64Array(4);
  private readonly vyw = new Float64Array(4);
  private gradeNow = 0;
  /** Par de freno aplicado a cada rueda en el último subpaso (N·m). */
  private readonly brakeNow = new Float64Array(4);
  /** Verdadero si el último subpaso mantuvo el coche parado por rozamiento estático de las ruedas retenidas. */
  stuck = false;
  /** Verdadero si además se retuvo el movimiento lateral y la guiñada (solo con el coche retenido en longitudinal). */
  stuckLateral = false;
  /** Cabeceo (> 0 = morro arriba) y balanceo (> 0 = el cuerpo se inclina hacia la derecha), en rad. SOLO VISUALES. */
  pitch = 0;
  roll = 0;
  private pitchRate = 0;
  private rollRate = 0;
  /** Aceleraciones del último subpaso en ejes del coche (m/s²), para el G-meter. */
  ax = 0;
  ay = 0;
  /** Verdadero si el ABS moduló algún freno en el último subpaso. */
  absActive = false;
  private crossNow = 0;
  private readonly absFactor = new Float64Array(4).fill(1);
  /** Par que puede retener la transmisión en cada rueda (N·m) y el sentido de giro de la rueda que BLOQUEA (±1). */
  private readonly holdUni = new Float64Array(4);
  private readonly holdUniDir = new Float64Array(4);
  private readonly fxBw = new Float64Array(4);

  constructor(params: ChassisParams) {
    this.params = params;
    const { cgToFront: a, cgToRear: b, trackFront: tf, trackRear: tr } = params;
    this.wx = Float64Array.of(a, a, -b, -b);
    this.wy = Float64Array.of(tf / 2, -tf / 2, tr / 2, -tr / 2);
    this.fzNominal = (params.mass * G) / 4;
  }

  /** Coloca el coche rodando a `speed` m/s en línea recta (ruedas sincronizadas con el suelo). */
  setRolling(speed: number): void {
    this.u = speed;
    this.v = 0;
    this.r = 0;
    this.omega.fill(speed / this.params.wheelRadius);
  }

  get speedKmh(): number {
    return Math.hypot(this.u, this.v) * 3.6;
  }

  /** Energía cinética de traslación y guiñada (J), útil para pruebas de energía. */
  get kineticEnergy(): number {
    const p = this.params;
    return 0.5 * p.mass * (this.u * this.u + this.v * this.v) + 0.5 * p.yawInertia * this.r * this.r;
  }

  step(input: ChassisInput, dt: number, substeps = 4): void {
    const h = dt / substeps;
    for (let k = 0; k < substeps; k++) this.substep(input, h);
  }

  private substep(input: ChassisInput, h: number): void {
    this.evaluate(input.steerAngle, input.gradeRad ?? 0, h, input.crossGradeRad ?? 0);
    const parking = input.parkingBrake === true;
    const abs = input.abs === true;
    for (let i = 0; i < 4; i++) {
      this.integrateWheel(i, i < 2 ? input.driveTorque / 2 : 0, this.absBrake(i, this.brakeTorque(i, input.brake, parking), abs, h), h);
    }
    this.integrateBody(h);
  }

  /**
   * ABS por rueda: con el coche a más de ~5 km/h y la rueda deslizando más del 15 %, suelta el freno (rápido) y lo reaplica
   * (más lento) cuando el deslizamiento baja del 9 %. Devuelve el par de freno modulado. Va entre `evaluate` e `integrateWheel`.
   */
  absBrake(i: number, demanded: number, enabled: boolean, h: number): number {
    const vx = this.vxw[i] as number;
    if (!enabled || demanded <= 0 || vx < ABS_MIN_SPEED) {
      this.absFactor[i] = 1;
      return demanded;
    }
    const slip = ((this.omega[i] as number) * this.params.wheelRadius - vx) / vx;
    let f = this.absFactor[i] as number;
    if (slip < -ABS_RELEASE_SLIP) f = Math.max(0, f - ABS_RELEASE_RATE * h);
    else if (slip > -ABS_APPLY_SLIP) f = Math.min(1, f + ABS_APPLY_RATE * h);
    this.absFactor[i] = f;
    if (f < 0.999) this.absActive = true;
    return demanded * f;
  }

  /**
   * La transmisión retiene la rueda `i` (motor calado y marcha puesta): par máximo que puede sostener (N·m) y sentido de giro
   * de la rueda que queda BLOQUEADO (el motor no gira hacia atrás). Se declara en cada subpaso, después de `evaluate`.
   */
  setTransmissionHold(i: number, torque: number, blockedDir: number): void {
    this.holdUni[i] = torque;
    this.holdUniDir[i] = blockedDir;
  }

  /** Par de frenado (N·m ≥ 0) de la rueda `i` para un pedal 0..1 y el freno de estacionamiento. */
  brakeTorque(i: number, pedal: number, parking: boolean): number {
    const p = this.params;
    const total = clamp(pedal, 0, 1) * p.maxBrakeTorque;
    if (i < 2) return (total * p.brakeFrontFraction) / 2;
    return (total * (1 - p.brakeFrontFraction)) / 2 + (parking ? p.parkingBrakeTorque / 2 : 0);
  }

  /**
   * FASE 1 de un subpaso: ángulos de dirección, cargas verticales y velocidad del contacto de cada rueda, todo al estado
   * actual. No modifica el estado. Las fuerzas de neumático que recibe el cuerpo se calculan en `integrateBody` con la
   * velocidad de rueda YA actualizada: así la rueda y el cuerpo intercambian exactamente la misma fuerza (si el cuerpo
   * usara la ω anterior, la regla implícita de la rueda crearía una resistencia espuria ∝ h).
   */
  evaluate(steerAngle: number, gradeRad: number, h: number, crossGradeRad = 0): void {
    void h;
    const p = this.params;
    const L = p.cgToFront + p.cgToRear;
    const [dL, dR] = ackermann(steerAngle, L, p.trackFront);
    const steer = this.steerBuf;
    steer[0] = dL;
    steer[1] = dR;
    this.gradeNow = gradeRad;
    this.crossNow = crossGradeRad;
    this.holdUni.fill(0);
    this.holdUniDir.fill(0);
    this.absActive = false;
    const cosG = Math.cos(gradeRad) * Math.cos(crossGradeRad);
    const sinG = Math.sin(gradeRad);
    const sinC = Math.sin(crossGradeRad);

    // --- Cargas verticales (transferencia longitudinal y lateral, con filtro; la pendiente desplaza el peso al eje de abajo) ---
    const m = p.mass;
    const axLoad = this.axFiltered + G * sinG;
    const fzF = (m * G * cosG * p.cgToRear) / L - (m * axLoad * p.cgHeight) / L;
    const fzR = (m * G * cosG * p.cgToFront) / L + (m * axLoad * p.cgHeight) / L;
    const ayLoad = this.ayFiltered + G * sinC; // la pendiente transversal carga las ruedas de abajo como una curva
    const dF = (p.rollFrontFraction * m * ayLoad * p.cgHeight) / p.trackFront;
    const dRr = ((1 - p.rollFrontFraction) * m * ayLoad * p.cgHeight) / p.trackRear;
    this.fz[0] = Math.max(0, fzF / 2 - dF);
    this.fz[1] = Math.max(0, fzF / 2 + dF);
    this.fz[2] = Math.max(0, fzR / 2 - dRr);
    this.fz[3] = Math.max(0, fzR / 2 + dRr);

    // --- Velocidad del contacto en ejes de la rueda ---
    for (let i = 0; i < 4; i++) {
      const vxb = this.u - this.r * (this.wy[i] as number);
      const vyb = this.v + this.r * (this.wx[i] as number);
      const d = steer[i] as number;
      this.vxw[i] = vxb * Math.cos(d) + vyb * Math.sin(d);
      this.vyw[i] = -vxb * Math.sin(d) + vyb * Math.cos(d);
    }
  }

  /** Fx (N) que daría la rueda `i` si girase a `omega`, con el estado del cuerpo del último `evaluate`. */
  wheelFx(i: number, omega: number): number {
    const p = this.params;
    const vxw = this.vxw[i] as number;
    tireForce(p.tire, this.fzNominal, omega * p.wheelRadius - vxw, vxw, this.vyw[i] as number, this.fz[i] as number, this.tmp);
    return this.tmp.fx;
  }

  /**
   * Cota (N·m) del par que puede ejercer el neumático de la rueda `i`: la fuerza nunca supera el pico μ·Fz·sensibilidad
   * a la carga (≤ 1,3), con un margen. Sirve para acotar la raíz de la ecuación implícita de la rueda.
   */
  wheelTorqueBound(i: number): number {
    const p = this.params;
    return p.wheelRadius * p.tire.mu * 1.35 * (this.fz[i] as number);
  }

  /**
   * Resuelve la ecuación IMPLÍCITA no lineal de la rueda `i`:  I·(ω − w0)/h + R·Fx(ω) = rhs  (rhs = par motor ± freno).
   * El primer miembro crece con ω (la inercia domina la pendiente negativa posterior al pico), luego la raíz es única y
   * está acotada. Un solo paso de Newton con la derivada inicial NO basta: con la rueda saturada la derivada es ≈ 0 y el
   * paso se pasa de largo la estrecha zona lineal (±0,1 m/s), entrando en un ciclo límite de periodo 2 (S-14).
   * Newton con intervalo de seguridad (se biseca si el paso sale del intervalo).
   */
  solveWheel(i: number, w0: number, rhs: number, h: number): number {
    const p = this.params;
    const R = p.wheelRadius;
    const a = p.wheelInertia / h;
    const bound = this.wheelTorqueBound(i);
    let lo = w0 + (rhs - bound) / a;
    let hi = w0 + (rhs + bound) / a;
    let w = Math.min(Math.max(w0, lo), hi);
    for (let it = 0; it < 40; it++) {
      const g = a * (w - w0) + R * this.wheelFx(i, w) - rhs;
      if (g === 0) return w;
      if (g > 0) hi = w;
      else lo = w;
      const slope = (this.wheelFx(i, w + DW_EPS) - this.wheelFx(i, w - DW_EPS)) / (2 * DW_EPS);
      const step = g / Math.max(a + R * slope, 0.5 * a);
      if (Math.abs(step) <= 1e-11 * (1 + Math.abs(w))) return w - step; // convergido (antes de la guarda: el paso puede caer bajo el ulp)
      let next = w - step;
      if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
      w = next;
    }
    return w;
  }

  /**
   * FASE 2 (por rueda): integra la velocidad de la rueda `i` con el neumático NO LINEAL implícito y el freno de Coulomb
   * DENTRO de la ecuación (aplicarlo después como un decremento falsea el equilibrio: el par de neumático sale inflado
   * en 1 + R·k·h/I). `drive` = par motor en la rueda (N·m); `brake` ≥ 0 = par de freno máximo (N·m): detiene la rueda si
   * puede (rozamiento estático) y, si no, la frena con ese par. S-14: docs/research/S14_DRIVETRAIN_COUPLING.md.
   */
  integrateWheel(i: number, drive: number, brake: number, h: number): void {
    const p = this.params;
    const w0 = this.omega[i] as number;
    this.brakeNow[i] = brake;
    if (brake <= 0) {
      this.omega[i] = this.solveWheel(i, w0, drive, h);
      return;
    }
    // g0(ω) = I(ω − w0)/h + R·Fx(ω) − drive;  con freno:  g0(ω) + B·sgn(ω) = 0
    const g00 = (-p.wheelInertia / h) * w0 + p.wheelRadius * this.wheelFx(i, 0) - drive;
    if (Math.abs(g00) <= brake) {
      this.omega[i] = 0; // el freno retiene la rueda (o la para)
      return;
    }
    this.omega[i] = this.solveWheel(i, w0, drive + (g00 > 0 ? brake : -brake), h);
  }

  /**
   * FASE 3: fuerzas de neumático con la ω ya actualizada (las mismas que ha usado cada rueda), resistencias, pendiente
   * (longitudinal y transversal) y rozamiento estático; velocidades del cuerpo en ejes del coche y pose (Euler
   * semi-implícito), cabeceo/balanceo visuales y filtros de carga. Avanza el tiempo.
   */
  integrateBody(h: number): void {
    const p = this.params;
    const R = p.wheelRadius;
    const m = p.mass;
    const cosG = Math.cos(this.gradeNow) * Math.cos(this.crossNow);
    const sinG = Math.sin(this.gradeNow);
    const sinC = Math.sin(this.crossNow);
    let fxBody = 0;
    let fyBody = 0;
    let mz = 0;
    const o = this.tmp;
    for (let i = 0; i < 4; i++) {
      const vxw = this.vxw[i] as number;
      const sx = (this.omega[i] as number) * R - vxw;
      tireForce(p.tire, this.fzNominal, sx, vxw, this.vyw[i] as number, this.fz[i] as number, o);
      this.fxWheel[i] = o.fx;
      this.fyWheel[i] = o.fy;
      this.slipRatio[i] = sx / Math.max(Math.abs(vxw), p.tire.vLow);
      const d = this.steerBuf[i] as number;
      const c = Math.cos(d);
      const s = Math.sin(d);
      const fxB = o.fx * c - o.fy * s;
      const fyB = o.fx * s + o.fy * c;
      this.fxBw[i] = fxB;
      fxBody += fxB;
      fyBody += fyB;
      mz += (this.wx[i] as number) * fyB - (this.wy[i] as number) * fxB;
    }
    const drag = 0.5 * p.airDensity * p.cdA * this.u * Math.abs(this.u);
    const rolling = p.crr * m * G * cosG * Math.tanh(this.u / 0.2);
    let ax = (fxBody - drag - rolling - m * G * sinG) / m;
    let ay = fyBody / m - G * sinC; // calzada que sube a la izquierda: la gravedad empuja a la derecha
    const axTyre = fxBody / m; // para el cabeceo visual (la pendiente ya está en la fuerza de neumático)
    const ayTyre = fyBody / m;

    // Rozamiento ESTÁTICO. El neumático por deslizamiento no tiene adherencia estática: un coche parado en cuesta "repta" (≈ 2,8 cm/s
    // en un 10 % con solo el freno de mano). Si el coche casi está parado y la fuerza que habría que sostener cabe en lo que pueden
    // aguantar las ruedas retenidas, se fija u = 0. Retenida = periférica < W_HELD y (freno aplicado o transmisión reteniendo).
    // Capacidad de una rueda = min(μ·Fz, par de retención/R). El freno retiene en ambos sentidos; la transmisión, solo en el
    // sentido en que el motor tendría que girar hacia atrás. Las ruedas no retenidas siguen aportando su fuerza por deslizamiento.
    this.stuck = false;
    this.stuckLateral = false;
    if (Math.abs(this.u) < V_STICK) {
      const evalHold = (useTransmission: boolean): { capacity: number; fOther: number } => {
        let capacity = 0;
        let fOther = -m * G * sinG;
        for (let i = 0; i < 4; i++) {
          const held = Math.abs((this.omega[i] as number) * R) < W_HELD;
          const brake = held ? (this.brakeNow[i] as number) : 0;
          const trans = held && useTransmission ? (this.holdUni[i] as number) : 0;
          if (brake + trans > 0) capacity += Math.min(p.tire.mu * (this.fz[i] as number), (brake + trans) / R);
          else fOther += this.fxBw[i] as number;
        }
        return { capacity, fOther };
      };
      let hold = evalHold(true);
      let blockedDir = 0;
      for (let i = 0; i < 4; i++) if ((this.holdUni[i] as number) > 0) blockedDir = this.holdUniDir[i] as number;
      if (blockedDir !== 0 && sign(hold.fOther) !== blockedDir) hold = evalHold(false); // la transmisión solo frena en un sentido
      if (hold.capacity > 0 && Math.abs(hold.fOther) <= hold.capacity) {
        this.stuck = true;
        ax = 0;
        this.u = 0;
        // Con el coche retenido, los cuatro neumáticos también sostienen lo lateral (pendiente transversal) si caben.
        let capLat = 0;
        for (let i = 0; i < 4; i++) capLat += 0.9 * p.tire.mu * (this.fz[i] as number);
        if (Math.abs(this.v) < V_STICK && Math.abs(this.r) < 0.05 && Math.abs(m * G * sinC) <= capLat) {
          this.stuckLateral = true;
          ay = 0;
          this.v = 0;
          this.r = 0;
        }
      }
    }

    if (!this.stuck) this.u += (ax + this.v * this.r) * h;
    if (!this.stuckLateral) {
      this.v += (ay - this.u * this.r) * h;
      this.r += (mz / p.yawInertia) * h;
    }
    const cp = Math.cos(this.psi);
    const sp = Math.sin(this.psi);
    this.x += (this.u * cp - this.v * sp) * h;
    this.y += (this.u * sp + this.v * cp) * h;
    this.psi += this.r * h;

    // Cabeceo y balanceo VISUALES: oscilador de segundo orden hacia el valor de régimen (Euler semi-implícito; no realimenta).
    const wn = 2 * Math.PI * p.bodyNaturalHz;
    const pitchEq = (p.pitchPerG * axTyre) / G;
    const rollEq = (p.rollPerG * ayTyre) / G;
    this.pitchRate += (wn * wn * (pitchEq - this.pitch) - 2 * p.bodyDamping * wn * this.pitchRate) * h;
    this.pitch += this.pitchRate * h;
    this.rollRate += (wn * wn * (rollEq - this.roll) - 2 * p.bodyDamping * wn * this.rollRate) * h;
    this.roll += this.rollRate * h;

    this.ax = ax;
    this.ay = ay;
    const alpha = 1 - Math.exp(-h / p.loadFilterSeconds);
    this.axFiltered += (ax - this.axFiltered) * alpha;
    this.ayFiltered += (ay - this.ayFiltered) * alpha;
    this.time += h;
  }
}

/**
 * SEAT Ibiza 1.0 MPI 80 CV. Cotas de ficha (km77.com, 04/12/2026): batalla 2564 mm, vías 1525/1505 mm, 1110 kg con conductor,
 * neumáticos 185/65 R15, tracción delantera, estabilizadora solo delante, frenos delanteros de disco y traseros de tambor.
 * ESTIMACIONES (🔴): reparto de pesos 61/39, altura del CG, inercia de guiñada, inercia de rueda, reparto de balanceo, neumático.
 */
export const IBIZA_CHASSIS: ChassisParams = {
  name: 'SEAT Ibiza 1.0 MPI 80 CV (chasis estimado)',
  mass: 1110,
  cgToFront: 2.564 * (1 - 0.61),
  cgToRear: 2.564 * 0.61,
  trackFront: 1.525,
  trackRear: 1.505,
  cgHeight: 0.52,
  yawInertia: 1650,
  wheelRadius: 0.31,
  wheelInertia: 0.8,
  rollFrontFraction: 0.62,
  cdA: 0.7029,
  airDensity: 1.2,
  crr: 0.011,
  maxBrakeTorque: 3000,
  brakeFrontFraction: 0.8,
  parkingBrakeTorque: 1000,
  loadFilterSeconds: 0.08,
  pitchPerG: 0.035,
  rollPerG: 0.07,
  bodyNaturalHz: 1.3,
  bodyDamping: 0.45,
  tire: { mu: 0.9, kx: 17, ky: 12, shapeC: 1.5, vLow: 2, loadSens: 0.12 },
};
