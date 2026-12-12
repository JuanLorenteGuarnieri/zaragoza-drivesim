import { describe, expect, it } from 'vitest';
import { IBIZA_CHASSIS as C } from '../vehicle/chassis.ts';
import { CoupledVehicle } from '../vehicle/coupled.ts';
import type { CoupledInput } from '../vehicle/coupled.ts';
import { IBIZA_1_0_MPI as P } from '../vehicle/params.ts';
import { FLAT_TERRAIN, planeTerrain, sampleSlope } from './terrain.ts';
import type { SlopeSample } from './terrain.ts';

const G = 9.80665;
const IDLE: CoupledInput = { throttle: 0, clutch: 1, brake: 0, parkingBrake: false, gear: 0, starter: false, gradeRad: 0, steerAngle: 0 };
const sample = (t: Parameters<typeof sampleSlope>[0], x: number, y: number, psi: number): SlopeSample =>
  sampleSlope(t, x, y, psi, C.cgToFront, C.cgToRear, C.trackFront, C.trackRear, { grade: 0, cross: 0 });

describe('terreno · pendiente bajo las ruedas', () => {
  it('terreno plano: pendiente nula en cualquier pose', () => {
    const s = sample(FLAT_TERRAIN, 12, -7, 1.1);
    expect(s.grade).toBe(0);
    expect(s.cross).toBe(0);
  });

  it('plano con pendiente +x: mirando a +x sube (atan 0,1); mirando a −x baja; mirando a +y es transversal', () => {
    const t = planeTerrain(0.1);
    expect(Math.abs(sample(t, 0, 0, 0).grade - Math.atan(0.1))).toBeLessThan(1e-12);
    expect(Math.abs(sample(t, 0, 0, Math.PI).grade + Math.atan(0.1))).toBeLessThan(1e-12);
    const side = sample(t, 0, 0, Math.PI / 2); // mira a +y: la calzada sube hacia su derecha (+x) → transversal negativa
    expect(Math.abs(side.grade)).toBeLessThan(1e-12);
    expect(Math.abs(side.cross + Math.atan(0.1))).toBeLessThan(1e-12);
  });

  it('a 30° de rumbo la pendiente se reparte en longitudinal y transversal con el producto escalar', () => {
    const t = planeTerrain(0.2, 0);
    const s = sample(t, 5, 5, Math.PI / 6);
    expect(Math.abs(s.grade - Math.atan(0.2 * Math.cos(Math.PI / 6)))).toBeLessThan(1e-9);
    expect(Math.abs(s.cross + Math.atan(0.2 * Math.sin(Math.PI / 6)))).toBeLessThan(1e-9); // sube hacia la derecha del coche ⇒ negativa
  });
});

describe('terreno · integrado en CoupledVehicle', () => {
  it('rodar en punto muerto cuesta abajo por un plano da la misma aceleración que pasar la pendiente como entrada (±1 %)', () => {
    const run = (useTerrain: boolean): number => {
      const v = new CoupledVehicle(P, C);
      v.chassis.setRolling(3);
      if (useTerrain) v.terrain = planeTerrain(-0.1); // mirando a +x baja
      for (let k = 0; k < 4 * 120; k++) v.step({ ...IDLE, gradeRad: useTerrain ? 0 : -Math.atan(0.1) }, 1 / 120);
      return v.chassis.u;
    };
    expect(Math.abs(run(true) - run(false)) / run(false)).toBeLessThan(0.01);
  });

  it('aparcado con freno de mano en un plano inclinado a 45° del rumbo: se sostiene en longitudinal y lateral', () => {
    const v = new CoupledVehicle(P, C);
    v.terrain = planeTerrain(0.08, 0.08);
    v.chassis.psi = Math.PI / 4 + 0.3; // rumbo oblicuo a la línea de máxima pendiente
    const x0 = v.chassis.x;
    const y0 = v.chassis.y;
    for (let k = 0; k < 30 * 120; k++) v.step({ ...IDLE, parkingBrake: true }, 1 / 120);
    expect(Math.hypot(v.chassis.x - x0, v.chassis.y - y0)).toBeLessThan(1e-3);
    expect(v.chassis.stuck).toBe(true);
  });

  it('en una rampa del terreno el coche cambia de pendiente al pasar de plano a cuesta (altura por tramos)', () => {
    const v = new CoupledVehicle(P, C);
    v.terrain = { heightAt: (x) => Math.max(0, 0.1 * (x - 30)) }; // plano hasta x = 30 m, luego 10 %
    v.chassis.setRolling(8);
    const speeds: number[] = [];
    for (let k = 0; k < 14 * 120; k++) {
      v.step({ ...IDLE }, 1 / 120);
      if (k % 120 === 119) speeds.push(v.chassis.u);
    }
    expect(speeds[1]! - speeds[0]!).toBeGreaterThan(-0.2); // en llano casi no pierde velocidad
    expect(speeds[8]!).toBeLessThan(speeds[2]! - 1.5); // en la rampa la pierde claramente
    expect(v.chassis.x).toBeGreaterThan(30);
  });
});

describe('acoplado · espejo del estado del tren motriz y G (la sesión del laboratorio los lee)', () => {
  it('engine.state.speed y position reflejan el chasis', () => {
    const v = new CoupledVehicle(P, C);
    v.chassis.setRolling(5);
    for (let k = 0; k < 120; k++) v.step({ ...IDLE }, 1 / 120);
    expect(v.engine.state.speed).toBe(v.chassis.u);
    expect(v.engine.state.position).toBe(v.position);
    expect(Math.abs(v.chassis.ax)).toBeLessThan(G); // y la aceleración es finita y plausible
  });
});
