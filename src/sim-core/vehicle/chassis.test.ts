import { describe, expect, it } from 'vitest';
import { ackermann, IBIZA_CHASSIS, PlanarVehicle } from './chassis.ts';
import type { ChassisInput } from './chassis.ts';

const G = 9.80665;
const P = IBIZA_CHASSIS;
const L = P.cgToFront + P.cgToRear;

/** Control de velocidad PI sobre el par motor (con límite de potencia de 59 kW para ser realista). */
function speedHold(target: number): (v: PlanarVehicle, dt: number) => number {
  let integ = 0;
  return (v, dt) => {
    const err = target - v.u;
    integ += err * dt;
    const cmd = Math.max(-1500, Math.min(1800, 500 * err + 400 * integ));
    const omega = Math.max(10, ((v.omega[0] as number) + (v.omega[1] as number)) / 2);
    return Math.min(cmd, 59000 / omega);
  };
}

function steadyTurn(speed: number, delta: number, hz = 120, seconds = 10): PlanarVehicle {
  const v = new PlanarVehicle(P);
  v.setRolling(speed);
  const hold = speedHold(speed);
  const dt = 1 / hz;
  for (let k = 0; k < seconds * hz; k++) v.step({ steerAngle: delta, driveTorque: hold(v, dt), brake: 0 }, dt);
  return v;
}

describe('Ackermann', () => {
  it('la rueda interior gira más que la exterior y los ángulos cumplen cot(δe) − cot(δi) = vía/batalla', () => {
    const [left, right] = ackermann(0.2, L, P.trackFront); // giro a la izquierda: la izquierda es la interior
    expect(left).toBeGreaterThan(right);
    const cot = (a: number): number => 1 / Math.tan(a);
    expect(cot(right) - cot(left)).toBeCloseTo(P.trackFront / L, 9);
    const [l0, r0] = ackermann(1e-12, L, P.trackFront);
    expect(l0).toBeCloseTo(1e-12, 9);
    expect(r0).toBeCloseTo(1e-12, 9);
    const [lr, rr] = ackermann(-0.2, L, P.trackFront); // a la derecha es simétrico
    expect(lr).toBeCloseTo(-right, 9);
    expect(rr).toBeCloseTo(-left, 9);
  });
});

describe('PlanarVehicle · reparto de cargas', () => {
  it('en reposo suma el peso y reparte 61/39 entre ejes', () => {
    const v = new PlanarVehicle(P);
    v.step({ steerAngle: 0, driveTorque: 0, brake: 0 }, 1 / 120);
    const total = (v.fz[0] as number) + (v.fz[1] as number) + (v.fz[2] as number) + (v.fz[3] as number);
    expect(Math.abs(total - P.mass * G) / (P.mass * G)).toBeLessThan(1e-9);
    const front = ((v.fz[0] as number) + (v.fz[1] as number)) / total;
    expect(front).toBeCloseTo(0.61, 3);
  });

  it('al frenar el peso pasa a las ruedas delanteras y al acelerar a las traseras (ΔFz ≈ m·a·h/L)', () => {
    const share = (v: PlanarVehicle): number => ((v.fz[0] as number) + (v.fz[1] as number)) / ((v.fz[0] as number) + (v.fz[1] as number) + (v.fz[2] as number) + (v.fz[3] as number));
    const braking = new PlanarVehicle(P);
    braking.setRolling(15);
    for (let k = 0; k < 60; k++) braking.step({ steerAngle: 0, driveTorque: 0, brake: 0.5 }, 1 / 120);
    // Estático 0,61; con deceleración a sube (a/g)·h/L (analítico, con la a realmente medida del cuerpo)
    const expected = 0.61 + ((-braking.axFiltered / G) * P.cgHeight) / L;
    expect(Math.abs(share(braking) - expected)).toBeLessThan(0.005);
    expect(share(braking)).toBeGreaterThan(0.68);
    const accelerating = new PlanarVehicle(P);
    accelerating.setRolling(5);
    for (let k = 0; k < 60; k++) accelerating.step({ steerAngle: 0, driveTorque: 700, brake: 0 }, 1 / 120);
    expect(share(accelerating)).toBeLessThan(0.6);
  });

  it('en una curva a la izquierda las ruedas exteriores (derechas) soportan más carga', () => {
    const v = steadyTurn(20, 0.04, 120, 6);
    expect(v.r).toBeGreaterThan(0);
    expect(v.fz[1] as number).toBeGreaterThan(v.fz[0] as number);
    expect(v.fz[3] as number).toBeGreaterThan(v.fz[2] as number);
  });
});

describe('PlanarVehicle · giro', () => {
  it('a baja velocidad sigue la cinemática de Ackermann (±3 %)', () => {
    const v = steadyTurn(5, 0.1);
    const kinematic = (5 * 0.1) / L;
    expect(Math.abs(v.r / kinematic - 1)).toBeLessThan(0.03);
  });

  it('subvira, y más cuanto más rápido va', () => {
    const ratio = (speed: number, delta: number): number => steadyTurn(speed, delta).r / ((speed * delta) / L);
    const r10 = ratio(10, 0.05);
    const r20 = ratio(20, 0.04);
    const r25 = ratio(25, 0.03);
    expect(r10).toBeGreaterThan(r20);
    expect(r20).toBeGreaterThan(r25);
    expect(r20).toBeLessThan(0.95);
    expect(r25).toBeGreaterThan(0.5);
  });

  it('el límite lateral queda entre 0,65 y 0,95 g (μ nominal 0,9)', () => {
    let best = 0;
    for (let d = 0.02; d <= 0.3; d += 0.02) {
      const v = steadyTurn(15, d, 120, 8);
      best = Math.max(best, Math.abs((v.u * v.r) / G));
    }
    expect(best).toBeGreaterThan(0.65);
    expect(best).toBeLessThan(0.95);
  });
});

describe('PlanarVehicle · frenada', () => {
  const brakeRun = (pedal: number) => {
    const v = new PlanarVehicle(P);
    v.setRolling(50 / 3.6);
    let maxFrontSlip = 0;
    let steps = 0;
    for (let k = 0; k < 120 * 8 && v.u > 0.05; k++) {
      v.step({ steerAngle: 0, driveTorque: 0, brake: pedal }, 1 / 120);
      maxFrontSlip = Math.max(maxFrontSlip, Math.abs(v.slipRatio[0] as number));
      steps++;
    }
    return { v, maxFrontSlip, decel: (50 / 3.6) ** 2 / (2 * v.x) / G, steps };
  };

  /** Deceleración del par de freno nominal en g, descontando la inercia rotacional de las 4 ruedas (m/(m + 4·I/R²)). */
  const nominalG = (pedal: number): number =>
    ((pedal * P.maxBrakeTorque) / P.wheelRadius / (P.mass * G)) * (P.mass / (P.mass + (4 * P.wheelInertia) / (P.wheelRadius * P.wheelRadius)));

  it('con pedal medio frena lo que da su par de freno (0,44 g nominales), sin bloquear y en línea recta', () => {
    const { v, maxFrontSlip, decel } = brakeRun(0.5);
    expect(decel).toBeGreaterThan(nominalG(0.5) * 0.99); // las resistencias (aire, rodadura) solo suman
    expect(decel).toBeLessThan(nominalG(0.5) + 0.04);
    expect(maxFrontSlip).toBeLessThan(0.2);
    expect(Math.abs(v.psi)).toBeLessThan(1e-3);
  });

  it('el freno nunca da más fuerza que su par: deceleración = nominal + resistencias, para varios pedales (regresión S-14)', () => {
    // Con el freno aplicado DESPUÉS del paso implícito de la rueda, el par de neumático salía inflado un 30–100 %.
    for (const pedal of [0.1, 0.3, 0.5, 0.7]) {
      const { decel } = brakeRun(pedal);
      expect(decel).toBeGreaterThan(nominalG(pedal) * 0.99);
      expect(decel).toBeLessThan(nominalG(pedal) + 0.04);
    }
  });

  it('a fondo bloquea las delanteras (sin ABS), pero es estable y se detiene recto', () => {
    const { v, maxFrontSlip, decel } = brakeRun(1);
    expect(maxFrontSlip).toBeGreaterThan(0.9);
    expect(decel).toBeGreaterThan(0.5);
    expect(decel).toBeLessThan(0.9);
    expect(Math.abs(v.r)).toBeLessThan(0.05);
    expect(v.u).toBeLessThan(0.1);
  });

  it('rodando muy despacio con un poco de freno se detiene sin oscilar ni invertir el sentido', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(0.5);
    let minU = v.u;
    for (let k = 0; k < 120 * 10; k++) {
      v.step({ steerAngle: 0, driveTorque: 0, brake: 0.2 }, 1 / 120);
      minU = Math.min(minU, v.u);
    }
    expect(minU).toBeGreaterThan(-1e-3);
    expect(Math.abs(v.u)).toBeLessThan(1e-3);
  });
});

describe('PlanarVehicle · robustez numérica', () => {
  it('aparcado, sin entradas, no se mueve en un minuto', () => {
    const v = new PlanarVehicle(P);
    for (let k = 0; k < 60 * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 0 }, 1 / 120);
    expect(Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.psi)).toBeLessThan(1e-9);
  });

  it('sin par motor ni freno la energía cinética nunca aumenta', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(20);
    let last = v.kineticEnergy;
    for (let k = 0; k < 120 * 10; k++) {
      v.step({ steerAngle: 0.02, driveTorque: 0, brake: 0 }, 1 / 120);
      if (k % 60 === 59) {
        expect(v.kineticEnergy).toBeLessThanOrEqual(last + 1e-6);
        last = v.kineticEnergy;
      }
    }
  });

  it('un escalón de volante da el mismo resultado a 60, 120 y 240 Hz', () => {
    const run = (hz: number): PlanarVehicle => {
      const v = new PlanarVehicle(P);
      v.setRolling(20);
      const hold = speedHold(20);
      const dt = 1 / hz;
      for (let k = 0; k < 6 * hz; k++) v.step({ steerAngle: k / hz > 1 ? 0.05 : 0, driveTorque: hold(v, dt), brake: 0 }, dt);
      return v;
    };
    const a = run(60);
    const b = run(120);
    const c = run(240);
    for (const o of [a, c]) {
      expect(Math.abs(o.r / b.r - 1)).toBeLessThan(0.005);
      expect(Math.abs(o.v / b.v - 1)).toBeLessThan(0.005);
      expect(Math.abs(o.psi / b.psi - 1)).toBeLessThan(0.01);
      expect(Math.hypot(o.x - b.x, o.y - b.y)).toBeLessThan(0.5); // sobre ~100 m de trayectoria
    }
  });

  it('es determinista', () => {
    const run = (): string => {
      const v = new PlanarVehicle(P);
      v.setRolling(15);
      const hold = speedHold(15);
      for (let k = 0; k < 120 * 5; k++) v.step({ steerAngle: 0.03 * Math.sin(k / 30), driveTorque: hold(v, 1 / 120), brake: 0 }, 1 / 120);
      return JSON.stringify([v.x, v.y, v.psi, v.u, v.v, v.r, Array.from(v.omega)]);
    };
    expect(run()).toBe(run());
  });

  it('10 minutos de entradas aleatorias reproducibles no producen NaN ni divergen (60/120/240 Hz)', () => {
    for (const hz of [60, 120, 240]) {
      let seed = 4242;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pick = <T>(values: readonly T[]): T => values[Math.floor(rnd() * values.length)] as T;
      const v = new PlanarVehicle(P);
      let cmd: { steer: number; torque: number; brake: number } = { steer: 0, torque: 0, brake: 0 };
      let next = 0;
      let ok = true;
      const dt = 1 / hz;
      for (let k = 0; k < 600 * hz; k++) {
        const t = k * dt;
        if (t >= next) {
          next = t + 0.25;
          cmd = { steer: pick([-0.4, -0.1, 0, 0.1, 0.4]), torque: pick([-500, 0, 500, 1200]), brake: pick([0, 0, 0.3, 1]) };
        }
        const omega = Math.max(10, ((v.omega[0] as number) + (v.omega[1] as number)) / 2);
        const input: ChassisInput = { steerAngle: cmd.steer, driveTorque: Math.min(cmd.torque, 59000 / omega), brake: cmd.brake };
        v.step(input, dt);
        const finite = [v.x, v.y, v.psi, v.u, v.v, v.r].every(Number.isFinite) && Array.from(v.omega).every(Number.isFinite);
        if (!finite || Math.abs(v.u) > 80 || Math.abs(v.v) > 40 || Math.abs(v.r) > 12 || Array.from(v.omega).some((w) => Math.abs(w) > 800)) ok = false;
      }
      expect(ok).toBe(true);
    }
  }, 30000);
});

describe('PlanarVehicle · rueda implícita no lineal y pendiente (S-14)', () => {
  it('una rueda con patinaje a baja velocidad converge al suelo sin ciclo límite, a 60/120/240 Hz', () => {
    // Con un solo paso de Newton la rueda saturada (dF/dω ≈ 0) se pasaba de largo la zona lineal y oscilaba con periodo 2.
    for (const hz of [60, 120, 240]) {
      const v = new PlanarVehicle(P);
      v.setRolling(0.5);
      v.omega[0] = v.omega[1] = 0.5 / P.wheelRadius + 3;
      const slips: number[] = [];
      for (let k = 0; k < Math.round(0.4 * hz); k++) {
        v.step({ steerAngle: 0, driveTorque: 0, brake: 0 }, 1 / hz);
        slips.push((v.omega[0] as number) * P.wheelRadius - v.u);
      }
      expect(Math.abs(slips[slips.length - 1] as number)).toBeLessThan(0.01);
      // Tras el primer cruce por cero el deslizamiento no vuelve a cambiar de signo de forma apreciable.
      let flips = 0;
      for (let k = 2; k < slips.length; k++) if ((slips[k] as number) * (slips[k - 1] as number) < -1e-6) flips++;
      expect(flips).toBeLessThanOrEqual(1);
    }
  });

  it('la rueda y el cuerpo intercambian la misma fuerza: la aceleración en cuesta no depende del paso (60/120/240 Hz)', () => {
    // Si el cuerpo usaba la ω anterior a la actualización implícita, aparecía una resistencia ∝ h (≈ 8 % a 120 Hz).
    const grade = Math.atan(0.1);
    const accel = (hz: number): number => {
      const v = new PlanarVehicle(P);
      v.setRolling(3);
      for (let k = 0; k < 2 * hz; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 0, gradeRad: -grade }, 1 / hz);
      return (v.u - 3) / 2;
    };
    const [a60, a120, a240] = [accel(60), accel(120), accel(240)];
    expect(Math.abs(a60 - a240) / a240).toBeLessThan(0.01);
    expect(Math.abs(a120 - a240) / a240).toBeLessThan(0.01);
  });

  it('el freno retiene una rueda parada (rozamiento estático) y no la deja girar a la deriva', () => {
    const v = new PlanarVehicle(P);
    v.omega[2] = v.omega[3] = 0;
    for (let k = 0; k < 600; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 0, parkingBrake: true }, 1 / 120);
    expect(v.omega[2]).toBe(0);
    expect(v.omega[3]).toBe(0);
  });

  it('en una pendiente el coche en punto muerto acelera cuesta abajo ≈ g·sen θ − rodadura', () => {
    const grade = Math.atan(0.1);
    const v = new PlanarVehicle(P);
    v.setRolling(3);
    const u0 = v.u;
    const t = 2;
    for (let k = 0; k < t * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 0, gradeRad: -grade }, 1 / 120); // morro abajo
    const a = (v.u - u0) / t;
    const inertia = P.mass / (P.mass + (4 * P.wheelInertia) / (P.wheelRadius * P.wheelRadius));
    const expected = (G * Math.sin(grade) - P.crr * G * Math.cos(grade)) * inertia; // aire: < 0,02 m/s² a estas velocidades
    expect(Math.abs(a - expected) / expected).toBeLessThan(0.03);
  });

  it('en una cuesta arriba el peso pasa al eje trasero: reparto estático (b·cosθ − h·senθ)/L', () => {
    const grade = Math.atan(0.1);
    const v = new PlanarVehicle(P);
    // Coche parado con freno de mano y de pie: cargas en reposo sobre la pendiente
    for (let k = 0; k < 480; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 1, parkingBrake: true, gradeRad: grade }, 1 / 120);
    const front = ((v.fz[0] as number) + (v.fz[1] as number)) / ((v.fz[0] as number) + (v.fz[1] as number) + (v.fz[2] as number) + (v.fz[3] as number));
    const expected = (P.cgToRear * Math.cos(grade) - P.cgHeight * Math.sin(grade)) / L;
    expect(Math.abs(front - expected)).toBeLessThan(0.01);
  });
});

describe('PlanarVehicle · ABS', () => {
  const stopFrom = (kmh: number, abs: boolean, hz = 120, steerAfter = 0): { v: PlanarVehicle; g: number; minWheelRatio: number } => {
    const v = new PlanarVehicle(P);
    v.setRolling(kmh / 3.6);
    let minWheelRatio = 1;
    for (let k = 0; k < 12 * hz && v.u > 0.05; k++) {
      v.step({ steerAngle: k / hz > 0.3 ? steerAfter : 0, driveTorque: 0, brake: 1, abs }, 1 / hz);
      if (v.u > 3) for (let i = 0; i < 4; i++) minWheelRatio = Math.min(minWheelRatio, ((v.omega[i] as number) * P.wheelRadius) / v.u);
    }
    return { v, g: (kmh / 3.6) ** 2 / (2 * v.x) / G, minWheelRatio };
  };

  it('con ABS el pedal a fondo frena a 0,75–0,90 g sin bloquear ninguna rueda (50 y 100 km/h)', () => {
    for (const kmh of [50, 100]) {
      const { g, minWheelRatio } = stopFrom(kmh, true);
      expect(g).toBeGreaterThan(0.75);
      expect(g).toBeLessThan(0.9);
      expect(minWheelRatio).toBeGreaterThan(0.7); // la rueda más lenta nunca baja del 70 % de la velocidad del coche
    }
  });

  it('sin ABS el mismo frenazo bloquea las ruedas y frena menos', () => {
    const off = stopFrom(50, false);
    const on = stopFrom(50, true);
    expect(off.minWheelRatio).toBeLessThan(0.05);
    expect(on.g).toBeGreaterThan(off.g * 1.12);
  });

  it('el ABS mantiene la dirección: con volante girado el coche sigue la trayectoria; con las delanteras bloqueadas, no', () => {
    const on = stopFrom(80, true, 120, 0.06);
    const off = stopFrom(80, false, 120, 0.06);
    expect(Math.abs(on.v.psi)).toBeGreaterThan(0.2);
    expect(Math.abs(off.v.psi)).toBeLessThan(0.1);
  });

  it('la distancia de frenada con ABS coincide entre 60, 120 y 240 Hz (±5 %)', () => {
    const d = [60, 120, 240].map((hz) => stopFrom(100, true, hz).v.x);
    expect(Math.abs((d[0] as number) - (d[2] as number)) / (d[2] as number)).toBeLessThan(0.05);
    expect(Math.abs((d[1] as number) - (d[2] as number)) / (d[2] as number)).toBeLessThan(0.05);
  });

  it('a menos de ~5 km/h el ABS no actúa y el coche acaba parándose del todo', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(1);
    for (let k = 0; k < 4 * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 1, abs: true }, 1 / 120);
    expect(Math.abs(v.u)).toBeLessThan(1e-6);
    expect(v.absActive).toBe(false);
  });
});

describe('PlanarVehicle · cabeceo y balanceo visuales', () => {
  it('al frenar el morro baja (≈ −pitchPerG·a/g), al acelerar sube, y no cambia la dinámica', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(50 / 3.6);
    for (let k = 0; k < 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 0.5 }, 1 / 120);
    const expected = (-P.pitchPerG * -v.ax) / G;
    expect(v.pitch).toBeLessThan(0);
    expect(Math.abs(v.pitch - expected) / Math.abs(expected)).toBeLessThan(0.25);
    const a = new PlanarVehicle(P);
    a.setRolling(5);
    for (let k = 0; k < 120; k++) a.step({ steerAngle: 0, driveTorque: 800, brake: 0 }, 1 / 120);
    expect(a.pitch).toBeGreaterThan(0);
  });

  it('en una curva a la izquierda el cuerpo se inclina hacia la derecha (balanceo > 0 ≈ rollPerG·ay/g)', () => {
    const v = steadyTurn(15, 0.06, 120, 5);
    expect(v.roll).toBeGreaterThan(0);
    expect(Math.abs(v.roll - (P.rollPerG * v.ay) / G) / v.roll).toBeLessThan(0.1);
  });

  it('tiene un transitorio subamortiguado (rebasa el valor de régimen) y vuelve a cero al quedar parado', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(100 / 3.6);
    let peak = 0; // el valor más bajo en el primer segundo
    const settled: number[] = [];
    for (let k = 0; k < 4 * 120; k++) {
      v.step({ steerAngle: 0, driveTorque: 0, brake: 0.3 }, 1 / 120);
      if (k < 120) peak = Math.min(peak, v.pitch);
      if (k >= 2.5 * 120) settled.push(v.pitch);
    }
    const steady = settled.reduce((a, b) => a + b, 0) / settled.length;
    expect(steady).toBeLessThan(0);
    expect(peak).toBeLessThan(steady * 1.03); // pico más profundo que el régimen (rebase ≥ 3 %)
    for (let k = 0; k < 14 * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 1 }, 1 / 120);
    expect(Math.abs(v.u)).toBeLessThan(1e-6);
    expect(Math.abs(v.pitch)).toBeLessThan(1e-3);
  });

  it('el cabeceo y el balanceo no cambian la trayectoria: misma traza con parámetros visuales a cero', () => {
    const noVisual = { ...P, pitchPerG: 0, rollPerG: 0 };
    const run = (params: typeof P): number => {
      const v = new PlanarVehicle(params);
      v.setRolling(15);
      const hold = speedHold(15);
      for (let k = 0; k < 8 * 120; k++) v.step({ steerAngle: 0.04 * Math.sin(k / 40), driveTorque: hold(v, 1 / 120), brake: 0 }, 1 / 120);
      return v.x * 1000 + v.y;
    };
    expect(run(P)).toBe(run(noVisual));
  });
});

describe('PlanarVehicle · pendiente transversal', () => {
  it('aparcado con freno de mano en una cuesta lateral del 5–60 % no se desliza (rozamiento estático lateral) y carga las ruedas de abajo', () => {
    for (const slope of [0.05, 0.3, 0.6]) {
      const v = new PlanarVehicle(P);
      for (let k = 0; k < 30 * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 1, parkingBrake: true, crossGradeRad: Math.atan(slope) }, 1 / 120);
      expect(Math.abs(v.y)).toBeLessThan(1e-6);
      expect(v.stuckLateral).toBe(true);
      const left = (v.fz[0] as number) + (v.fz[2] as number);
      const right = (v.fz[1] as number) + (v.fz[3] as number);
      expect(right).toBeGreaterThan(left); // sube hacia la izquierda: pesan más las ruedas de la derecha
    }
  });

  it('en una cuesta lateral que supera la adherencia (100 %) sí se desliza hacia abajo', () => {
    const v = new PlanarVehicle(P);
    for (let k = 0; k < 6 * 120; k++) v.step({ steerAngle: 0, driveTorque: 0, brake: 1, parkingBrake: true, crossGradeRad: Math.atan(1) }, 1 / 120);
    expect(v.y).toBeLessThan(-0.5); // hacia la derecha (sube a la izquierda)
    expect(v.stuckLateral).toBe(false);
  });

  it('rodando en una pendiente lateral la gravedad empuja hacia abajo y el coche deriva hasta equilibrarla con los neumáticos', () => {
    const v = new PlanarVehicle(P);
    v.setRolling(10);
    const hold = speedHold(10);
    for (let k = 0; k < 6 * 120; k++) v.step({ steerAngle: 0, driveTorque: hold(v, 1 / 120), brake: 0, crossGradeRad: Math.atan(0.1) }, 1 / 120);
    expect(Math.abs(v.v)).toBeLessThan(0.5); // deriva en régimen, no diverge
    expect(Number.isFinite(v.y)).toBe(true);
    expect(v.fyWheel[0]! + v.fyWheel[1]! + v.fyWheel[2]! + v.fyWheel[3]!).toBeGreaterThan(0); // los neumáticos empujan hacia la izquierda (arriba)
  });
});
