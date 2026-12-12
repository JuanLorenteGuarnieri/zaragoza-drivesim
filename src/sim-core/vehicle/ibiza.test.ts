import { describe, expect, it } from 'vitest';
import { IBIZA_1_0_MPI } from './params.ts';
import { interpolateCurve, Powertrain, RPM_PER_RAD } from './powertrain.ts';
import type { PowertrainEvent, PowertrainInput } from './powertrain.ts';

const P = IBIZA_1_0_MPI;
const G = 9.80665;
const IDLE: PowertrainInput = { throttle: 0, clutch: 1, brake: 0, parkingBrake: false, gear: 0, starter: false, gradeRad: 0 };
const lerp = (t: number, t0: number, t1: number, a: number, b: number): number => (t <= t0 ? a : t >= t1 ? b : a + ((b - a) * (t - t0)) / (t1 - t0));

/** Pedal de un conductor: rápido hasta el contacto, despacio por él (`biteSeconds`) y rápido al final. */
const pedal = (t: number, biteSeconds: number): number => {
  if (t < 0.3) return 1;
  if (t < 0.7) return 1 - (0.25 * (t - 0.3)) / 0.4;
  if (t < 0.7 + biteSeconds) return 0.75 - (0.4 * (t - 0.7)) / biteSeconds;
  return Math.max(0, 0.35 - (t - 0.7 - biteSeconds));
};

interface Run {
  pt: Powertrain;
  stalled: boolean;
  events: PowertrainEvent[];
}
function simulate(seconds: number, hz: number, ctl: (t: number, pt: Powertrain) => PowertrainInput, pt = new Powertrain(P)): Run {
  const events: PowertrainEvent[] = [];
  for (let k = 0; k < Math.round(seconds * hz); k++) {
    pt.step(ctl(k / hz, pt), 1 / hz);
    events.push(...pt.drainEvents());
  }
  return { pt, events, stalled: events.some((e) => e.type === 'ENGINE_STALL') };
}

describe('Ibiza 1.0 MPI · coherencia con la ficha técnica', () => {
  it('los desarrollos a 1000 rpm coinciden con los publicados (km/h)', () => {
    const published: ReadonlyArray<readonly [number, number]> = [[1, 6.1], [2, 11.8], [3, 19.0], [4, 26.2], [5, 31.2], [-1, 6.7]];
    for (const [gear, kmh] of published) {
      const pt = new Powertrain(P);
      const speed = Math.abs(((1000 / RPM_PER_RAD) * P.vehicle.wheelRadius) / pt.overallRatio(gear)) * 3.6;
      expect(Math.abs(speed - kmh) / kmh).toBeLessThan(0.005);
    }
  });

  it('la curva de par reproduce 93 N·m en 3750–3900 rpm y 59 kW a 6300 rpm (±2 %)', () => {
    expect(interpolateCurve(P.engine.torqueCurve, 3750)).toBeCloseTo(93, 0);
    expect(interpolateCurve(P.engine.torqueCurve, 3900)).toBeCloseTo(93, 0);
    const kw = (interpolateCurve(P.engine.torqueCurve, 6300) * 6300) / RPM_PER_RAD / 1000;
    expect(Math.abs(kw - 59) / 59).toBeLessThan(0.02);
  });

  it('masa, Cx·A y radio de rueda coinciden con la ficha (1110 kg, 0,7029 m², 185/65 R15)', () => {
    expect(P.vehicle.mass).toBe(1110);
    expect(P.vehicle.cdA).toBeCloseTo(0.7029, 3);
    const radius = (15 * 0.0254 + 2 * 0.65 * 0.185) / 2; // llanta + 2 flancos
    expect(Math.abs(P.vehicle.wheelRadius - radius)).toBeLessThan(0.002);
  });

  it('la capacidad del embrague está en el rango de diseño típico (1,4–1,8 × par máximo)', () => {
    const ratio = P.clutch.maxTorque / 93;
    expect(ratio).toBeGreaterThan(1.4);
    expect(ratio).toBeLessThan(1.8);
  });

  it('velocidad máxima en 5.ª cerca de los 169–170 km/h publicados (±5 %)', () => {
    const pt = new Powertrain(P);
    pt.state.gear = 5;
    pt.state.speed = 100 / 3.6;
    pt.state.engineOmega = (pt.state.speed * pt.overallRatio(5)) / P.vehicle.wheelRadius;
    pt.state.clutchLocked = true;
    simulate(300, 60, () => ({ ...IDLE, gear: 5, clutch: 0, throttle: 1 }), pt);
    expect(pt.speedKmh).toBeGreaterThan(160);
    expect(pt.speedKmh).toBeLessThan(178);
  });

  it('0–100 km/h con conductor simulado queda cerca de los 15,3 s publicados (14–19 s)', () => {
    const pt = new Powertrain(P);
    let gear = 1;
    let phase: 'launch' | 'drive' | 'shift' = 'launch';
    let tShift = 0;
    let shifted = false;
    let t100 = Number.NaN;
    for (let k = 0; k < 60 * 120 && Number.isNaN(t100); k++) {
      const t = k / 120;
      let clutch = 0;
      let throttle = 1;
      if (phase === 'launch') {
        clutch = t < 0.4 ? lerp(t, 0, 0.4, 1, 0.72) : lerp(t, 0.4, 1.4, 0.72, 0);
        throttle = lerp(t, 0, 0.4, 0, 0.6);
        if (clutch === 0 && pt.state.clutchLocked) phase = 'drive';
      } else if (phase === 'drive') {
        if (pt.rpm > 6000 && gear < 5) {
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
      pt.step({ ...IDLE, gear, clutch, throttle }, 1 / 120);
      pt.drainEvents();
      if (pt.speedKmh >= 100) t100 = t;
    }
    expect(t100).toBeGreaterThan(14);
    expect(t100).toBeLessThan(19);
  });
});

describe('Ibiza 1.0 MPI · ralentí y salida (lo que reportó el usuario)', () => {
  it('el ralentí en punto muerto se estabiliza en el objetivo (950 ± 40 rpm)', () => {
    const { pt } = simulate(5, 120, () => IDLE);
    expect(Math.abs(pt.rpm - 950)).toBeLessThan(40);
  });

  it('el ralentí no se hunde al principio: el aire base lo mantiene sin esperar al integrador (≥ 920 rpm en los primeros 2 s)', () => {
    let minRpm = Number.POSITIVE_INFINITY;
    const pt = new Powertrain(P);
    for (let k = 0; k < 240; k++) {
      pt.step(IDLE, 1 / 120);
      minRpm = Math.min(minRpm, pt.rpm);
    }
    expect(minRpm).toBeGreaterThan(920);
  });

  it('sale en llano sin acelerar si pasa despacio por el contacto, y acaba a ~6 km/h cerca del ralentí', () => {
    for (const bite of [1.5, 2.5, 4]) {
      const { pt, stalled } = simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, bite) }));
      expect(stalled).toBe(false);
      expect(pt.speedKmh).toBeGreaterThan(4.5); // publicado: 6,1 km/h a 1000 rpm en 1.ª
      expect(pt.speedKmh).toBeLessThan(7.5);
      expect(pt.rpm).toBeGreaterThan(800);
      expect(pt.rpm).toBeLessThan(1150); // la ayuda de arranque se retira al acoplar
    }
  });

  it('también sale sin acelerar con una cuesta suave del 3 %', () => {
    const { stalled, pt } = simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 3), gradeRad: Math.atan(0.03) }));
    expect(stalled).toBe(false);
    expect(pt.speedKmh).toBeGreaterThan(4.5);
  });

  it('sin la ayuda de arranque de la centralita esa misma salida cala', () => {
    const { stalled } = simulate(14, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 2.5), takeOffAssist: false }));
    expect(stalled).toBe(true);
  });

  it('en una cuesta del 10 % no despega sin acelerar (cala o retrocede)', () => {
    const { stalled, pt } = simulate(8, 120, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 3), gradeRad: Math.atan(0.1) }));
    expect(stalled || pt.state.position < 0).toBe(true);
  });

  it('soltar el embrague de golpe cala en 1.ª, 2.ª y 3.ª, con y sin ayuda', () => {
    for (const gear of [1, 2, 3]) {
      for (const takeOffAssist of [true, false]) {
        const { stalled } = simulate(2, 120, (t) => ({ ...IDLE, gear, clutch: Math.max(0, 1 - t / 0.3), takeOffAssist }));
        expect(stalled).toBe(true);
      }
    }
  });
});

describe('Ibiza 1.0 MPI · pendiente, frenada y robustez numérica', () => {
  /** Arranque en pendiente del 10 % con conductor realimentado por rpm. */
  const hillStart = (hz: number, handbrake: boolean) => {
    const grade = Math.atan(0.1);
    const pt = new Powertrain(P);
    const slopeTorque = (P.vehicle.mass * G * Math.sin(grade) * P.vehicle.wheelRadius) / (pt.overallRatio(1) * P.gearbox.efficiency);
    let released = !handbrake;
    let clutch = 1;
    let minPosition = 0;
    const dt = 1 / hz;
    const run = simulate(
      12,
      hz,
      (t, p) => {
        if (clutch > 0.74) clutch -= 0.8 * dt;
        else if (p.rpm > 1700) clutch -= 0.1 * dt;
        else if (p.rpm < 1300) clutch += 0.08 * dt;
        clutch = Math.min(1, Math.max(0, clutch));
        if (!released && Math.abs(p.state.clutchTorque) > 1.15 * slopeTorque) released = true;
        minPosition = Math.min(minPosition, p.state.position);
        return { ...IDLE, gear: 1, clutch, throttle: Math.min(0.6, t * 1.5), parkingBrake: !released, gradeRad: grade };
      },
      pt,
    );
    return { ...run, minPosition };
  };

  it('arranque en pendiente del 10 % con freno de mano: sin retroceso ni calado, a 60/120/240 Hz', () => {
    for (const hz of [60, 120, 240]) {
      const r = hillStart(hz, true);
      expect(r.stalled).toBe(false);
      expect(r.minPosition).toBeGreaterThan(-0.05);
      expect(r.pt.speedKmh).toBeGreaterThan(10);
    }
  });

  it('el mismo arranque sin freno de mano retrocede de forma medible', () => {
    expect(hillStart(120, false).minPosition).toBeLessThan(-0.3);
  });

  it('frena en seco desde 50 km/h cerca de v²/(2·μ·g)', () => {
    const pt = new Powertrain(P);
    const v0 = 50 / 3.6;
    pt.state.speed = v0;
    simulate(4, 120, () => ({ ...IDLE, brake: 1 }), pt);
    const expected = (v0 * v0) / (2 * P.vehicle.mu * G);
    expect(Math.abs(pt.state.position - expected) / expected).toBeLessThan(0.08);
  });

  it('la salida lenta da el mismo resultado a 60, 120 y 240 Hz', () => {
    const speeds = [60, 120, 240].map((hz) => simulate(8, hz, (t) => ({ ...IDLE, gear: 1, clutch: pedal(t, 3) })).pt.speedKmh);
    for (const v of speeds) expect(Math.abs(v - (speeds[1] ?? 0)) / (speeds[1] ?? 1)).toBeLessThan(0.05);
  });

  it('10 minutos de entradas aleatorias reproducibles no producen NaN ni superan la capacidad del embrague', () => {
    for (const hz of [60, 120, 240]) {
      let seed = 987;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pick = <T>(values: readonly T[]): T => values[Math.floor(rnd() * values.length)] as T;
      let current: PowertrainInput = IDLE;
      let nextChange = 0;
      let ok = true;
      let maxTransmitted = 0;
      const pt = new Powertrain(P);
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
            gradeRad: 0,
            takeOffAssist: rnd() < 0.5,
          };
        }
        pt.step(current, 1 / hz);
        pt.drainEvents();
        const s = pt.state;
        if (!Number.isFinite(s.speed + s.engineOmega + s.position) || s.engineOmega < 0 || s.engineOmega > 800 || s.speed < -40 || s.speed > 80) ok = false;
        maxTransmitted = Math.max(maxTransmitted, Math.abs(s.clutchTorque));
      }
      expect(ok).toBe(true);
      expect(maxTransmitted).toBeLessThanOrEqual(P.clutch.maxTorque + 1e-6);
    }
  });
});
