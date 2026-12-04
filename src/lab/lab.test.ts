import { describe, expect, it } from 'vitest';
import { NO_CONTROLS } from '../sim-core/index.ts';
import type { DriverControls } from '../sim-core/index.ts';
import { actionForCode, controlsFromHeldKeys, NO_ANALOG } from './keys.ts';
import { parseHashRoute } from './route.ts';
import { LabSession } from './session.ts';
import type { LabSettings } from './session.ts';

const settings: LabSettings = { clutchReleaseSeconds: 1.5, requireClutchToShift: true, antiStall: false, gradePercent: 0 };

/** Ejecuta `seconds` simulando fotogramas de `fps`, con los controles que devuelva `ctl`. */
function play(session: LabSession, seconds: number, fps: number, ctl: (t: number) => DriverControls, cfg: LabSettings = settings): void {
  const n = Math.round(seconds * fps);
  for (let k = 0; k < n; k++) session.frame(1 / fps, ctl(k / fps), cfg);
}

describe('ruta por hash', () => {
  it('#/lab abre el banco de pruebas; el resto, la portada', () => {
    expect(parseHashRoute('#/lab')).toBe('lab');
    expect(parseHashRoute('#lab')).toBe('lab');
    expect(parseHashRoute('#/LAB/')).toBe('lab');
    expect(parseHashRoute('')).toBe('home');
    expect(parseHashRoute('#/otra')).toBe('home');
  });
});

describe('teclas', () => {
  it('reconoce las acciones por KeyboardEvent.code', () => {
    expect(actionForCode('ArrowUp')?.type).toBe('throttle');
    expect(actionForCode('ShiftLeft')?.type).toBe('clutch');
    expect(JSON.stringify(actionForCode('Digit3'))).toBe(JSON.stringify({ type: 'gear', gear: 3 }));
    expect(actionForCode('KeyZ')).toBe(null);
  });

  it('convierte teclas mantenidas y deslizadores en controles', () => {
    const c = controlsFromHeldKeys(new Set(['KeyW', 'ShiftLeft']), { ...NO_ANALOG, brake: 0.3 });
    expect(c.throttleKey).toBe(true);
    expect(c.clutchKey).toBe(true);
    expect(c.brakeKey).toBe(false);
    expect(c.brakeAnalog).toBe(0.3);
    expect(c.starter).toBe(false);
  });
});

describe('LabSession', () => {
  it('el tiempo simulado sigue al tiempo real aunque cambien los fps', () => {
    for (const fps of [30, 60, 144]) {
      const s = new LabSession();
      play(s, 5, fps, () => NO_CONTROLS);
      expect(Math.abs(s.snapshot().time - 5)).toBeLessThan(0.02);
    }
  });

  it('arranca el motor parado manteniendo el arranque en punto muerto', () => {
    const s = new LabSession({ engineRunning: false });
    expect(s.snapshot().running).toBe(false);
    expect(s.snapshot().hint).toContain('Intro');
    play(s, 2, 60, (t) => ({ ...NO_CONTROLS, starter: t < 1.2 }));
    const snap = s.snapshot();
    expect(snap.running).toBe(true);
    expect(snap.starts).toBe(1);
    expect(Math.abs(snap.rpm - 850)).toBeLessThan(120);
  });

  it('cuenta los calados al soltar el embrague de golpe en 3.ª', () => {
    const s = new LabSession();
    play(s, 0.3, 60, () => ({ ...NO_CONTROLS, clutchKey: true }));
    expect(s.requestGear(3)).toBe('ok');
    play(s, 2, 60, () => ({ ...NO_CONTROLS }), { ...settings, clutchReleaseSeconds: 0.2 });
    const snap = s.snapshot();
    expect(snap.stalls).toBe(1);
    expect(snap.running).toBe(false);
    expect(snap.log.some((l) => l.text.includes('Calado'))).toBe(true);
  });

  it('rechaza un cambio sin embrague, lo anota y lo cuenta', () => {
    const s = new LabSession();
    play(s, 2, 60, () => NO_CONTROLS); // el embrague queda suelto
    expect(s.requestGear(1)).toBe('needs-clutch');
    const sum = s.summary();
    expect(sum.session.rejectedShifts).toBe(1);
    expect(s.snapshot().gear).toBe(0);
  });

  it('el cambio secuencial sube y baja sin llegar a marcha atrás', () => {
    const s = new LabSession();
    play(s, 0.5, 60, () => ({ ...NO_CONTROLS, clutchKey: true }));
    s.shiftSequential(1);
    s.shiftSequential(1);
    expect(s.snapshot().gear).toBe(2);
    s.shiftSequential(-1);
    s.shiftSequential(-1);
    s.shiftSequential(-1);
    expect(s.snapshot().gear).toBe(0);
  });

  it('mide el retroceso en una cuesta sin freno ni embrague', () => {
    const s = new LabSession();
    play(s, 0.4, 60, () => ({ ...NO_CONTROLS, clutchKey: true }));
    s.requestGear(1);
    play(s, 1, 60, () => ({ ...NO_CONTROLS, clutchKey: true }), { ...settings, gradePercent: 10 });
    expect(s.snapshot().rollbackM).toBeGreaterThan(0.3);
    expect(s.summary().session.rollbackM).toBeGreaterThan(0.3);
  });

  it('registra el coste de física con el reloj inyectado y percentiles de fotograma', () => {
    let clock = 0;
    const s = new LabSession({ now: () => (clock += 0.01) }); // cada llamada avanza 0,01 ms → 10 µs por paso
    play(s, 2, 60, () => NO_CONTROLS);
    const sum = s.summary();
    expect(sum.perf.avgStepMicros).toBeCloseTo(10, 0);
    expect(sum.perf.frames).toBe(120);
    expect(sum.perf.frameP95Ms).toBeCloseTo(16.67, 1);
    expect(sum.physicsHz).toBe(120);
  });

  it('reiniciar deja la sesión limpia', () => {
    const s = new LabSession();
    play(s, 0.3, 60, () => ({ ...NO_CONTROLS, clutchKey: true }));
    s.requestGear(2);
    s.reset(false);
    const snap = s.snapshot();
    expect(snap.gear).toBe(0);
    expect(snap.running).toBe(false);
    expect(snap.stalls).toBe(0);
    expect(s.summary().session.seconds).toBe(0);
  });
});
