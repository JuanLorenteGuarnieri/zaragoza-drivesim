import { describe, expect, it } from 'vitest';
import { COMPACT_GENERIC } from './params.ts';
import { Powertrain, RAD_PER_RPM, RPM_PER_RAD } from './powertrain.ts';
import type { PowertrainEvent, PowertrainInput } from './powertrain.ts';

const G = 9.80665;
const IDLE: PowertrainInput = { throttle: 0, clutch: 1, brake: 0, parkingBrake: false, gear: 0, starter: false, gradeRad: 0 };

type Controller = (t: number, pt: Powertrain) => PowertrainInput;

/** Ejecuta `seconds` de simulación a `hz` y devuelve todos los eventos emitidos. */
function run(pt: Powertrain, hz: number, seconds: number, ctl: Controller, each?: (t: number) => void): PowertrainEvent[] {
  const dt = 1 / hz;
  const n = Math.round(seconds * hz);
  const events: PowertrainEvent[] = [];
  for (let k = 0; k < n; k++) {
    const t = k * dt;
    pt.step(ctl(t, pt), dt);
    events.push(...pt.drainEvents());
    each?.(t);
  }
  return events;
}

const lerp = (t: number, t0: number, t1: number, a: number, b: number): number =>
  t <= t0 ? a : t >= t1 ? b : a + ((b - a) * (t - t0)) / (t1 - t0);
const types = (events: PowertrainEvent[]): string[] => events.map((e) => e.type);

/** Salida suave en 1.ª: baja el pedal hasta el punto de contacto y lo suelta despacio. */
const smoothLaunch =
  (releaseSeconds: number, throttleMax = 0.5): Controller =>
  (t) => ({
    ...IDLE,
    gear: 1,
    clutch: t < 0.4 ? lerp(t, 0, 0.4, 1, 0.72) : lerp(t, 0.4, 0.4 + releaseSeconds, 0.72, 0.35),
    throttle: lerp(t, 0, 0.5, 0, throttleMax),
  });

/** Arranque en pendiente con conductor simulado: mantiene las rpm sobre el punto de contacto y suelta el freno de mano cuando el embrague ya sostiene el coche. */
function hillStart(grade: number, handbrake: boolean, hz: number) {
  const params = COMPACT_GENERIC;
  const pt = new Powertrain(params);
  const i = pt.overallRatio(1);
  const slopeTorque = (params.vehicle.mass * G * Math.sin(grade) * params.vehicle.wheelRadius) / (i * params.gearbox.efficiency);
  let released = !handbrake;
  let clutch = 1;
  let minPosition = 0;
  const dt = 1 / hz;
  const events = run(
    pt,
    hz,
    12,
    (t, p) => {
      if (clutch > 0.74) clutch -= 0.8 * dt;
      else if (p.rpm > 1500) clutch -= 0.1 * dt;
      else if (p.rpm < 1150) clutch += 0.08 * dt;
      clutch = Math.min(1, Math.max(0, clutch));
      if (!released && Math.abs(p.state.clutchTorque) > 1.15 * slopeTorque) released = true;
      return { ...IDLE, gear: 1, clutch, throttle: Math.min(0.55, t * 1.5), parkingBrake: !released, gradeRad: grade };
    },
    () => {
      minPosition = Math.min(minPosition, pt.state.position);
    },
  );
  return { pt, events, minPosition };
}

describe('Powertrain · motor y arranque', () => {
  it('arranca en punto muerto y estabiliza el ralentí', () => {
    const pt = new Powertrain(COMPACT_GENERIC, { running: false, engineOmega: 0 });
    const events = run(pt, 120, 5, (t) => ({ ...IDLE, starter: t < 1.2 }));
    expect(types(events)).toContain('ENGINE_START');
    expect(pt.state.running).toBe(true);
    expect(Math.abs(pt.rpm - COMPACT_GENERIC.engine.idleRpm)).toBeLessThan(80);
  });

  it('no arranca con marcha puesta y el embrague suelto (seguro de arranque)', () => {
    const pt = new Powertrain(COMPACT_GENERIC, { running: false, engineOmega: 0 });
    run(pt, 120, 3, () => ({ ...IDLE, gear: 1, clutch: 0, starter: true }));
    expect(pt.state.running).toBe(false);
  });

  it('en punto muerto a fondo llega al limitador y emite REV_LIMIT', () => {
    const pt = new Powertrain(COMPACT_GENERIC);
    let maxRpm = 0;
    const events = run(pt, 120, 4, () => ({ ...IDLE, throttle: 1 }), () => {
      maxRpm = Math.max(maxRpm, pt.rpm);
    });
    expect(types(events)).toContain('REV_LIMIT');
    expect(maxRpm).toBeLessThan(COMPACT_GENERIC.engine.limiterRpm * 1.05);
  });
});

describe('Powertrain · embrague, calado y salida', () => {
  it('cala al soltar el embrague de golpe en 3.ª sin acelerar', () => {
    const pt = new Powertrain(COMPACT_GENERIC);
    const events = run(pt, 120, 2, (t) => ({ ...IDLE, gear: 3, clutch: Math.max(0, 1 - t / 0.2) }));
    expect(types(events)).toContain('ENGINE_STALL');
    expect(pt.state.running).toBe(false);
    const stall = events.find((e) => e.type === 'ENGINE_STALL');
    expect(stall === undefined ? 99 : stall.t).toBeLessThan(1);
  });

  it('sale suavemente en 1.ª sin calar y acaba con el embrague acoplado', () => {
    const pt = new Powertrain(COMPACT_GENERIC);
    const events = run(pt, 120, 8, smoothLaunch(2.4));
    expect(types(events)).not.toContain('ENGINE_STALL');
    expect(pt.state.speed).toBeGreaterThan(4);
    expect(pt.state.clutchLocked).toBe(true);
  });

  it('con poco acelerador y embrague rápido la salida cala', () => {
    const pt = new Powertrain(COMPACT_GENERIC);
    const events = run(pt, 120, 4, smoothLaunch(2.4, 0.35));
    expect(types(events)).toContain('ENGINE_STALL');
  });

  it('el embrague desliza si su capacidad es menor que el par del motor (nunca transmite más que Tcap)', () => {
    const params = COMPACT_GENERIC;
    const pt = new Powertrain(params);
    const i = pt.overallRatio(2);
    const speed = 8;
    pt.state.gear = 2;
    pt.state.speed = speed;
    pt.state.engineOmega = (speed * i) / params.vehicle.wheelRadius;
    pt.state.clutchLocked = true;
    const clutchPedal = 0.6; // capacidad ≈ 79 N·m < par a fondo ≈ 110 N·m
    const engagement = 1 - clutchPedal;
    const x = (engagement - params.clutch.touchPoint) / (params.clutch.fullPoint - params.clutch.touchPoint);
    const tcap = params.clutch.maxTorque * (x * x * (3 - 2 * x));
    let maxTransmitted = 0;
    run(pt, 120, 0.5, () => ({ ...IDLE, gear: 2, clutch: clutchPedal, throttle: 1 }), () => {
      maxTransmitted = Math.max(maxTransmitted, Math.abs(pt.state.clutchTorque));
    });
    const transmissionRpm = ((pt.state.speed * i) / params.vehicle.wheelRadius) * RPM_PER_RAD;
    expect(pt.rpm - transmissionRpm).toBeGreaterThan(150); // el motor se embala sobre la caja
    expect(maxTransmitted).toBeLessThanOrEqual(tcap + 1e-6);
    expect(pt.state.speed - speed).toBeLessThan(0.8); // la aceleración está limitada por Tcap
  });

  it('al perder el bloqueo, el primer subpaso respeta la capacidad del embrague (deslizamiento inicial exactamente 0)', () => {
    const params = COMPACT_GENERIC;
    const pt = new Powertrain(params);
    const i = pt.overallRatio(2);
    const speed = 8;
    pt.state.gear = 2;
    pt.state.speed = speed;
    pt.state.engineOmega = (speed * i) / params.vehicle.wheelRadius; // ωmotor == ωcaja exactamente
    pt.state.clutchLocked = true;
    // Pedal casi en el punto de contacto: Tcap ≈ 0,45 N·m frente a ~110 N·m de par motor.
    pt.step({ ...IDLE, gear: 2, clutch: 0.74, throttle: 1 }, 1 / 240, 1);
    // Con la capacidad respetada la ganancia de velocidad es ~3e-5 m/s; si se ignorara, ~7e-3 m/s.
    expect(pt.state.speed - speed).toBeLessThan(1e-3);
  });

  it('el freno motor decelera más que rodar en punto muerto', () => {
    const decel = (gear: number): number => {
      const pt = new Powertrain(COMPACT_GENERIC);
      const v0 = 16.7; // ≈ 60 km/h
      const i = pt.overallRatio(gear);
      pt.state.gear = gear;
      pt.state.speed = v0;
      pt.state.engineOmega = gear === 0 ? 150 : (v0 * i) / COMPACT_GENERIC.vehicle.wheelRadius;
      pt.state.clutchLocked = gear !== 0;
      run(pt, 120, 2, () => ({ ...IDLE, gear, clutch: gear === 0 ? 1 : 0 }));
      return v0 - pt.state.speed;
    };
    expect(decel(3)).toBeGreaterThan(decel(0) * 1.5);
  });
});

describe('Powertrain · frenada y pendiente', () => {
  it('frena en seco desde 50 km/h cerca de v²/(2·μ·g)', () => {
    const pt = new Powertrain(COMPACT_GENERIC);
    const v0 = 50 / 3.6;
    pt.state.speed = v0;
    run(pt, 120, 4, () => ({ ...IDLE, brake: 1 }));
    const expected = (v0 * v0) / (2 * COMPACT_GENERIC.vehicle.mu * G);
    expect(Math.abs(pt.state.position - expected) / expected).toBeLessThan(0.08);
    expect(pt.state.speed).toBe(0);
  });

  it('el freno de estacionamiento sostiene en un 10 % y sin él el coche retrocede', () => {
    const grade = Math.atan(0.1);
    const held = new Powertrain(COMPACT_GENERIC);
    run(held, 120, 3, () => ({ ...IDLE, parkingBrake: true, gradeRad: grade }));
    expect(Math.abs(held.state.position)).toBeLessThan(1e-6);

    const rolling = new Powertrain(COMPACT_GENERIC);
    run(rolling, 120, 1, () => ({ ...IDLE, gear: 1, gradeRad: grade }));
    expect(rolling.state.position).toBeLessThan(-0.3);
  });

  it('arranque en pendiente del 10 % con freno de mano: sin retroceso, sin calado y acaba avanzando', () => {
    const { pt, events, minPosition } = hillStart(Math.atan(0.1), true, 120);
    expect(types(events)).not.toContain('ENGINE_STALL');
    expect(minPosition).toBeGreaterThan(-0.05);
    expect(pt.state.speed).toBeGreaterThan(3);
  });

  it('el mismo arranque sin freno de mano provoca un retroceso medible', () => {
    const { minPosition } = hillStart(Math.atan(0.1), false, 120);
    expect(minPosition).toBeLessThan(-0.3);
  });
});

describe('Powertrain · integración numérica', () => {
  const launchAt = (hz: number) => {
    const pt = new Powertrain(COMPACT_GENERIC);
    run(pt, hz, 7, smoothLaunch(2.4));
    return pt.state.speed;
  };

  it('da resultados equivalentes a 60, 120 y 240 Hz', () => {
    const v60 = launchAt(60);
    const v120 = launchAt(120);
    const v240 = launchAt(240);
    expect(Math.abs(v60 - v120) / v120).toBeLessThan(0.03);
    expect(Math.abs(v240 - v120) / v120).toBeLessThan(0.03);

    const h60 = hillStart(Math.atan(0.1), true, 60).pt.state.position;
    const h240 = hillStart(Math.atan(0.1), true, 240).pt.state.position;
    expect(Math.abs(h60 - h240) / h240).toBeLessThan(0.15);
  });

  it('es determinista: mismas entradas, mismo estado', () => {
    const a = new Powertrain(COMPACT_GENERIC);
    const b = new Powertrain(COMPACT_GENERIC);
    run(a, 120, 6, smoothLaunch(2.4));
    run(b, 120, 6, smoothLaunch(2.4));
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('10 minutos de entradas aleatorias reproducibles no producen NaN ni divergen (60/120/240 Hz)', () => {
    for (const hz of [60, 120, 240]) {
      let seed = 12345;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pick = <T>(values: readonly T[]): T => values[Math.floor(rnd() * values.length)] as T;
      let current: PowertrainInput = IDLE;
      let nextChange = 0;
      const pt = new Powertrain(COMPACT_GENERIC);
      let ok = true;
      let maxTransmitted = 0;
      run(
        pt,
        hz,
        600,
        (t) => {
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
            };
          }
          return current;
        },
        () => {
          const s = pt.state;
          const finite = Number.isFinite(s.speed) && Number.isFinite(s.engineOmega) && Number.isFinite(s.position);
          if (!finite || s.engineOmega < 0 || s.engineOmega > 800 || s.speed < -40 || s.speed > 80) ok = false;
          maxTransmitted = Math.max(maxTransmitted, Math.abs(s.clutchTorque));
        },
      );
      expect(ok).toBe(true);
      expect(maxTransmitted).toBeLessThanOrEqual(COMPACT_GENERIC.clutch.maxTorque + 1e-6);
    }
  });
});

describe('Powertrain · utilidades', () => {
  it('RPM y rad/s son inversas', () => {
    expect(RPM_PER_RAD * RAD_PER_RPM).toBeCloseTo(1, 12);
  });
});
