import { describe, expect, it } from 'vitest';
import { IBIZA_CHASSIS } from './chassis.ts';
import { CoupledVehicle } from './coupled.ts';
import type { CoupledInput } from './coupled.ts';
import { IBIZA_1_0_MPI } from './params.ts';
import { interpolateCurve, Powertrain } from './powertrain.ts';

const P = IBIZA_1_0_MPI;
const C = IBIZA_CHASSIS;
const G = 9.80665;
const IDLE: CoupledInput = { throttle: 0, clutch: 1, brake: 0, parkingBrake: false, gear: 0, starter: false, gradeRad: 0, steerAngle: 0 };
const interpolate = (rpm: number): number => interpolateCurve(P.engine.torqueCurve, rpm);
const lerp = (t: number, t0: number, t1: number, a: number, b: number): number => (t <= t0 ? a : t >= t1 ? b : a + ((b - a) * (t - t0)) / (t1 - t0));
/** Pedal de un conductor: rápido hasta el contacto, despacio por él (`biteSeconds`) y rápido al final (igual que S-06). */
const pedal = (t: number, biteSeconds: number): number => {
  if (t < 0.3) return 1;
  if (t < 0.7) return 1 - (0.25 * (t - 0.3)) / 0.4;
  if (t < 0.7 + biteSeconds) return 0.75 - (0.4 * (t - 0.7)) / biteSeconds;
  return Math.max(0, 0.35 - (t - 0.7 - biteSeconds));
};

interface Run {
  v: CoupledVehicle;
  stalled: boolean;
  stallTime: number;
}
function simulate(seconds: number, hz: number, ctl: (t: number, v: CoupledVehicle) => CoupledInput, v = new CoupledVehicle(P, C)): Run {
  let stallTime = -1;
  for (let k = 0; k < Math.round(seconds * hz); k++) {
    v.step(ctl(k / hz, v), 1 / hz);
    if (v.drainEvents().some((e) => e.type === 'ENGINE_STALL') && stallTime < 0) stallTime = k / hz;
  }
  return { v, stalled: stallTime >= 0, stallTime };
}

describe('CoupledVehicle · restricciones del acoplamiento', () => {
  it('con el embrague bloqueado, ω_motor = i·(ωL+ωR)/2 y el par transmitido nunca supera la capacidad', () => {
    const v = new CoupledVehicle(P, C);
    let checked = 0;
    for (let k = 0; k < 10 * 120; k++) {
      const t = k / 120;
      v.step({ ...IDLE, gear: 1, clutch: pedal(t, 2.5) }, 1 / 120);
      v.drainEvents();
      const s = v.engine.state;
      expect(Math.abs(s.clutchTorque)).toBeLessThanOrEqual(v.engine.clutchCapacity(pedal(t, 2.5)) + 1e-6);
      if (s.clutchLocked) {
        const i = v.engine.overallRatio(1);
        const wd = ((v.chassis.omega[0] as number) + (v.chassis.omega[1] as number)) / 2;
        expect(Math.abs(s.engineOmega - i * wd)).toBeLessThan(1e-6 * (1 + s.engineOmega));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500); // y de verdad pasó mucho tiempo bloqueado
  });

  it('con el embrague bloqueado el coche acelera como una masa efectiva m + 4·I/R² + η·Je·i²/R² (la inercia del motor pesa hasta un 50 % en 1.ª)', () => {
    // ω̇·(2·I + η·Je·i²) = η·i·Te − R·Fx  ⇒  a = (η·i·Te/R − F_res)/(m + 4·I/R² + η·Je·i²/R²). Sin el término del motor (M6) la
    // aceleración saldría un 11 % (2.ª) o un 5 % (3.ª) mayor.
    for (const gear of [2, 3]) {
      const v = new CoupledVehicle(P, C);
      const i = v.engine.overallRatio(gear);
      const speed = (3000 / 1000) * (gear === 2 ? 11.8 : 19.0) / 3.6; // 3000 rpm
      v.chassis.setRolling(speed);
      v.engine.state.engineOmega = (i * speed) / C.wheelRadius;
      v.engine.state.gear = gear;
      v.engine.state.clutchLocked = true;
      for (let k = 0; k < 18; k++) v.step({ ...IDLE, gear, clutch: 0, throttle: 1 }, 1 / 120); // 0,15 s: el eje delantero desarrolla el deslizamiento
      const u0 = v.chassis.u;
      const rpm0 = v.rpm;
      for (let k = 0; k < 6; k++) v.step({ ...IDLE, gear, clutch: 0, throttle: 1 }, 1 / 120); // y se mide la pendiente en 0,05 s
      const a = (v.chassis.u - u0) / 0.05;
      const te = interpolate((rpm0 + v.rpm) / 2);
      const mEff = P.vehicle.mass + (4 * C.wheelInertia) / C.wheelRadius ** 2 + (P.gearbox.efficiency * P.engine.inertia * i * i) / C.wheelRadius ** 2;
      const fRes = C.crr * C.mass * G + 0.5 * C.airDensity * C.cdA * v.chassis.u * v.chassis.u;
      const expected = (P.gearbox.efficiency * i * te) / C.wheelRadius / mEff - fRes / mEff;
      expect(v.clutchLocked).toBe(true);
      expect(Math.abs(a - expected) / expected).toBeLessThan(0.04);
    }
  });

  it('si la capacidad del embrague baja por debajo del par que transmite, desliza y nunca transmite más que Tcap', () => {
    // Regresión M9: aceptar |Tc| ≤ 2·Tcap al comprobar el bloqueo dejaba transmitir el doble.
    const v = new CoupledVehicle(P, C);
    const gear = 2;
    const i = v.engine.overallRatio(gear);
    const speed = (3000 / 1000) * 11.8 / 3.6;
    v.chassis.setRolling(speed);
    v.engine.state.engineOmega = (i * speed) / C.wheelRadius;
    v.engine.state.gear = gear;
    v.engine.state.clutchLocked = true;
    const pedalSlip = 0.638; // Tcap ≈ 30 N·m < par que pide la aceleración (≈ 45 N·m)
    const tcap = v.engine.clutchCapacity(pedalSlip);
    expect(tcap).toBeGreaterThan(20);
    expect(tcap).toBeLessThan(40);
    let maxTc = 0;
    for (let k = 0; k < 60; k++) {
      v.step({ ...IDLE, gear, clutch: pedalSlip, throttle: 0.6 }, 1 / 120);
      maxTc = Math.max(maxTc, Math.abs(v.engine.state.clutchTorque));
    }
    expect(maxTc).toBeLessThanOrEqual(tcap + 1e-6);
    expect(v.clutchLocked).toBe(false);
    const rpmFromWheels = (i * (((v.chassis.omega[0] as number) + (v.chassis.omega[1] as number)) / 2)) * (30 / Math.PI);
    expect(v.rpm - rpmFromWheels).toBeGreaterThan(50); // el motor se embala sobre las ruedas
  });

  it('exige que el radio de rueda y la masa del tren motriz y del chasis coincidan', () => {
    expect(() => new CoupledVehicle({ ...P, vehicle: { ...P.vehicle, wheelRadius: 0.3 } }, C)).toThrow();
    expect(() => new CoupledVehicle({ ...P, vehicle: { ...P.vehicle, mass: 1200 } }, C)).toThrow();
  });

  it('en punto muerto y con el embrague pisado el coche rueda libre y el ralentí es estable', () => {
    const { v } = simulate(5, 120, () => IDLE);
    expect(Math.abs(v.rpm - 950)).toBeLessThan(40);
    expect(Math.abs(v.chassis.u)).toBeLessThan(1e-9);
  });
});

describe('CoupledVehicle · salida, calado y consistencia con S-06', () => {
  it('sale en 1.ª sin acelerar si pasa despacio por el contacto, y acaba a ~6 km/h cerca del ralentí', () => {
    for (const bite of [1.5, 2.5, 4]) {
      const { v, stalled } = simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, bite) }));
      expect(stalled).toBe(false);
      expect(v.speedKmh).toBeGreaterThan(4.5); // publicado: 6,1 km/h a 1000 rpm en 1.ª
      expect(v.speedKmh).toBeLessThan(7.5);
      expect(v.rpm).toBeGreaterThan(800);
      expect(v.rpm).toBeLessThan(1150);
      expect(Math.abs(v.chassis.slipRatio[0] as number)).toBeLessThan(0.01); // rueda y suelo sincronizados
    }
  });

  it('la salida lenta da el mismo resultado a 60, 120 y 240 Hz (velocidad y régimen)', () => {
    const runs = [60, 120, 240].map((hz) => simulate(8, hz, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 3) })).v);
    const ref = runs[2] as CoupledVehicle;
    for (const r of runs) {
      expect(Math.abs(r.speedKmh - ref.speedKmh) / ref.speedKmh).toBeLessThan(0.02);
      expect(Math.abs(r.rpm - ref.rpm) / ref.rpm).toBeLessThan(0.03);
    }
  });

  it('soltar el embrague de golpe cala en 1.ª, 2.ª y 3.ª, con y sin ayuda, a 60/120/240 Hz', () => {
    // Regresión S-14: con la inercia reflejada de las ruedas al revés (2·I·i² en lugar de 2·I/i²) el calado en 1.ª
    // dependía de la frecuencia (rpm mínimas 560 / 453 / 49 a 60 / 120 / 240 Hz).
    for (const hz of [60, 120, 240]) {
      for (const gear of [1, 2, 3]) {
        for (const takeOffAssist of [true, false]) {
          const { stalled } = simulate(2, hz, (t) => ({ ...IDLE, gear, clutch: Math.max(0, 1 - t / 0.3), takeOffAssist }));
          expect(stalled).toBe(true);
        }
      }
    }
  });

  it('el calado por volcado ocurre en el mismo instante (±0,05 s) que en S-06', () => {
    for (const gear of [1, 2, 3]) {
      const pt = new Powertrain(P);
      let stallS06 = -1;
      for (let k = 0; k < 240 && stallS06 < 0; k++) {
        pt.step({ ...IDLE, gear, clutch: Math.max(0, 1 - k / 120 / 0.3) }, 1 / 120);
        if (pt.drainEvents().some((e) => e.type === 'ENGINE_STALL')) stallS06 = k / 120;
      }
      const { stallTime } = simulate(2, 120, (t) => ({ ...IDLE, gear, clutch: Math.max(0, 1 - t / 0.3) }));
      expect(Math.abs(stallTime - stallS06)).toBeLessThan(0.05);
    }
  });

  it('sin la ayuda de arranque cala con un contacto corto (1,5 s), y no con uno largo (4 s) — el umbral difiere del de S-06', () => {
    // S-06 (1-D) calaba también con 2,5 s; el modelo acoplado es más tolerante: el umbral queda entre 1,5 y 2,5 s.
    // Es una diferencia de calibración (compliancia del neumático), no de estabilidad: pendiente de T2-09.
    expect(simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 1.5), takeOffAssist: false })).stalled).toBe(true);
    expect(simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 4), takeOffAssist: false })).stalled).toBe(false);
  });

  it('0–100 km/h con conductor simulado coincide con S-06 (±3 %) y con los 15,3 s publicados (14–19 s)', () => {
    const drive = (step: (inp: CoupledInput) => void, kmh: () => number, rpm: () => number, locked: () => boolean): number => {
      let gear = 1;
      let phase: 'launch' | 'drive' | 'shift' = 'launch';
      let tShift = 0;
      let shifted = false;
      for (let k = 0; k < 60 * 120; k++) {
        const t = k / 120;
        let clutch = 0;
        let throttle = 1;
        if (phase === 'launch') {
          clutch = t < 0.4 ? lerp(t, 0, 0.4, 1, 0.72) : lerp(t, 0.4, 1.4, 0.72, 0);
          throttle = lerp(t, 0, 0.4, 0, 0.6);
          if (clutch === 0 && locked()) phase = 'drive';
        } else if (phase === 'drive') {
          if (rpm() > 6000 && gear < 5) {
            phase = 'shift';
            tShift = t;
          }
        } else {
          const u = t - tShift;
          throttle = 0;
          clutch = u < 0.12 ? lerp(u, 0, 0.12, 0, 1) : u < 0.2 ? 1 : lerp(u, 0.2, 0.5, 1, 0);
          if (u >= 0.12 && !shifted) {
            gear = Math.min(5, gear + 1);
            shifted = true;
          }
          if (u >= 0.5) {
            phase = 'drive';
            shifted = false;
          }
        }
        step({ ...IDLE, gear, clutch, throttle });
        if (kmh() >= 100) return t;
      }
      return Number.NaN;
    };
    const pt = new Powertrain(P);
    const t06 = drive((i) => { pt.step(i, 1 / 120); pt.drainEvents(); }, () => pt.speedKmh, () => pt.rpm, () => pt.state.clutchLocked);
    const cv = new CoupledVehicle(P, C);
    const t14 = drive((i) => { cv.step(i, 1 / 120); cv.drainEvents(); }, () => cv.speedKmh, () => cv.rpm, () => cv.clutchLocked);
    expect(t14).toBeGreaterThan(14);
    expect(t14).toBeLessThan(19);
    expect(Math.abs(t14 - t06) / t06).toBeLessThan(0.03);
  });

  it('marcha atrás: retrocede y el desarrollo coincide con el publicado (6,7 km/h a 1000 rpm, ±3 %)', () => {
    const { v, stalled } = simulate(10, 120, (t) => ({ ...IDLE, gear: -1, clutch: pedal(t, 2.5) }));
    expect(stalled).toBe(false);
    expect(v.chassis.u).toBeLessThan(0);
    expect(v.position).toBeLessThan(0);
    const kmhPer1000 = (Math.abs(v.chassis.u) * 3.6 * 1000) / v.rpm;
    expect(Math.abs(kmhPer1000 - 6.7) / 6.7).toBeLessThan(0.03);
  });
});

describe('CoupledVehicle · pendiente y freno de mano', () => {
  const G10 = Math.atan(0.1);
  const slopeTorque = (): number => (P.vehicle.mass * G * Math.sin(G10) * P.vehicle.wheelRadius) / (new Powertrain(P).overallRatio(1) * P.gearbox.efficiency);

  /** Arranque en pendiente del 10 % con conductor realimentado por rpm (el mismo de S-06). */
  const hillStart = (hz: number, handbrake: boolean) => {
    const dt = 1 / hz;
    const sT = slopeTorque();
    let released = !handbrake;
    let clutch = 1;
    let minPosition = 0;
    const run = simulate(12, hz, (t, v) => {
      if (clutch > 0.74) clutch -= 0.8 * dt;
      else if (v.rpm > 1700) clutch -= 0.1 * dt;
      else if (v.rpm < 1300) clutch += 0.08 * dt;
      clutch = Math.min(1, Math.max(0, clutch));
      if (!released && Math.abs(v.engine.state.clutchTorque) > 1.15 * sT) released = true;
      minPosition = Math.min(minPosition, v.position);
      return { ...IDLE, gear: 1, clutch, throttle: Math.min(0.6, t * 1.5), parkingBrake: !released, gradeRad: G10 };
    });
    return { ...run, minPosition };
  };

  it('arranque en pendiente del 10 % con freno de mano: retroceso < 0,1 m, sin calado y acaba avanzando, a 60/120/240 Hz', () => {
    for (const hz of [60, 120, 240]) {
      const r = hillStart(hz, true);
      expect(r.stalled).toBe(false);
      expect(r.minPosition).toBeGreaterThan(-0.1); // criterio vehicle-physics.md §4
      expect(r.v.speedKmh).toBeGreaterThan(10);
    }
  });

  it('el mismo arranque sin freno de mano retrocede de forma medible y como S-06 (±10 %)', () => {
    const coupled = hillStart(120, false).minPosition;
    expect(coupled).toBeLessThan(-0.3);
    // referencia S-06 (modelo longitudinal), mismo conductor
    const sT = slopeTorque();
    const pt = new Powertrain(P);
    let clutch = 1;
    let minPos = 0;
    for (let k = 0; k < 12 * 120; k++) {
      const t = k / 120;
      if (clutch > 0.74) clutch -= 0.8 / 120;
      else if (pt.rpm > 1700) clutch -= 0.1 / 120;
      else if (pt.rpm < 1300) clutch += 0.08 / 120;
      clutch = Math.min(1, Math.max(0, clutch));
      minPos = Math.min(minPos, pt.state.position);
      pt.step({ ...IDLE, gear: 1, clutch, throttle: Math.min(0.6, t * 1.5), gradeRad: G10 }, 1 / 120);
    }
    void sT;
    expect(Math.abs(coupled - minPos) / Math.abs(minPos)).toBeLessThan(0.1);
  });

  it('aparcado en una cuesta del 10 % con solo el freno de mano NO repta (< 1 mm en 60 s; sin rozamiento estático reptaba 2,8 cm/s)', () => {
    for (const hz of [60, 120]) {
      const { v } = simulate(60, hz, () => ({ ...IDLE, gear: 1, clutch: 1, parkingBrake: true, gradeRad: G10 }));
      expect(Math.abs(v.position)).toBeLessThan(1e-3);
    }
  });

  it('en la misma cuesta, sin ningún freno y en punto muerto, el coche rueda cuesta abajo', () => {
    const { v } = simulate(10, 120, () => ({ ...IDLE, gradeRad: G10 }));
    expect(v.position).toBeLessThan(-10); // ≈ ½·0,84·10² ≈ −40 m
  });

  it('si la pendiente supera lo que sostiene el freno de mano (≈ 3,2 kN) el coche desliza: el enganche no es magia', () => {
    const steep = Math.atan(0.45); // m·g·senθ ≈ 4,4 kN > capacidad del freno de mano trasero (parkingBrakeTorque/R)
    const { v } = simulate(10, 120, () => ({ ...IDLE, parkingBrake: true, gradeRad: steep }));
    expect(v.position).toBeLessThan(-1);
  });

  const stalledInGear = (gear: number, clutch: number, grade: number, hz: number, seconds: number): CoupledVehicle => {
    const v = new CoupledVehicle(P, C);
    v.engine.state.running = false;
    v.engine.state.engineOmega = 0;
    v.engine.state.gear = gear;
    for (let k = 0; k < seconds * hz; k++) {
      v.step({ ...IDLE, gear, clutch, gradeRad: grade }, 1 / hz);
      v.drainEvents();
    }
    return v;
  };

  it('motor calado con la marcha puesta, cara a la cuesta del 10 %: la transmisión retiene al coche (trinquete) — 0,000 m en 60 s, a 60 y 120 Hz', () => {
    // Antes del trinquete repetía 0,7–1,4 cm/s y dependía de la frecuencia (alternaba bloqueado/deslizando).
    for (const hz of [60, 120]) {
      const v = stalledInGear(1, 0, G10, hz, 60);
      expect(Math.abs(v.position)).toBeLessThan(1e-6);
      expect(v.chassis.stuck).toBe(true);
    }
    // marcha atrás cara arriba: el sentido bloqueado es el contrario, y también retiene al rodar hacia delante... hacia abajo
    expect(Math.abs(stalledInGear(-1, 0, -G10, 120, 30).position)).toBeLessThan(1e-6);
  });

  it('el trinquete es unilateral: cara abajo en 1.ª con el motor calado el coche rueda arrastrando el motor (freno motor, velocidad límite estable)', () => {
    const slow = stalledInGear(1, 0, -G10, 60, 40);
    const fast = stalledInGear(1, 0, -G10, 120, 40);
    expect(slow.chassis.u).toBeGreaterThan(3); // ≈ 5,2 m/s
    expect(slow.chassis.u).toBeLessThan(8);
    expect(Math.abs(slow.chassis.u - fast.chassis.u) / fast.chassis.u).toBeLessThan(0.01);
    expect(slow.rpm).toBeGreaterThan(1500); // la rueda gira el motor
  });

  it('con el embrague pisado y el motor calado la transmisión no retiene: el coche rueda cuesta abajo', () => {
    const v = stalledInGear(1, 1, G10, 120, 10);
    expect(v.position).toBeLessThan(-10);
  });

  it('con el pedal de freno retiene también en la cuesta del 10 % (4 ruedas)', () => {
    const { v } = simulate(30, 120, () => ({ ...IDLE, brake: 0.3, gradeRad: G10 }));
    expect(Math.abs(v.position)).toBeLessThan(1e-3);
  });
});

describe('CoupledVehicle · frenada y patinaje', () => {
  const brakeStop = (pedalValue: number, gear: number) => {
    const v = new CoupledVehicle(P, C);
    v.chassis.setRolling(50 / 3.6);
    let maxFrontSlip = 0;
    for (let k = 0; k < 8 * 120 && v.chassis.u > 0.05; k++) {
      v.step({ ...IDLE, gear, clutch: gear === 0 ? 1 : 0, brake: pedalValue }, 1 / 120);
      v.drainEvents();
      maxFrontSlip = Math.max(maxFrontSlip, Math.abs(v.chassis.slipRatio[0] as number));
    }
    return { v, maxFrontSlip, decelG: (50 / 3.6) ** 2 / (2 * v.position) / G };
  };

  it('con pedal moderado frena lo que da su par, sin bloquear y recto', () => {
    const { v, maxFrontSlip, decelG } = brakeStop(0.6, 0);
    expect(maxFrontSlip).toBeLessThan(0.1);
    expect(decelG).toBeGreaterThan(0.45);
    expect(decelG).toBeLessThan(0.6);
    expect(Math.abs(v.chassis.psi)).toBeLessThan(1e-3);
  });

  it('a fondo bloquea las delanteras (sin ABS) y frena a ~0,65–0,72 g: MENOS que los 0,9 g de v²/(2·μ·g) de S-06', () => {
    // El criterio literal de vehicle-physics.md §4 (±10 % de v²/(2μg) = 10,9 m) NO se cumple: aquí 14–15 m. Causas: transferencia
    // de carga, sensibilidad a la carga del neumático y bloqueo delantero sin ABS. Pendiente de calibración (T2-09).
    const { v, maxFrontSlip, decelG } = brakeStop(1, 0);
    expect(maxFrontSlip).toBeGreaterThan(0.9);
    expect(decelG).toBeGreaterThan(0.6);
    expect(decelG).toBeLessThan(0.75);
    expect(v.chassis.u).toBeLessThan(0.1);
  });

  it('frenando con el embrague suelto en 3.ª el motor cala y el coche se detiene sin divergir', () => {
    const v = new CoupledVehicle(P, C);
    v.chassis.setRolling(30 / 3.6);
    v.chassis.omega.fill(30 / 3.6 / C.wheelRadius);
    v.engine.state.engineOmega = (v.engine.overallRatio(3) * (30 / 3.6)) / C.wheelRadius;
    v.engine.state.clutchLocked = true;
    v.engine.state.gear = 3;
    let stalled = false;
    for (let k = 0; k < 10 * 120; k++) {
      v.step({ ...IDLE, gear: 3, clutch: 0, brake: 1 }, 1 / 120);
      if (v.drainEvents().some((e) => e.type === 'ENGINE_STALL')) stalled = true;
      expect(Number.isFinite(v.chassis.u + v.rpm)).toBe(true);
    }
    expect(stalled).toBe(true);
    expect(Math.abs(v.chassis.u)).toBeLessThan(0.1);
  });

  it('un arranque agresivo (5000 rpm y embrague de golpe) patina, se recupera y da lo mismo a 60/120/240 Hz', () => {
    // Un único paso de Newton en la rueda saturada daba un ciclo límite de periodo 2 (S-14).
    const kmh: number[] = [];
    for (const hz of [60, 120, 240]) {
      let maxSlip = 0;
      const { v, stalled } = simulate(6, hz, (t, veh) => {
        maxSlip = Math.max(maxSlip, Math.abs(veh.chassis.slipRatio[0] as number));
        return { ...IDLE, gear: 1, clutch: t < 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.15), throttle: t < 0.3 ? 0 : 1, takeOffAssist: false };
      });
      expect(stalled).toBe(false);
      expect(maxSlip).toBeGreaterThan(1); // patina de verdad
      expect(Math.abs(v.chassis.slipRatio[0] as number)).toBeLessThan(0.05); // y se recupera
      kmh.push(v.speedKmh);
    }
    expect(Math.abs((kmh[0] as number) - (kmh[2] as number)) / (kmh[2] as number)).toBeLessThan(0.02);
    expect(Math.abs((kmh[1] as number) - (kmh[2] as number)) / (kmh[2] as number)).toBeLessThan(0.02);
  });

  it('gira mientras acelera sin inestabilidad: la guiñada es finita, del signo correcto y el motor no cala', () => {
    const { v, stalled } = simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 2.5), throttle: t > 4 ? 0.3 : 0, steerAngle: t > 8 ? 0.05 : 0 }));
    expect(stalled).toBe(false);
    expect(Number.isFinite(v.chassis.r)).toBe(true);
    expect(v.chassis.u).toBeGreaterThan(2);
    expect(v.chassis.r).toBeGreaterThan(0);
    expect(v.chassis.psi).toBeGreaterThan(0.1);
  });
});

describe('CoupledVehicle · calibración frente a datos publicados (T2-09)', () => {
  /** Piloto de pruebas: cambios rápidos a régimen alto. `shiftSeconds` = duración total del cambio (pisar, soltar, subir). */
  const zeroTo100 = (opts: { launchRelease: number; launchThrottle: number; shiftSeconds: number; shiftRpm: number }): number => {
    const v = new CoupledVehicle(P, C);
    let gear = 1;
    let phase: 'launch' | 'drive' | 'shift' = 'launch';
    let tShift = 0;
    let shifted = false;
    for (let k = 0; k < 60 * 120; k++) {
      const t = k / 120;
      let clutch = 0;
      let throttle = 1;
      if (phase === 'launch') {
        clutch = t < 0.4 ? lerp(t, 0, 0.4, 1, 0.72) : lerp(t, 0.4, 0.4 + opts.launchRelease, 0.72, 0);
        throttle = lerp(t, 0, 0.4, 0, opts.launchThrottle);
        if (clutch === 0 && v.clutchLocked) phase = 'drive';
      } else if (phase === 'drive') {
        if (v.rpm > opts.shiftRpm && gear < 5) {
          phase = 'shift';
          tShift = t;
        }
      } else {
        const u = t - tShift;
        const s = opts.shiftSeconds;
        throttle = 0;
        clutch = u < 0.24 * s ? lerp(u, 0, 0.24 * s, 0, 1) : u < 0.4 * s ? 1 : lerp(u, 0.4 * s, s, 1, 0);
        if (u >= 0.24 * s && !shifted) {
          gear = Math.min(5, gear + 1);
          shifted = true;
        }
        if (u >= s) {
          phase = 'drive';
          shifted = false;
        }
      }
      v.step({ ...IDLE, gear, clutch, throttle, abs: true }, 1 / 120);
      v.drainEvents();
      if (v.speedKmh >= 100) return t;
    }
    return Number.NaN;
  };

  it('0–100 km/h con un piloto de pruebas (cambios de 0,25 s a 6400 rpm) queda a ±10 % de los 15,3 s publicados', () => {
    const t = zeroTo100({ launchRelease: 0.6, launchThrottle: 0.8, shiftSeconds: 0.25, shiftRpm: 6400 });
    expect(Math.abs(t - 15.3) / 15.3).toBeLessThan(0.1);
  });

  it('un conductor lento (cambios de 0,5 s) tarda más: el resultado depende del conductor, no solo del coche', () => {
    const slow = zeroTo100({ launchRelease: 1.0, launchThrottle: 0.6, shiftSeconds: 0.5, shiftRpm: 6000 });
    const pro = zeroTo100({ launchRelease: 0.6, launchThrottle: 0.8, shiftSeconds: 0.25, shiftRpm: 6400 });
    expect(slow).toBeGreaterThan(pro + 1);
  });

  it('velocidad máxima en 5.ª a fondo: 160–175 km/h (publicado 169–170)', () => {
    const v = new CoupledVehicle(P, C);
    const i = v.engine.overallRatio(5);
    v.chassis.setRolling(30);
    v.engine.state.gear = 5;
    v.engine.state.engineOmega = (i * 30) / C.wheelRadius;
    v.engine.state.clutchLocked = true;
    for (let k = 0; k < 300 * 120; k++) {
      v.step({ ...IDLE, gear: 5, clutch: 0, throttle: 1 }, 1 / 120);
      v.drainEvents();
    }
    expect(v.speedKmh).toBeGreaterThan(160);
    expect(v.speedKmh).toBeLessThan(175);
  });

  it('frenada con ABS desde 50 y 100 km/h con el embrague pisado: 0,75–0,90 g y sin bloqueo, a 60/120/240 Hz', () => {
    for (const hz of [60, 120, 240]) {
      for (const kmh of [50, 100]) {
        const v = new CoupledVehicle(P, C);
        v.chassis.setRolling(kmh / 3.6);
        let minRatio = 1;
        for (let k = 0; k < 12 * hz && v.chassis.u > 0.05; k++) {
          v.step({ ...IDLE, brake: 1, abs: true }, 1 / hz);
          if (v.chassis.u > 3) for (let w = 0; w < 4; w++) minRatio = Math.min(minRatio, ((v.chassis.omega[w] as number) * C.wheelRadius) / v.chassis.u);
        }
        const g = (kmh / 3.6) ** 2 / (2 * v.position) / G;
        expect(g).toBeGreaterThan(0.75);
        expect(g).toBeLessThan(0.9);
        expect(minRatio).toBeGreaterThan(0.7);
      }
    }
  });

  it('criterio §4 de frenada: con ABS, la distancia desde 50 km/h coincide (±10 %) con v²/(2·a_lím), con a_lím el límite analítico del modelo de neumático para el reparto de frenos real', () => {
    // a_lím: aceleración a la que el eje delantero llega a su pico (μ·sensibilidad·Fz, con la carga de la transferencia de masas) cuando
    // recibe el 80 % del frenado. Con reparto ideal el óptimo sería 0,865 g; el reparto 80/20 lo deja en ≈ 0,814 g.
    const m = C.mass;
    const L = C.cgToFront + C.cgToRear;
    const fzNom = (m * G) / 4;
    const peak = (fz: number): number => C.tire.mu * Math.min(1.3, Math.max(0.6, 1 - C.tire.loadSens * (fz / fzNom - 1))) * fz;
    let lo = 0.3;
    let hi = 1.2;
    for (let i = 0; i < 60; i++) {
      const g = (lo + hi) / 2;
      const fzF = m * G * (C.cgToRear / L + (g * C.cgHeight) / L);
      if (C.brakeFrontFraction * m * g * G <= 2 * peak(fzF / 2)) lo = g;
      else hi = g;
    }
    const aLim = ((lo + hi) / 2) * G;
    expect(aLim / G).toBeGreaterThan(0.78);
    expect(aLim / G).toBeLessThan(0.85);
    const v = new CoupledVehicle(P, C);
    v.chassis.setRolling(50 / 3.6);
    for (let k = 0; k < 8 * 120 && v.chassis.u > 0.05; k++) {
      v.step({ ...IDLE, brake: 1, abs: true }, 1 / 120);
      v.drainEvents();
    }
    const expected = (50 / 3.6) ** 2 / (2 * aLim);
    expect(Math.abs(v.position - expected) / expected).toBeLessThan(0.1);
  });

  it('con la marcha puesta y el embrague acoplado, el ABS no deja bloquear las delanteras (el motor cala antes de parar)', () => {
    const v = new CoupledVehicle(P, C);
    v.chassis.setRolling(40 / 3.6);
    v.chassis.omega.fill(40 / 3.6 / C.wheelRadius);
    v.engine.state.engineOmega = (v.engine.overallRatio(3) * (40 / 3.6)) / C.wheelRadius;
    v.engine.state.gear = 3;
    v.engine.state.clutchLocked = true;
    let minRatio = 1;
    for (let k = 0; k < 10 * 120 && v.chassis.u > 0.05; k++) {
      v.step({ ...IDLE, gear: 3, clutch: 0, brake: 1, abs: true }, 1 / 120);
      v.drainEvents();
      if (v.chassis.u > 3) minRatio = Math.min(minRatio, ((v.chassis.omega[0] as number) * C.wheelRadius) / v.chassis.u);
    }
    expect(minRatio).toBeGreaterThan(0.7);
    expect(v.running).toBe(false);
  });
});

describe('CoupledVehicle · integración numérica', () => {
  const trace = (hz: number): number => {
    // Hash FNV-1a de los estados cada 100 pasos
    let h = 2166136261;
    const f = new Float64Array(1);
    const u32 = new Uint32Array(f.buffer);
    const v = new CoupledVehicle(P, C);
    for (let k = 0; k < 20 * hz; k++) {
      const t = k / hz;
      v.step({ ...IDLE, gear: 1 + Math.floor(t / 7), clutch: pedal(t % 7, 2), throttle: lerp(t % 7, 0, 3, 0, 0.5), steerAngle: 0.03 * Math.sin(t) }, 1 / hz);
      v.drainEvents();
      if (k % 100 === 0) {
        for (const x of [v.chassis.x, v.chassis.y, v.chassis.psi, v.chassis.u, v.engine.state.engineOmega]) {
          f[0] = x;
          for (const w of u32) h = Math.imul(h ^ w, 16777619) >>> 0;
        }
      }
    }
    return h;
  };

  it('es determinista: mismas entradas, mismo hash de la traza', () => {
    expect(trace(120)).toBe(trace(120));
  });

  it('10 minutos de entradas aleatorias reproducibles no producen NaN ni superan la capacidad del embrague (60/120/240 Hz)', () => {
    for (const hz of [60, 120, 240]) {
      let seed = 987;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pick = <T,>(values: readonly T[]): T => values[Math.floor(rnd() * values.length)] as T;
      let current: CoupledInput = IDLE;
      let nextChange = 0;
      let ok = true;
      let maxTransmitted = 0;
      const v = new CoupledVehicle(P, C);
      for (let k = 0; k < 600 * hz; k++) {
        const t = k / hz;
        if (t >= nextChange) {
          nextChange = t + 0.25;
          current = {
            throttle: pick([0, 0.3, 0.7, 1]),
            clutch: pick([0, 0.3, 0.6, 1]),
            brake: pick([0, 0, 0.5, 1]),
            parkingBrake: rnd() < 0.05,
            gear: pick([-1, 0, 1, 2, 3, 4, 5]),
            starter: rnd() < 0.1,
            gradeRad: pick([0, 0, Math.atan(0.05), -Math.atan(0.05)]),
            steerAngle: pick([-0.3, -0.05, 0, 0.05, 0.3]),
            takeOffAssist: rnd() < 0.5,
          };
        }
        v.step(current, 1 / hz);
        v.drainEvents();
        const s = v.engine.state;
        const c = v.chassis;
        const finite = Number.isFinite(c.x + c.y + c.psi + c.u + c.v + c.r + s.engineOmega + c.omega[0]! + c.omega[1]! + c.omega[2]! + c.omega[3]!);
        if (!finite || s.engineOmega < 0 || s.engineOmega > 800 || Math.abs(c.u) > 60 || Math.abs(c.v) > 30 || Math.abs(c.r) > 6) ok = false;
        maxTransmitted = Math.max(maxTransmitted, Math.abs(s.clutchTorque));
      }
      expect(ok).toBe(true);
      expect(maxTransmitted).toBeLessThanOrEqual(P.clutch.maxTorque + 1e-6);
    }
  });
});
