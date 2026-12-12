import { describe, expect, it } from 'vitest';
import { COMPACT_GENERIC } from '../vehicle/params.ts';
import { Powertrain } from '../vehicle/powertrain.ts';
import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import { DEFAULT_DRIVER_SETTINGS, DriverModel, NO_CONTROLS, PEDAL_RATES, STEER_MAX_ANGLE, steerLimit } from './driver.ts';
import type { DriverControls, DriverSettings } from './driver.ts';

const settings: DriverSettings = DEFAULT_DRIVER_SETTINGS;

describe('DriverModel · pedales', () => {
  it('con tecla pisada el acelerador sube a PEDAL_RATES.throttleRise por segundo', () => {
    const d = new DriverModel();
    d.update(0.1, { ...NO_CONTROLS, throttleKey: true }, settings, 850, true);
    expect(d.throttle).toBeCloseTo(PEDAL_RATES.throttleRise * 0.1, 9);
  });

  it('al soltar la tecla el pedal pasa deprisa fuera del contacto y despacio por la zona de contacto', () => {
    const d = new DriverModel({ from: 0.35, to: 0.75 });
    const cfg = { ...settings, clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5 };
    let tEnterBite = Number.NaN;
    let tLeaveBite = Number.NaN;
    let tZero = Number.NaN;
    const dt = 0.001;
    for (let k = 0; k < 5000; k++) {
      d.update(dt, NO_CONTROLS, cfg, 950, true);
      const t = (k + 1) * dt;
      if (Number.isNaN(tEnterBite) && d.clutch <= 0.75) tEnterBite = t;
      if (Number.isNaN(tLeaveBite) && d.clutch <= 0.35) tLeaveBite = t;
      if (Number.isNaN(tZero) && d.clutch === 0) tZero = t;
    }
    expect(tEnterBite).toBeCloseTo(0.25, 1); // 1 → 0,75 a 1 pedal/s
    expect(tLeaveBite - tEnterBite).toBeCloseTo(2.5, 1); // el contacto se recorre en clutchBiteSeconds
    expect(tZero - tLeaveBite).toBeCloseTo(0.35, 1); // 0,35 → 0 a 1 pedal/s
  });

  it('el valor analógico (deslizador) tiene prioridad sobre la tecla y se satura a 0..1', () => {
    const d = new DriverModel();
    d.update(0.01, { ...NO_CONTROLS, clutchKey: true, clutchAnalog: 0.4 }, settings, 850, true);
    expect(d.clutch).toBe(0.4);
    d.update(0.01, { ...NO_CONTROLS, brakeAnalog: 7 }, settings, 850, true);
    expect(d.brake).toBe(1);
  });
});

describe('DriverModel · cambios de marcha', () => {
  it('rechaza cambiar de marcha sin embrague y lo acepta con él pisado', () => {
    const d = new DriverModel();
    d.clutch = 0.2;
    expect(d.requestGear(1, 0, settings)).toBe('needs-clutch');
    expect(d.gear).toBe(0);
    d.clutch = 0.9;
    expect(d.requestGear(1, 0, settings)).toBe('ok');
    expect(d.gear).toBe(1);
  });

  it('el punto muerto siempre se puede engranar y la ayuda puede desactivarse', () => {
    const d = new DriverModel();
    d.gear = 3;
    d.clutch = 0;
    expect(d.requestGear(0, 10, settings)).toBe('ok');
    expect(d.requestGear(2, 10, { ...settings, requireClutchToShift: false })).toBe('ok');
  });

  it('no deja meter la marcha atrás en movimiento', () => {
    const d = new DriverModel();
    d.clutch = 1;
    expect(d.requestGear(-1, 3, settings)).toBe('reverse-while-moving');
    expect(d.requestGear(-1, 0.1, settings)).toBe('ok');
    expect(d.gear).toBe(-1);
  });
});

describe('DriverModel · ayuda anticalado (integrada con el tren motriz)', () => {
  /** Salida con el pedal soltado demasiado rápido y poco acelerador: el caso típico de calado. */
  const hurriedLaunch = (antiStall: boolean): { stalled: boolean; speed: number } => {
    const pt = new Powertrain(COMPACT_GENERIC);
    const d = new DriverModel();
    d.gear = 1;
    const cfg: DriverSettings = { ...settings, clutchReleaseSeconds: 0.8, clutchBiteSeconds: 0.5, antiStall };
    const dt = 1 / 120;
    const events: PowertrainEvent[] = [];
    for (let k = 0; k < 6 * 120; k++) {
      const t = k * dt;
      const controls: DriverControls = { ...NO_CONTROLS, clutchKey: t < 0.3, throttleKey: t > 0.2 && t < 0.4 };
      d.update(dt, controls, cfg, pt.rpm, pt.state.running);
      pt.step(d.toInput(0), dt);
      events.push(...pt.drainEvents());
    }
    return { stalled: events.some((e) => e.type === 'ENGINE_STALL'), speed: pt.state.speed };
  };

  it('sin ayuda esa salida cala; con ayuda no cala y el coche se mueve', () => {
    expect(hurriedLaunch(false).stalled).toBe(true);
    const assisted = hurriedLaunch(true);
    expect(assisted.stalled).toBe(false);
    expect(assisted.speed).toBeGreaterThan(0.2);
  });

  it('la ayuda no actúa en punto muerto ni con el motor parado', () => {
    const d = new DriverModel();
    d.gear = 0;
    d.update(0.1, NO_CONTROLS, { ...settings, antiStall: true }, 300, true);
    expect(d.antiStallAssist).toBe(0);
    d.gear = 1;
    d.update(0.1, NO_CONTROLS, { ...settings, antiStall: true }, 0, false);
    expect(d.antiStallAssist).toBe(0);
  });
});

describe('DriverModel · dirección y entrada acoplada', () => {
  const left: DriverControls = { ...NO_CONTROLS, steerLeftKey: true };
  const right: DriverControls = { ...NO_CONTROLS, steerRightKey: true };

  it('con la tecla izquierda el volante sube hacia +1 a steerRise por segundo (parado) y la derecha hacia −1', () => {
    const d = new DriverModel();
    d.update(0.1, left, settings, 850, true, 0);
    expect(d.steer).toBeCloseTo(PEDAL_RATES.steerRise * 0.1, 9);
    const e = new DriverModel();
    e.update(0.1, right, settings, 850, true, 0);
    expect(e.steer).toBeCloseTo(-PEDAL_RATES.steerRise * 0.1, 9);
  });

  it('llega al tope (±1) sin pasarse y al soltar vuelve al centro sin oscilar', () => {
    const d = new DriverModel();
    for (let k = 0; k < 100; k++) d.update(0.05, left, settings, 850, true, 0);
    expect(d.steer).toBe(1);
    let prev = d.steer;
    for (let k = 0; k < 100; k++) {
      d.update(0.05, NO_CONTROLS, settings, 850, true, 0);
      expect(d.steer).toBeLessThanOrEqual(prev);
      expect(d.steer).toBeGreaterThanOrEqual(0);
      prev = d.steer;
    }
    expect(d.steer).toBe(0);
  });

  it('con ambas teclas se anulan y el analógico manda sobre las teclas', () => {
    const d = new DriverModel();
    d.update(0.2, { ...NO_CONTROLS, steerLeftKey: true, steerRightKey: true }, settings, 850, true, 0);
    expect(d.steer).toBe(0);
    d.update(0.2, { ...left, steerAnalog: -0.4 }, settings, 850, true, 0);
    expect(d.steer).toBe(-0.4);
    d.update(0.2, { ...NO_CONTROLS, steerAnalog: 7 }, settings, 850, true, 0);
    expect(d.steer).toBe(1); // se recorta
  });

  it('la autoridad de dirección cae con la velocidad: δmax = 0,55/(1+(v/9)²), y el volante con teclas se mueve más despacio', () => {
    expect(steerLimit(0)).toBe(STEER_MAX_ANGLE);
    expect(steerLimit(9)).toBeCloseTo(STEER_MAX_ANGLE / 2, 9);
    expect(steerLimit(28)).toBeLessThan(0.07); // 100 km/h: menos de 4°
    const slow = new DriverModel();
    const fast = new DriverModel();
    slow.update(0.1, left, settings, 850, true, 0);
    fast.update(0.1, left, settings, 850, true, 30);
    expect(fast.steer).toBeLessThan(slow.steer / 2);
    for (let k = 0; k < 100; k++) fast.update(0.05, left, settings, 850, true, 28);
    expect(fast.steerAngle).toBeCloseTo(steerLimit(28), 9);
  });

  it('toCoupledInput incluye el ángulo de dirección, el ABS y la entrada del tren motriz', () => {
    const d = new DriverModel();
    for (let k = 0; k < 50; k++) d.update(0.05, left, settings, 850, true, 0);
    d.throttle = 0.4;
    const i = d.toCoupledInput(0.05, true, false);
    expect(i.steerAngle).toBeCloseTo(STEER_MAX_ANGLE, 9);
    expect(i.abs).toBe(false);
    expect(i.throttle).toBe(0.4);
    expect(i.gradeRad).toBe(0.05);
    expect(d.toCoupledInput(0).abs).toBe(true); // por defecto con ABS
  });
});
