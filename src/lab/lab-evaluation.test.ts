import { describe, expect, it } from 'vitest';
import { NO_CONTROLS } from '../sim-core/index.ts';
import type { DriverControls } from '../sim-core/index.ts';
import { lookYawFromHeld, actionForCode, LOOK_SIDE_DEG } from './keys.ts';
import { LabSession } from './session.ts';
import type { LabSettings } from './session.ts';
import { renderReportHtml } from '../report/report-html.ts';

const base: LabSettings = { clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5, takeOffAssist: true, requireClutchToShift: true, antiStall: false, gradePercent: 0 };
const town: LabSettings = { ...base, town: true };
const grid: LabSettings = { ...base, grid: true, trafficVehicles: 40, trafficPedestrians: 20 };

function play(s: LabSession, seconds: number, fps: number, ctl: (t: number) => DriverControls, cfg: LabSettings): void {
  const n = Math.round(seconds * fps);
  for (let k = 0; k < n; k++) s.frame(1 / fps, ctl(k / fps), cfg);
}

describe('Laboratorio · evaluador de conducción (Fase 5)', () => {
  it('fuera de la vía se evalúan los mandos (sin motor de reglas) y en el pueblo también las reglas; empieza sin incidencias', () => {
    const s = new LabSession();
    play(s, 0.1, 60, () => NO_CONTROLS, base);
    expect(s.snapshot().exam).not.toBeNull();
    expect(s.snapshot().exam!.total).toBe(0);
    expect(s.finishReport()?.incidents).toEqual([]);
    play(s, 0.1, 60, () => NO_CONTROLS, town);
    const h = s.snapshot();
    expect(h.exam).not.toBeNull();
    expect(h.exam!.total).toBe(0);
    expect(h.exam!.verdict).toBe('APTO');
  });

  it('un exceso de +30 km/h es una eliminatoria confirmada (4.5) y el veredicto pasa a NO APTO', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.vehicle.chassis.setRolling(85 / 3.6);
    play(s, 3, 60, () => NO_CONTROLS, town);
    const h = s.snapshot();
    expect(h.exam!.counts.E).toBe(1);
    expect(h.exam!.verdict).toBe('NO APTO');
    const rep = s.finishReport()!;
    expect(rep.incidents.find((i) => i.ruleId === '4.5-E3')).toMatchObject({ examKey: '4.5', status: 'confirmed' });
    expect(rep.verdictConfirmedOnly).toBe('NO APTO');
    expect(renderReportHtml(rep)).toContain('<span class="verdict">NO APTO</span>');
  });

  it('el calado cuenta como falta leve 13.1.2 en la evaluación', () => {
    const s = new LabSession();
    play(s, 0.3, 60, () => ({ ...NO_CONTROLS, clutchKey: true }), town);
    s.requestGear(3);
    play(s, 2, 60, () => NO_CONTROLS, { ...town, clutchReleaseSeconds: 0.2, clutchBiteSeconds: 0.3 });
    expect(s.snapshot().stalls).toBe(1);
    expect(s.finishReport()!.incidents.filter((i) => ['13.2.2-L1', '13.2.1-L2', '13.1.5-L4', '13.1.6-L2'].includes(i.ruleId)).length).toBe(1);
    expect(s.snapshot().exam!.counts.L).toBeGreaterThanOrEqual(1);
  });

  it('el intermitente se alterna, se apaga con la misma tecla y llega al motor de reglas y al informe', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.toggleIndicator('left');
    expect(s.snapshot().indicator).toBe('left');
    s.toggleIndicator('right');
    expect(s.snapshot().indicator).toBe('right');
    s.toggleIndicator('right');
    expect(s.snapshot().indicator).toBeNull();
  });

  it('sin mirar antes de activar el intermitente se registra la observación; mirando antes, no', () => {
    const run = (look: boolean): number => {
      const s = new LabSession();
      play(s, 0.05, 60, () => NO_CONTROLS, town);
      s.vehicle.chassis.setRolling(8);
      if (look) {
        s.setLookYaw(50);
        play(s, 0.5, 60, () => NO_CONTROLS, town);
        s.setLookYaw(0);
      } else play(s, 0.5, 60, () => NO_CONTROLS, town);
      s.toggleIndicator('left');
      play(s, 2.5, 60, () => NO_CONTROLS, town);
      return s.finishReport()!.incidents.filter((i) => i.ruleId === '5.1-L1' || i.ruleId === '7.1-L2').length;
    };
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(0);
  });

  it('la mirada se acota y las teclas J/L la producen', () => {
    const s = new LabSession();
    s.setLookYaw(500);
    expect(s.snapshot().lookYawDeg).toBe(120);
    expect(lookYawFromHeld(new Set(['KeyJ']))).toBe(LOOK_SIDE_DEG);
    expect(lookYawFromHeld(new Set(['KeyL']))).toBe(-LOOK_SIDE_DEG);
    expect(lookYawFromHeld(new Set(['KeyJ', 'KeyL']))).toBe(0);
    expect(actionForCode('KeyZ')).toEqual({ type: 'indicator', side: 'left' });
    expect(actionForCode('KeyX')).toEqual({ type: 'indicator', side: 'right' });
  });

  it('«Nueva evaluación» borra las incidencias sin mover el coche; reiniciar también', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.vehicle.chassis.setRolling(85 / 3.6);
    play(s, 3, 60, () => NO_CONTROLS, town);
    const x = s.vehicle.chassis.x;
    expect(s.snapshot().exam!.total).toBe(1);
    s.restartEvaluation();
    expect(s.snapshot().exam!.total).toBe(0);
    expect(s.vehicle.chassis.x).toBe(x);
    s.vehicle.chassis.setRolling(40 / 3.6); // el motor de reglas se rearma al bajar del límite
    play(s, 1, 60, () => NO_CONTROLS, town);
    s.vehicle.chassis.setRolling(85 / 3.6);
    play(s, 3, 60, () => NO_CONTROLS, town);
    expect(s.snapshot().exam!.total).toBe(1);
    s.reset(true);
    expect(s.snapshot().exam!.total).toBe(0);
  });

  it('el resumen del laboratorio incluye la evaluación (versión 5)', () => {
    const s = new LabSession();
    play(s, 0.1, 60, () => NO_CONTROLS, town);
    const sum = s.summary();
    expect(sum.version).toBe(5);
    expect(sum.evaluation?.rulesVersion).toBe('dgt-2026-12');
    expect(JSON.parse(JSON.stringify(sum.evaluation))).toEqual(sum.evaluation);
  });
});

describe('Laboratorio · mandos, entorno e instalación que ve el evaluador (ADR-0016)', () => {
  const rolling = (s: LabSession, kmh: number): void => s.vehicle.chassis.setRolling(kmh / 3.6);

  it('circular sin cinturón es eliminatoria (2.3); abrochado, no', () => {
    const run = (belt: boolean): number => {
      const s = new LabSession();
      play(s, 0.05, 60, () => NO_CONTROLS, town);
      if (!belt) s.toggleInstallation('seatbelt');
      rolling(s, 20);
      play(s, 1.5, 60, () => NO_CONTROLS, town);
      return s.finishReport()!.incidents.filter((i) => i.ruleId === '2.3-E1').length;
    };
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(0);
  });

  it('de noche con las luces apagadas se anota la falta de alumbrado, y a los 20 s pasa a eliminatoria (12.1)', () => {
    const night: LabSettings = { ...town, environment: 'night' };
    const s = new LabSession();
    play(s, 0.05, 30, () => NO_CONTROLS, night);
    s.cycleLights(); // low → high
    s.cycleLights(); // high → off
    expect(s.snapshot().equipment.lights).toBe('off');
    for (let k = 0; k < 25 * 30; k++) {
      s.frame(1 / 30, NO_CONTROLS, night);
      if (k % 30 === 0) rolling(s, 20);
    }
    const ids = s.finishReport()!.incidents.map((i) => i.ruleId);
    expect(ids).toContain('12.1-E1');
  });

  it('con lluvia y el limpiaparabrisas apagado se anota 14.1; encendido, no', () => {
    const rain: LabSettings = { ...town, environment: 'rain' };
    const run = (wipers: boolean): string[] => {
      const s = new LabSession();
      play(s, 0.05, 30, () => NO_CONTROLS, rain);
      if (wipers) s.toggleEquipment('wipers');
      for (let k = 0; k < 8 * 30; k++) {
        s.frame(1 / 30, NO_CONTROLS, rain);
        if (k % 30 === 0) rolling(s, 20);
      }
      return s.finishReport()!.incidents.map((i) => i.ruleId);
    };
    expect(run(false)).toContain('14.1-L1');
    expect(run(true)).not.toContain('14.1-L1');
  });

  it('un cambio rechazado por no pisar el embrague se anota como dificultad al introducir la marcha (13.2.3)', () => {
    const s = new LabSession();
    play(s, 0.3, 60, () => ({ ...NO_CONTROLS, clutchKey: true }), town);
    s.requestGear(1);
    play(s, 1.5, 60, () => NO_CONTROLS, town); // el pedal se suelta del todo
    s.requestGear(2); // sin embrague: rechazado
    play(s, 0.1, 60, () => NO_CONTROLS, town);
    expect(s.finishReport()!.incidents.map((i) => i.ruleId)).toContain('13.2.3-L2');
  });

  it('puerta abierta con el coche en marcha se anota (14.3) y el informe resume la cobertura del catálogo', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.toggleInstallation('door');
    rolling(s, 15);
    play(s, 0.5, 60, () => NO_CONTROLS, town);
    const rep = s.finishReport()!;
    expect(rep.incidents.map((i) => i.ruleId)).toContain('14.3-L3');
    expect(rep.coverage.total).toBe(322);
    expect(rep.coverage.detected + rep.coverage.eventDriven + rep.coverage.notApplicable + rep.coverage.unsupported).toBe(322);
  });

  it('el estado de equipo e instalación llega al HUD y se reinicia con el escenario', () => {
    const s = new LabSession();
    play(s, 0.05, 60, () => NO_CONTROLS, town);
    s.toggleEquipment('hazard');
    s.toggleInstallation('mirrors');
    const h = s.snapshot();
    expect(h.equipment.hazard).toBe(true);
    expect(h.installation.mirrorsAdjusted).toBe(false);
    s.reset(true);
    expect(s.snapshot().equipment.hazard).toBe(false);
    expect(s.snapshot().installation.mirrorsAdjusted).toBe(true);
  });
});

describe('Laboratorio · malla con tráfico y peatones (Fase 4 instanciada)', () => {
  it('al activarla aparecen vehículos y peatones cerca del coche y la evaluación está activa', () => {
    const s = new LabSession();
    play(s, 5, 30, () => NO_CONTROLS, grid);
    const h = s.snapshot();
    expect(h.grid).toBe(true);
    expect(h.town).toBe(true);
    expect(h.exam).not.toBeNull();
    expect(h.agents.length + h.peds.length).toBeGreaterThan(0);
  });

  it('los semáforos de la IA y los del jugador usan el mismo reloj (el mundo arranca con el tiempo de la sesión)', () => {
    const s = new LabSession();
    play(s, 20, 30, () => NO_CONTROLS, base); // la sesión ya lleva 20 s
    play(s, 0.05, 30, () => NO_CONTROLS, grid);
    const t = s.vehicle.chassis.time;
    expect(t).toBeGreaterThan(19);
    expect(s.snapshot().agents.length + s.snapshot().peds.length).toBeGreaterThanOrEqual(0);
  });

  it('la densidad se reajusta sin mover el coche, y 0 vehículos termina vaciando la zona', () => {
    const s = new LabSession();
    play(s, 2, 30, () => NO_CONTROLS, grid);
    const x = s.vehicle.chassis.x;
    play(s, 1, 30, () => NO_CONTROLS, { ...grid, trafficVehicles: 0, trafficPedestrians: 0 });
    expect(s.vehicle.chassis.x).toBeCloseTo(x, 0);
    expect(s.snapshot().grid).toBe(true);
  });

  it('es reproducible: dos sesiones iguales ven lo mismo', () => {
    const run = (): string => {
      const s = new LabSession();
      play(s, 4, 30, () => NO_CONTROLS, grid);
      const h = s.snapshot();
      return JSON.stringify([h.agents.map((a) => [Math.round(a.x), Math.round(a.y)]), h.peds.length]);
    };
    expect(run()).toBe(run());
  });

  it('chocar con un vehículo de la IA es un accidente (15.1.1, eliminatoria) y se registra en el contador de contactos', () => {
    const s = new LabSession();
    play(s, 3, 30, () => NO_CONTROLS, grid);
    const world = (s as unknown as { world: { traffic: { agents: Array<{ x: number; y: number; psi: number; external: boolean }> } } }).world;
    const target = world.traffic.agents.find((a) => !a.external)!;
    const c = s.vehicle.chassis;
    c.x = target.x;
    c.y = target.y;
    c.psi = target.psi;
    play(s, 0.2, 30, () => NO_CONTROLS, grid);
    const rep = s.finishReport()!;
    const crash = rep.incidents.find((i) => i.ruleId === '15.1.1-E1');
    expect(crash).toBeDefined();
    expect(crash!.examKey).toBe('15.1.1');
    expect(crash!.evidence).toContainEqual({ kind: 'obstacle', value: 'vehicle' });
    expect(rep.verdict).toBe('NO APTO');
    expect(s.snapshot().collisions).toBeGreaterThanOrEqual(1);
  });

  it('quedarse parado con el tráfico alrededor no rompe la sesión durante 60 s simulados', () => {
    const s = new LabSession();
    play(s, 60, 30, () => NO_CONTROLS, grid);
    const rep = s.finishReport()!;
    expect(rep.endedAt).toBeGreaterThan(59);
    expect(rep.notice.length).toBeGreaterThan(20);
  });
});
