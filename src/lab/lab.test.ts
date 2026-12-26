import { describe, expect, it } from 'vitest';
import { NO_CONTROLS } from '../sim-core/index.ts';
import type { DriverControls } from '../sim-core/index.ts';
import { actionForCode, controlsFromHeldKeys, NO_ANALOG } from './keys.ts';
import { parseHashRoute } from './route.ts';
import { LabSession } from './session.ts';
import { buildTownView, signLabel } from './town-view.ts';
import type { LabSettings } from './session.ts';

const settings: LabSettings = { clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5, takeOffAssist: true, requireClutchToShift: true, antiStall: false, gradePercent: 0 };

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
    expect(parseHashRoute('#/bench')).toBe('bench');
    expect(parseHashRoute('')).toBe('home');
    expect(parseHashRoute('#/otra')).toBe('home');
  });
});

describe('teclas', () => {
  it('reconoce las acciones por KeyboardEvent.code', () => {
    expect(actionForCode('ArrowUp')?.type).toBe('throttle');
    expect(actionForCode('ShiftLeft')?.type).toBe('clutch');
    expect(JSON.stringify(actionForCode('Digit3'))).toBe(JSON.stringify({ type: 'gear', gear: 3 }));
    expect(actionForCode('KeyZ')).toEqual({ type: 'indicator', side: 'left' });
    expect(actionForCode('KeyP')).toBe(null);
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
    expect(Math.abs(snap.rpm - 950)).toBeLessThan(120);
  });

  it('cuenta los calados al soltar el embrague de golpe en 3.ª', () => {
    const s = new LabSession();
    play(s, 0.3, 60, () => ({ ...NO_CONTROLS, clutchKey: true }));
    expect(s.requestGear(3)).toBe('ok');
    play(s, 2, 60, () => ({ ...NO_CONTROLS }), { ...settings, clutchReleaseSeconds: 0.2, clutchBiteSeconds: 0.3 });
    const snap = s.snapshot();
    expect(snap.stalls).toBe(1);
    expect(snap.running).toBe(false);
    expect(snap.log.some((l) => l.text.includes('Calado'))).toBe(true);
  });

  it('rechaza un cambio sin embrague, lo anota y lo cuenta', () => {
    const s = new LabSession();
    play(s, 4.5, 60, () => NO_CONTROLS); // el embrague acaba suelto del todo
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

  it('reproduce el intento del usuario: con la tecla de embrague se sale sin acelerar (con ayuda) y sin ayuda se cala', () => {
    // Con el modelo 1-D de S-06 el calado sin ayuda llegaba hasta 2,5 s de paso por el contacto; con el vehículo acoplado (S-14)
    // el borde baja a 1,5–2,0 s (rpm mínimas 452 frente al umbral de 450: es un borde muy fino). Se usa 1,5 s, donde cala con claridad.
    const attempt = (takeOffAssist: boolean) => {
      const s = new LabSession();
      const cfg = { ...settings, clutchBiteSeconds: 1.5, takeOffAssist };
      play(s, 0.5, 60, () => ({ ...NO_CONTROLS, clutchKey: true }), cfg);
      expect(s.requestGear(1)).toBe('ok');
      play(s, 12, 60, () => NO_CONTROLS, cfg); // suelta la tecla y no toca el acelerador
      return s.snapshot();
    };
    const withAssist = attempt(true);
    expect(withAssist.stalls).toBe(0);
    expect(withAssist.speedKmh).toBeGreaterThan(4.5);
    expect(withAssist.speedKmh).toBeLessThan(7.5);
    expect(withAssist.rpm).toBeGreaterThan(800);
    expect(withAssist.rpm).toBeLessThan(1150);
    expect(attempt(false).stalls).toBe(1);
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

describe('teclas · dirección', () => {
  it('reconoce las flechas y A/D como dirección, y las convierte en controles', () => {
    expect(actionForCode('ArrowLeft')?.type).toBe('steerLeft');
    expect(actionForCode('KeyA')?.type).toBe('steerLeft');
    expect(actionForCode('ArrowRight')?.type).toBe('steerRight');
    expect(actionForCode('KeyD')?.type).toBe('steerRight');
    const c = controlsFromHeldKeys(new Set(['ArrowLeft']), NO_ANALOG);
    expect(c.steerLeftKey).toBe(true);
    expect(c.steerRightKey).toBe(false);
    expect(controlsFromHeldKeys(new Set(['KeyD']), { ...NO_ANALOG, steer: 0.5 }).steerAnalog).toBe(0.5);
  });
});

describe('LabSession · vehículo acoplado', () => {
  const launch = (s: LabSession, cfg: LabSettings = settings): void => {
    play(s, 0.5, 60, () => ({ ...NO_CONTROLS, clutchKey: true }), cfg);
    s.requestGear(1);
    play(s, 6, 60, () => NO_CONTROLS, cfg);
  };

  it('la dirección gira el coche y el HUD refleja el ángulo y la pose', () => {
    const s = new LabSession();
    launch(s);
    play(s, 4, 60, () => ({ ...NO_CONTROLS, throttleKey: true, steerLeftKey: true }));
    const h = s.snapshot();
    expect(h.steerAngle).toBeGreaterThan(0);
    expect(h.steerWheel).toBeGreaterThan(0.5);
    expect(h.pose.psi).toBeGreaterThan(0.1);
    expect(h.gLat).toBeGreaterThan(0); // aceleración lateral hacia la izquierda
    expect(h.pose.roll).toBeGreaterThan(0); // el cuerpo se inclina hacia la derecha
  });

  it('el circuito coloca el coche en la salida y la colina del 10 % le hace retroceder en punto muerto', () => {
    const s = new LabSession();
    play(s, 0.1, 60, () => NO_CONTROLS, { ...settings, circuit: true });
    expect(s.snapshot().circuit).toBe(true);
    s.vehicle.chassis.x = 35; // en la rampa
    const x0 = s.vehicle.chassis.x;
    play(s, 1, 60, () => NO_CONTROLS, { ...settings, circuit: true });
    expect(s.vehicle.chassis.x).toBeLessThan(x0 - 0.35); // a ≈ 0,84 m/s² cuesta abajo: ½·a·1² ≈ 0,42 m
    // y fuera del circuito, en llano, no se mueve
    const flat = new LabSession();
    flat.vehicle.chassis.x = 35;
    play(flat, 1, 60, () => NO_CONTROLS);
    expect(Math.abs(flat.vehicle.chassis.x - 35)).toBeLessThan(1e-6);
  });

  it('al activar o desactivar el circuito el coche vuelve a la salida en reposo', () => {
    const s = new LabSession();
    s.vehicle.chassis.x = 77;
    s.vehicle.chassis.u = 5;
    play(s, 0.05, 60, () => NO_CONTROLS, { ...settings, circuit: true });
    expect(s.vehicle.chassis.x).toBeLessThan(1);
    expect(Math.abs(s.vehicle.chassis.u)).toBeLessThan(0.5);
  });

  it('un choque contra el muro se cuenta, queda en el registro y en el resumen (versión 4)', () => {
    const s = new LabSession();
    const cfg = { ...settings, circuit: true };
    play(s, 0.05, 60, () => NO_CONTROLS, cfg);
    s.vehicle.chassis.x = 150;
    s.vehicle.chassis.setRolling(15);
    play(s, 3, 60, () => NO_CONTROLS, cfg);
    const h = s.snapshot();
    expect(h.collisions).toBe(1);
    expect(h.log.some((l) => l.text.includes('muro'))).toBe(true);
    const sum = s.summary();
    expect(sum.version).toBe(5);
    expect(sum.session.collisions).toBe(1);
    expect(sum.session.maxImpactKmh).toBeGreaterThan(40);
    expect(sum.session.circuit).toBe(true);
  });

  it('el ABS actúa al frenar a fondo (y no con ABS desactivado); el resumen guarda g de frenada y segundos de ABS', () => {
    const run = (abs: boolean): LabSession => {
      const s = new LabSession();
      s.vehicle.chassis.setRolling(80 / 3.6);
      s.vehicle.chassis.omega.fill(80 / 3.6 / 0.31);
      play(s, 4, 60, () => ({ ...NO_CONTROLS, brakeKey: true }), { ...settings, abs });
      return s;
    };
    const withAbs = run(true).summary();
    const noAbs = run(false).summary();
    expect(withAbs.session.absSeconds).toBeGreaterThan(0.3);
    expect(noAbs.session.absSeconds).toBe(0);
    expect(withAbs.session.maxBrakeG).toBeGreaterThan(0.7);
  });

  it('reiniciar conserva el circuito activado y recoloca el coche', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, { ...settings, circuit: true });
    s.vehicle.chassis.x = 90;
    s.reset(true);
    expect(s.snapshot().circuit).toBe(true);
    expect(s.vehicle.chassis.x).toBe(0);
  });

  it('powertrain sigue siendo el tren motriz del vehículo (compatibilidad con la interfaz)', () => {
    const s = new LabSession();
    expect(s.powertrain).toBe(s.vehicle.engine);
  });
});

describe('LabSession · pueblo y motor de reglas (Fase 3)', () => {
  const town: LabSettings = { ...settings, town: true };

  it('activar el pueblo coloca el coche en la calle Mayor, informa de la vía y de las luces', () => {
    const s = new LabSession();
    play(s, 0.1, 60, () => NO_CONTROLS, town);
    const h = s.snapshot();
    expect(h.town).toBe(true);
    expect(h.circuit).toBe(false);
    expect(h.pose.x).toBeLessThan(-150);
    expect(h.pose.y).toBeCloseTo(-1.6, 1);
    expect(h.road).not.toBeNull();
    expect(h.road!.limitKmh).toBe(50);
    expect(Object.keys(h.signals).sort()).toEqual(['A_EW', 'A_NS', 'PA_X', 'PA_Y']);
    expect(new LabSession().snapshot().signals).toEqual({}); // fuera del pueblo no hay luces
  });

  it('el pueblo tiene prioridad sobre el circuito si se piden los dos', () => {
    const s = new LabSession();
    play(s, 0.1, 60, () => NO_CONTROLS, { ...settings, circuit: true, town: true });
    expect(s.snapshot().town).toBe(true);
    expect(s.snapshot().circuit).toBe(false);
  });

  it('un exceso de velocidad se registra una vez con la evidencia y se cuenta en el resumen', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.vehicle.chassis.setRolling(80 / 3.6);
    play(s, 3, 60, () => NO_CONTROLS, town);
    expect(s.snapshot().rules.speedExcess).toBe(1);
    expect(s.snapshot().log.some((l) => l.text.includes('Exceso de velocidad') && l.text.includes('50'))).toBe(true);
    const sum = s.summary();
    expect(sum.version).toBe(5);
    expect(sum.session.town).toBe(true);
    expect(sum.session.rules.speedExcess).toBe(1);
  });

  it('cruzar el semáforo en rojo se registra; en verde, no', () => {
    const run = (clock: number) => {
      const s = new LabSession();
      play(s, 0.05, 60, () => NO_CONTROLS, town);
      const c = s.vehicle.chassis;
      c.x = -30;
      c.y = -1.6;
      c.time = clock;
      c.setRolling(14);
      play(s, 3, 60, () => NO_CONTROLS, town);
      return s.snapshot();
    };
    const red = run(36); // el eje este-oeste está en rojo entre 33 y 60 s
    expect(red.rules.redLight).toBe(1);
    expect(red.log.some((l) => l.text.includes('Semáforo en rojo'))).toBe(true);
    expect(run(5).rules.redLight).toBe(0);
  });

  it('la HUD anuncia el semáforo con su color y la distancia a la línea al acercarse', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    const c = s.vehicle.chassis;
    c.x = -60;
    c.y = -1.6;
    c.time = 40;
    play(s, 0.1, 60, () => NO_CONTROLS, town);
    const h = s.snapshot();
    expect(h.road!.next).toContain('Semáforo en rojo');
    expect(h.road!.nextColor).toBe('red');
  });

  it('reiniciar pone a cero las faltas y vuelve a la calle Mayor', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.vehicle.chassis.setRolling(80 / 3.6);
    play(s, 3, 60, () => NO_CONTROLS, town);
    expect(s.snapshot().rules.speedExcess).toBe(1);
    s.reset(true);
    expect(s.snapshot().rules.speedExcess).toBe(0);
    expect(s.vehicle.chassis.x).toBeLessThan(-150);
  });
});

describe('town-view', () => {
  it('construye la geometría de dibujo desde la misma red que evalúa el motor', () => {
    const v = buildTownView();
    expect(v.lanes.length).toBe(v.network.lanes.size);
    expect(v.connections.length).toBe(v.network.connections.size);
    expect(v.crossings.length).toBe(5);
    expect(v.crossings.filter((c) => c.group !== null).length).toBe(4);
    expect(v.signs.length).toBe(v.data.signs.length);
    expect(v.stopLines.some((l) => l.group === 'A_EW')).toBe(true);
    expect(v.stopLines.some((l) => l.group === null)).toBe(true);
    expect(v.start.psi).toBeCloseTo(0, 9);
    expect(signLabel('R-2', null)).toBe('STOP');
    expect(signLabel('R-301', 30)).toBe('30');
  });
});
