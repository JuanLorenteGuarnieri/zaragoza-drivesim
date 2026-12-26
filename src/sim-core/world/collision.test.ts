import { describe, expect, it } from 'vitest';
import { IBIZA_CHASSIS as C, PlanarVehicle } from '../vehicle/chassis.ts';
import { CoupledVehicle } from '../vehicle/coupled.ts';
import type { CoupledInput } from '../vehicle/coupled.ts';
import { IBIZA_1_0_MPI as P } from '../vehicle/params.ts';
import { CollisionWorld, IBIZA_FOOTPRINT } from './collision.ts';
import type { ContactEvent } from './collision.ts';

const IDLE: CoupledInput = { throttle: 0, clutch: 1, brake: 0, parkingBrake: false, gear: 0, starter: false, gradeRad: 0, steerAngle: 0 };
const FRONT = IBIZA_FOOTPRINT.front;

function drive(setup: (w: CollisionWorld, v: CoupledVehicle) => void, seconds: number, hz = 120, input: CoupledInput = IDLE) {
  const w = new CollisionWorld();
  const v = new CoupledVehicle(P, C);
  v.world = w;
  setup(w, v);
  const events: ContactEvent[] = [];
  for (let k = 0; k < seconds * hz; k++) {
    v.step(input, 1 / hz);
    events.push(...v.drainCollisions());
  }
  return { v, w, events };
}

const kinetic = (v: PlanarVehicle): number => v.kineticEnergy;

describe('colisión · choque frontal contra un muro', () => {
  it('a 30, 100 y 150 km/h el morro no penetra más de 8 cm ni atraviesa el muro, rebota ≈ 0,15·v, recto, con un único evento', () => {
    for (const kmh of [30, 100, 150]) {
      const vApproach = kmh / 3.6;
      const wallX = 4 + vApproach * 1.5; // el coche llega en ~1,5 s; muro de 0,3 m: cara delantera en wallX − 0,15
      const w = new CollisionWorld();
      w.addWall(wallX, -20, wallX, 20, 0.3, 'wall');
      const v = new CoupledVehicle(P, C);
      v.world = w;
      v.chassis.setRolling(vApproach);
      let maxNose = -Infinity;
      let minU = 0;
      let yawMax = 0;
      const events: ContactEvent[] = [];
      for (let k = 0; k < 4 * 60; k++) {
        v.step(IDLE, 1 / 60);
        events.push(...v.drainCollisions());
        maxNose = Math.max(maxNose, v.chassis.x + FRONT);
        if (events.length > 0) minU = Math.min(minU, v.chassis.u);
        yawMax = Math.max(yawMax, Math.abs(v.chassis.psi));
      }
      expect(maxNose).toBeLessThan(wallX - 0.15 + 0.01); // la holgura del corrector de posición es de 5 mm
      expect(maxNose).toBeGreaterThan(wallX - 0.15 - 0.08);
      expect(Math.abs(minU / vApproach + 0.15)).toBeLessThan(0.05); // rebote del 15 % del muro
      expect(yawMax).toBeLessThan(0.02);
      expect(events.length).toBe(1);
      expect(events[0]?.type).toBe('COLLISION');
      expect(events[0]?.kind).toBe('wall');
      expect(Math.abs((events[0]?.speed ?? 0) - vApproach) / vApproach).toBeLessThan(0.08);
    }
  });

  it('el resultado es el mismo a 60, 120 y 240 Hz (±2 cm)', () => {
    const xs = [60, 120, 240].map((hz) => drive((w, car) => { w.addWall(30, -20, 30, 20, 0.3, 'wall'); car.chassis.setRolling(30 / 3.6); }, 4, hz).v.chassis.x);
    expect(Math.abs((xs[0] as number) - (xs[2] as number))).toBeLessThan(0.02);
    expect(Math.abs((xs[1] as number) - (xs[2] as number))).toBeLessThan(0.02);
  });

  it('la restitución sale como dice el material: muro ≈ −0,15·v, bordillo ≈ −0,05·v', () => {
    for (const [kind, e] of [['wall', 0.15], ['curb', 0.05]] as const) {
      const w = new CollisionWorld();
      w.addPolygon([[FRONT - 0.05, -20], [FRONT + 3, -20], [FRONT + 3, 20], [FRONT - 0.05, 20]], kind === 'wall' ? 'wall' : 'curb'); // cuerpo grueso
      const v = new PlanarVehicle(C);
      v.u = 10;
      w.resolve(v, IBIZA_FOOTPRINT, 0, []); // el morro entra 5 cm
      expect(Math.abs(v.u / 10 + e)).toBeLessThan(0.04);
    }
  });
});

describe('colisión · casos oblicuos, roces y penetraciones', () => {
  it('un choque oblicuo (20°) desvía y gira el coche sin energía de más ni NaN', () => {
    const { v } = drive((w, car) => { w.addWall(20, -20, 20, 20, 0.3, 'building'); car.chassis.setRolling(40 / 3.6); car.chassis.psi = (20 * Math.PI) / 180; }, 3);
    expect(Number.isFinite(v.chassis.x + v.chassis.y + v.chassis.psi)).toBe(true);
    expect(v.chassis.y).toBeGreaterThan(2); // sale despedido a lo largo del muro
    expect(Math.abs(v.chassis.psi)).toBeGreaterThan(0.1); // y gira
    expect(v.chassis.kineticEnergy).toBeLessThan(0.5 * C.mass * (40 / 3.6) ** 2);
  });

  it('rozando un muro paralelo a 36 km/h conserva casi toda la velocidad y no lo penetra más de 5 cm', () => {
    let deepest = 0;
    const w = new CollisionWorld();
    w.addWall(0, 1.3, 300, 1.3, 0.3, 'wall'); // cara interior en y = 1,15; el coche tiene semiancho 0,89
    const v = new CoupledVehicle(P, C);
    v.world = w;
    v.chassis.setRolling(10);
    v.chassis.psi = (3 * Math.PI) / 180;
    for (let k = 0; k < 3 * 120; k++) {
      v.step(IDLE, 1 / 120);
      v.drainCollisions();
      const c = Math.cos(v.chassis.psi);
      const s = Math.sin(v.chassis.psi);
      const cy = v.chassis.y + ((IBIZA_FOOTPRINT.front - IBIZA_FOOTPRINT.rear) / 2) * s;
      const halfY = IBIZA_FOOTPRINT.halfWidth * Math.abs(c) + ((IBIZA_FOOTPRINT.front + IBIZA_FOOTPRINT.rear) / 2) * Math.abs(s);
      deepest = Math.max(deepest, cy + halfY - 1.15);
    }
    expect(v.chassis.u).toBeGreaterThan(8);
    expect(deepest).toBeLessThan(0.05);
  });

  it('una penetración inicial de 0,5 m en un edificio se resuelve sin explotar: sale y queda en reposo', () => {
    const { v } = drive((w) => w.addPolygon([[FRONT - 0.5, -20], [FRONT + 10, -20], [FRONT + 10, 20], [FRONT - 0.5, 20]], 'building'), 2);
    expect(v.chassis.x + FRONT).toBeLessThan(FRONT - 0.5 + 0.01);
    expect(Math.abs(v.chassis.u)).toBeLessThan(0.5);
    expect(Number.isFinite(v.chassis.x)).toBe(true);
  });

  it('un bordillo a 10 km/h detiene al coche y emite un evento de tipo curb', () => {
    const { v, events } = drive((w, car) => { w.addWall(10, -20, 10, 20, 0.2, 'curb'); car.chassis.setRolling(10 / 3.6); }, 6);
    expect(events.map((e) => e.kind)).toEqual(['curb']);
    expect(Math.abs(v.chassis.u)).toBeLessThan(0.1);
  });

  it('un edificio rectangular: el coche de lado contra la esquina gira y sale sin atravesarlo', () => {
    const { v } = drive((w, car) => { w.addPolygon([[10, 0.2], [20, 0.2], [20, 10], [10, 10]], 'building'); car.chassis.setRolling(15); }, 3);
    expect(Number.isFinite(v.chassis.psi)).toBe(true);
    expect(v.chassis.y).toBeLessThan(0.2); // no está dentro del edificio
  });
});

describe('colisión · muros finos, rozamiento y obstáculos pequeños', () => {
  it('un muro fino se atraviesa por la cara de entrada, nunca hacia delante: el morro 0,2 m dentro de un muro de 0,3 m sale hacia atrás', () => {
    // Regresión: con la arista más cercana a secas (o filtrada por velocidad), una penetración > medio grosor empujaba al coche a
    // través del muro; ahora la cara de entrada es la que mira al centro del coche.
    for (const dir of [1, -1]) {
      const w = new CollisionWorld();
      const v = new PlanarVehicle(C);
      if (dir === 1) {
        w.addWall(10.15, -20, 10.15, 20, 0.3, 'wall'); // caras en 10,0 y 10,3
        v.x = 10.2 - FRONT; // morro en 10,2: 0,2 dentro de la cara delantera (más de medio grosor)
        v.u = 10;
      } else {
        w.addWall(10.15, -20, 10.15, 20, 0.3, 'wall');
        v.psi = Math.PI; // mirando a −x, llega por el otro lado
        v.x = 10.1 + FRONT; // morro en 10,1... entra por la cara de x = 10,3 (0,2 dentro)
        v.x = 10.1 + FRONT;
        v.u = 10;
      }
      w.resolve(v, IBIZA_FOOTPRINT, 0, []);
      const nose = v.x + dir * FRONT;
      if (dir === 1) expect(nose).toBeLessThan(10.0 + 0.011);
      else expect(nose).toBeGreaterThan(10.3 - 0.011);
    }
  });

  it('el rozamiento de Coulomb frena el deslizamiento lateral al chocar contra una pared (con μ = 0,5 el coche casi se frena de lado)', () => {
    const w = new CollisionWorld();
    w.addPolygon([[FRONT - 0.05, -20], [FRONT + 5, -20], [FRONT + 5, 20], [FRONT - 0.05, 20]], 'building');
    const v = new PlanarVehicle(C);
    v.u = 10;
    v.v = 5; // desliza 5 m/s a lo largo de la pared
    w.resolve(v, IBIZA_FOOTPRINT, 0, []);
    expect(Math.abs(v.v)).toBeLessThan(1);
  });

  it('un poste pequeño que asoma en un lateral entre dos puntos de muestreo se detecta por sus vértices (el coche lo siente)', () => {
    const w = new CollisionWorld();
    const midX = (FRONT - IBIZA_FOOTPRINT.rear) / 2;
    // poste de 0,2 × 0,2 m con sus vértices interiores dentro del flanco izquierdo del coche, entre dos puntos de muestreo
    const x0 = midX + 0.45;
    w.addPolygon([[x0, 0.7], [x0 + 0.2, 0.7], [x0 + 0.2, 0.9 + 0.3], [x0, 0.9 + 0.3]], 'building');
    const v = new PlanarVehicle(C);
    v.y = 0;
    const contacts = w.resolve(v, IBIZA_FOOTPRINT, 0, []);
    expect(contacts).toBeGreaterThan(0);
    expect(v.y).toBeLessThan(0); // el poste empuja al coche hacia la derecha (−y)
  });
});

describe('colisión · peatones', () => {
  it('un peatón parado: evento PEDESTRIAN_HIT con la velocidad de aproximación, intercambio de momento ≈ m/(m+75) y el coche sigue', () => {
    const w = new CollisionWorld();
    w.setCircle(7, 6, 0, 0.3);
    const v = new CoupledVehicle(P, C);
    v.world = w;
    v.chassis.setRolling(20 / 3.6);
    let before = 0;
    let after = 0;
    const events: ContactEvent[] = [];
    for (let k = 0; k < 3 * 120; k++) {
      before = v.chassis.u;
      v.step(IDLE, 1 / 120);
      const e = v.drainCollisions();
      if (e.length > 0 && events.length === 0) after = v.chassis.u;
      events.push(...e);
      if (events.length === 1 && k > 0 && after > 0) break;
    }
    expect(events.length).toBe(1);
    expect(events[0]?.type).toBe('PEDESTRIAN_HIT');
    expect(events[0]?.kind).toBe('pedestrian');
    expect(Math.abs(after / before - C.mass / (C.mass + 75))).toBeLessThan(0.03);
  });

  it('tras el atropello ese peatón no vuelve a chocar durante 2 s, y sí después si vuelve a estar delante', () => {
    const w = new CollisionWorld();
    const v = new CoupledVehicle(P, C);
    v.world = w;
    v.chassis.setRolling(3);
    const events: ContactEvent[] = [];
    for (let k = 0; k < 5 * 120; k++) {
      w.setCircle(3, v.chassis.x + FRONT - 0.1, 0, 0.3); // el peatón se queda delante del paragolpes
      v.step(IDLE, 1 / 120);
      events.push(...v.drainCollisions());
    }
    expect(events.length).toBeGreaterThanOrEqual(2);
    const gap = (events[1] as ContactEvent).t - (events[0] as ContactEvent).t;
    expect(gap).toBeGreaterThan(2);
    expect(gap).toBeLessThan(2.3);
  });
});


  it('un coche del tráfico usa una caja orientada (no un círculo) y el impacto usa la velocidad relativa', () => {
    const w = new CollisionWorld();
    w.setVehicleBox(9, 2.8, 0, 2.1, 0.9, Math.PI, -5, 0);
    const v = new PlanarVehicle(C);
    v.u = 10;
    const events: ContactEvent[] = [];
    expect(w.resolve(v, IBIZA_FOOTPRINT, 1, events)).toBeGreaterThan(0);
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('COLLISION');
    expect(events[0]?.kind).toBe('vehicle');
    expect(events[0]?.speed).toBeCloseTo(15, 5);
  });

  it('una caja orientada no colisiona si sus cajas envolventes se solapan pero los OBB se separan', () => {
    const w = new CollisionWorld();
    w.setVehicleBox(10, 4.2, 2.2, 2.1, 0.9, Math.PI / 4);
    const v = new PlanarVehicle(C);
    v.x = 0; v.y = 0; v.psi = 0;
    expect(w.resolve(v, IBIZA_FOOTPRINT, 1, [])).toBe(0);
  });

describe('colisión · invariantes y rejilla', () => {
  it('nunca añade energía cinética: 400 colisiones aleatorias', () => {
    let seed = 4242;
    const rnd = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let trial = 0; trial < 400; trial++) {
      const w = new CollisionWorld();
      const cx = rnd() * 6 - 3;
      const cy = rnd() * 6 - 3;
      const ang = rnd() * Math.PI * 2;
      w.addPolygon([[cx, cy], [cx + 2 + rnd() * 4, cy + rnd()], [cx + 2 + rnd() * 3, cy + 2 + rnd() * 3], [cx - rnd(), cy + 3]], rnd() < 0.5 ? 'building' : 'curb');
      const v = new PlanarVehicle(C);
      v.x = rnd() * 6 - 3;
      v.y = rnd() * 6 - 3;
      v.psi = rnd() * Math.PI * 2;
      v.u = rnd() * 30 - 5;
      v.v = rnd() * 6 - 3;
      v.r = rnd() * 2 - 1;
      const e0 = kinetic(v);
      w.resolve(v, IBIZA_FOOTPRINT, 0, []);
      expect(Number.isFinite(v.u + v.v + v.r + v.x + v.y)).toBe(true);
      expect(kinetic(v)).toBeLessThanOrEqual(e0 * (1 + 1e-9) + 1e-9);
      void ang;
    }
  });

  it('la rejilla da el mismo resultado que una sola celda gigante (sin rejilla efectiva), con 60 polígonos', () => {
    let seed = 99;
    const rnd = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const polys: [number, number][][] = [];
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 400 - 200;
      const y = rnd() * 400 - 200;
      polys.push([[x, y], [x + 3 + rnd() * 8, y], [x + 3 + rnd() * 8, y + 3 + rnd() * 8], [x, y + 3 + rnd() * 8]]);
    }
    const grid = new CollisionWorld(10);
    const flat = new CollisionWorld(1e7);
    for (const p of polys) {
      grid.addPolygon(p, 'building');
      flat.addPolygon(p, 'building');
    }
    let contacts = 0;
    for (let trial = 0; trial < 300; trial++) {
      const base = polys[Math.floor(rnd() * polys.length)] as [number, number][];
      const mk = (): PlanarVehicle => {
        const v = new PlanarVehicle(C);
        v.x = (base[0] as [number, number])[0] + rnd() * 3;
        v.y = (base[0] as [number, number])[1] + rnd() * 3;
        v.psi = rnd() * 6.28;
        v.u = 8;
        return v;
      };
      const seedState = seed;
      const a = mk();
      seed = seedState;
      const b = mk();
      const ca = grid.resolve(a, IBIZA_FOOTPRINT, 0, []);
      const cb = flat.resolve(b, IBIZA_FOOTPRINT, 0, []);
      contacts += ca;
      expect(ca).toBe(cb);
      expect(a.u).toBe(b.u);
      expect(a.x).toBe(b.x);
    }
    expect(contacts).toBeGreaterThan(100); // el experimento sí produce choques
  });

  it('es determinista: dos ejecuciones iguales dan el mismo estado exacto', () => {
    const run = (): number => {
      const { v } = drive((w, car) => { w.addWall(20, -20, 20, 20, 0.3, 'building'); car.chassis.setRolling(40 / 3.6); car.chassis.psi = 0.3; }, 3);
      return v.chassis.x * 1e6 + v.chassis.y * 1e3 + v.chassis.psi;
    };
    expect(run()).toBe(run());
  });

  it('rechaza polígonos degenerados y acepta cualquier orientación de los vértices', () => {
    const w = new CollisionWorld();
    expect(() => w.addPolygon([[0, 0], [1, 1]], 'wall')).toThrow();
    expect(() => w.addWall(1, 1, 1, 1, 0.3)).toThrow();
    const ccw = new PlanarVehicle(C);
    const cw = new PlanarVehicle(C);
    const a = new CollisionWorld();
    const b = new CollisionWorld();
    a.addPolygon([[3, -5], [8, -5], [8, 5], [3, 5]], 'wall');
    b.addPolygon([[3, 5], [8, 5], [8, -5], [3, -5]], 'wall');
    ccw.u = cw.u = 10;
    ccw.x = cw.x = 1.5;
    a.resolve(ccw, IBIZA_FOOTPRINT, 0, []);
    b.resolve(cw, IBIZA_FOOTPRINT, 0, []);
    expect(ccw.u).toBe(cw.u);
  });
});
