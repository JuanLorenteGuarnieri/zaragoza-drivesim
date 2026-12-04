import { describe, expect, it } from 'vitest';
import { COMPACT_GENERIC } from '../vehicle/params.ts';
import { Powertrain } from '../vehicle/powertrain.ts';
import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import { DEFAULT_DRIVER_SETTINGS, DriverModel, NO_CONTROLS, PEDAL_RATES } from './driver.ts';
import type { DriverControls, DriverSettings } from './driver.ts';

const settings: DriverSettings = DEFAULT_DRIVER_SETTINGS;

describe('DriverModel · pedales', () => {
  it('con tecla pisada el acelerador sube a PEDAL_RATES.throttleRise por segundo', () => {
    const d = new DriverModel();
    d.update(0.1, { ...NO_CONTROLS, throttleKey: true }, settings, 850, true);
    expect(d.throttle).toBeCloseTo(PEDAL_RATES.throttleRise * 0.1, 9);
  });

  it('al soltar la tecla el embrague sube según clutchReleaseSeconds (1,5 s de 1 a 0)', () => {
    const d = new DriverModel();
    const slow = { ...settings, clutchReleaseSeconds: 1.5 };
    for (let k = 0; k < 75; k++) d.update(0.01, NO_CONTROLS, slow, 850, true); // 0,75 s
    expect(d.clutch).toBeCloseTo(0.5, 6);
    for (let k = 0; k < 80; k++) d.update(0.01, NO_CONTROLS, slow, 850, true);
    expect(d.clutch).toBe(0);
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
    const cfg: DriverSettings = { ...settings, clutchReleaseSeconds: 0.8, antiStall };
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
