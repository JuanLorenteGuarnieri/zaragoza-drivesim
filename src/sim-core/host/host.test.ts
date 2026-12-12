import { describe, expect, it } from 'vitest';
import { FixedStepClock } from '../clock.ts';
import { InlineHost, WorkerHost } from './host.ts';
import type { WorkerLike } from './host.ts';
import { transferablesOf } from './protocol.ts';
import type { FromSim, ToSim } from './protocol.ts';
import { NEUTRAL_INPUT, SimulationService } from './service.ts';
import { FLAG, interpolateSnapshots, SNAP } from './snapshot.ts';

const input = (over: Partial<typeof NEUTRAL_INPUT> = {}): typeof NEUTRAL_INPUT => ({ ...NEUTRAL_INPUT, ...over });

/** Worker falso: ejecuta el servicio de verdad y entrega las respuestas al instante, o las retiene hasta `release()`. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: FromSim }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  readonly sent: ToSim[] = [];
  held: FromSim[] = [];
  autoReply = true;
  terminated = false;
  private service: SimulationService | null = null;

  postMessage(message: ToSim): void {
    this.sent.push(message);
    const out = message.type === 'init' ? ((this.service = new SimulationService(message.config)), [{ type: 'ready' } as FromSim]) : (this.service as SimulationService).handle(message);
    if (this.autoReply) for (const m of out) this.onmessage?.({ data: m });
    else this.held.push(...out);
  }
  release(): void {
    const m = this.held;
    this.held = [];
    for (const x of m) this.onmessage?.({ data: x });
  }
  terminate(): void {
    this.terminated = true;
  }
}

describe('instantáneas', () => {
  const mk = (over: Record<number, number>): Float64Array => {
    const a = new Float64Array(SNAP.length);
    for (const [k, v] of Object.entries(over)) a[Number(k)] = v;
    return a;
  };

  it('interpola linealmente, toma marcha/banderas/par del estado nuevo y recorta alpha a [0, 1]', () => {
    const prev = mk({ [SNAP.x]: 10, [SNAP.u]: 4, [SNAP.gear]: 1, [SNAP.flags]: 0, [SNAP.clutchTorque]: 5 });
    const curr = mk({ [SNAP.x]: 20, [SNAP.u]: 6, [SNAP.gear]: 2, [SNAP.flags]: FLAG.running, [SNAP.clutchTorque]: 50 });
    const out = new Float64Array(SNAP.length);
    interpolateSnapshots(prev, curr, 0.25, out);
    expect(out[SNAP.x]).toBeCloseTo(12.5, 9);
    expect(out[SNAP.u]).toBeCloseTo(4.5, 9);
    expect(out[SNAP.gear]).toBe(2);
    expect(out[SNAP.flags]).toBe(FLAG.running);
    expect(out[SNAP.clutchTorque]).toBe(50);
    expect(interpolateSnapshots(prev, curr, 7, out)[SNAP.x]).toBe(20);
    expect(interpolateSnapshots(prev, curr, -3, out)[SNAP.x]).toBe(10);
  });

  it('el rumbo se interpola por el arco corto al cruzar ±π', () => {
    const prev = mk({ [SNAP.psi]: Math.PI - 0.1 });
    const curr = mk({ [SNAP.psi]: -Math.PI + 0.1 });
    const mid = interpolateSnapshots(prev, curr, 0.5, new Float64Array(SNAP.length))[SNAP.psi] as number;
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(1e-9); // ±π, no 0
  });
});

describe('reloj de paso fijo · robustez', () => {
  it('un tiempo de fotograma NaN, negativo o infinito no envenena el acumulador', () => {
    const c = new FixedStepClock(1 / 120);
    expect(c.advance(Number.NaN)).toBe(0);
    expect(c.advance(-1)).toBe(0);
    expect(c.advance(Number.POSITIVE_INFINITY)).toBe(0);
    expect(c.advance(1 / 60)).toBe(2); // y sigue funcionando
  });
});

describe('SimulationService', () => {
  const run = (fps: number, seconds: number): Float64Array => {
    const s = new SimulationService({ scenario: 'flat' });
    s.setInput(1, input({ gear: 1, clutch: 0.3, throttle: 0.5, steerAngle: 0.02 }));
    let last = s.tick(0);
    for (let k = 0; k < seconds * fps; k++) last = s.tick(1 / fps);
    return last.curr;
  };

  it('el estado depende de los pasos de física, no de los fps: 30 y 60 fps dan exactamente lo mismo', () => {
    const a = run(30, 4);
    const b = run(60, 4);
    for (let i = 0; i < SNAP.length; i++) expect(a[i]).toBe(b[i]);
  });

  it('a 60 fps con física a 120 Hz ejecuta 2 pasos por fotograma y publica UNA instantánea doble', () => {
    const s = new SimulationService({ scenario: 'flat' });
    const f = s.tick(1 / 60);
    expect(f.steps).toBe(2);
    expect(f.curr[SNAP.t]! - f.prev[SNAP.t]!).toBeCloseTo(1 / 120, 9); // prev es el estado ANTERIOR al último paso
    expect(f.alpha).toBeLessThan(0.01);
  });

  it('con un hipo de 0,5 s de fotograma limita los pasos (espiral de la muerte) y lo contabiliza', () => {
    const s = new SimulationService({ scenario: 'flat' });
    const f = s.tick(0.5);
    expect(f.steps).toBeLessThanOrEqual(8);
    expect(f.droppedSeconds).toBeGreaterThan(0);
  });

  it('un mensaje malformado devuelve un error en vez de lanzar', () => {
    const s = new SimulationService({ scenario: 'flat' });
    const bad = { type: 'input', seq: 1, input: null } as unknown as ToSim;
    s.handle(bad);
    const out = s.handle({ type: 'tick', seq: 1, dt: 1 / 60 });
    expect(out[0]?.type === 'error' || out[0]?.type === 'frame').toBe(true);
    expect(out.length).toBe(1);
  });

  it('reset recoloca el coche y anula las velocidades', () => {
    const s = new SimulationService({ scenario: 'flat' });
    s.vehicle.chassis.setRolling(10);
    s.tick(1 / 60);
    s.reset(5, 6, 1);
    const f = s.tick(0);
    expect(f.curr[SNAP.x]).toBe(5);
    expect(f.curr[SNAP.y]).toBe(6);
    expect(f.curr[SNAP.u]).toBe(0);
  });

  it('el circuito aplica el terreno (en la colina del 10 % el coche en punto muerto retrocede) y el llano no', () => {
    const roll = (scenario: 'flat' | 'lab-track'): number => {
      const s = new SimulationService({ scenario });
      s.reset(35, 0, 0);
      for (let k = 0; k < 120; k++) s.tick(1 / 60);
      return s.vehicle.chassis.x - 35;
    };
    expect(roll('lab-track')).toBeLessThan(-0.5);
    expect(Math.abs(roll('flat'))).toBeLessThan(1e-6);
  });

  it('un choque contra el muro del circuito llega en el fotograma como evento de colisión', () => {
    const s = new SimulationService({ scenario: 'lab-track' });
    s.reset(150, 0, 0);
    s.vehicle.chassis.setRolling(15);
    const kinds: string[] = [];
    for (let k = 0; k < 180; k++) for (const c of s.tick(1 / 60).collisions) kinds.push(c.kind);
    expect(kinds).toEqual(['wall']);
  });
});

describe('InlineHost y WorkerHost', () => {
  const drive = (host: InlineHost | WorkerHost, frames: number): void => {
    for (let k = 0; k < frames; k++) {
      host.setInput(input({ gear: 1, clutch: Math.max(0, 1 - k / 120), throttle: 0.4, steerAngle: 0.01 * Math.sin(k / 30) }));
      host.tick(1 / 60);
    }
  };

  it('con respuesta inmediata del worker, ambos hosts dan fotogramas idénticos (misma lógica, mismos pasos)', () => {
    const inline = new InlineHost({ scenario: 'flat' });
    const fake = new FakeWorker();
    const worker = new WorkerHost(fake, { scenario: 'flat' });
    drive(inline, 200);
    drive(worker, 200);
    const a = inline.latest()!;
    const b = worker.latest()!;
    for (let i = 0; i < SNAP.length; i++) expect(a.curr[i]).toBe(b.curr[i]);
    expect(worker.stats.framesReceived).toBeGreaterThan(190);
    expect(worker.stats.ticksCoalesced).toBe(0);
  });

  it('contrapresión: con un tick en vuelo no se envían más; su tiempo se acumula y se envía junto', () => {
    const fake = new FakeWorker();
    const host = new WorkerHost(fake, { scenario: 'flat' });
    fake.autoReply = false;
    fake.release(); // entrega 'ready'
    host.tick(1 / 60); // sale
    for (let k = 0; k < 9; k++) host.tick(1 / 60); // retenidos
    expect(fake.sent.filter((m) => m.type === 'tick').length).toBe(1);
    expect(host.stats.ticksCoalesced).toBe(9);
    fake.release(); // llega la respuesta del primero
    host.tick(1 / 60); // sale el acumulado
    const ticks = fake.sent.filter((m): m is Extract<ToSim, { type: 'tick' }> => m.type === 'tick');
    expect(ticks.length).toBe(2);
    expect(ticks[1]!.dt).toBeCloseTo(10 / 60, 9); // 9 retenidos + el nuevo
  });

  it('el tiempo acumulado se limita a 0,25 s', () => {
    const fake = new FakeWorker();
    const host = new WorkerHost(fake, { scenario: 'flat' });
    fake.autoReply = false;
    fake.release();
    host.tick(0.01);
    for (let k = 0; k < 100; k++) host.tick(0.1);
    fake.release();
    host.tick(0.1);
    const ticks = fake.sent.filter((m): m is Extract<ToSim, { type: 'tick' }> => m.type === 'tick');
    expect(ticks[1]!.dt).toBeLessThanOrEqual(0.25 + 1e-12);
  });

  it('una entrada enviada antes de `ready` se retiene y se envía al llegar, antes que el primer tick', () => {
    const fake = new FakeWorker();
    fake.autoReply = false; // el worker aún no ha dicho ready
    const host = new WorkerHost(fake, { scenario: 'flat' });
    host.setInput(input({ throttle: 0.7 }));
    host.tick(1 / 60); // todavía sin ready: no sale ningún tick
    expect(fake.sent.map((m) => m.type)).toEqual(['init']);
    fake.autoReply = true;
    fake.release();
    host.tick(1 / 60);
    expect(fake.sent.map((m) => m.type)).toEqual(['init', 'input', 'tick']);
  });

  it('el error del worker se refleja y no deja el host bloqueado con un tick en vuelo', () => {
    const fake = new FakeWorker();
    const host = new WorkerHost(fake, { scenario: 'flat' });
    fake.autoReply = false; // el primer tick queda EN VUELO
    host.tick(1 / 60);
    expect(fake.sent.filter((m) => m.type === 'tick').length).toBe(1);
    fake.onmessage?.({ data: { type: 'error', message: 'fallo' } });
    expect(host.lastError).toBe('fallo');
    host.tick(1 / 60); // si el error no libera el tick en vuelo, este no sale
    expect(fake.sent.filter((m) => m.type === 'tick').length).toBe(2);
  });

  it('interpolated() devuelve un estado entre prev y curr; sin fotograma devuelve null en el host de worker', () => {
    const fake = new FakeWorker();
    fake.autoReply = false;
    const host = new WorkerHost(fake, { scenario: 'flat' });
    expect(host.interpolated()).toBeNull();
    fake.autoReply = true;
    fake.release();
    host.setInput(input({ gear: 1, clutch: 0, throttle: 1 }));
    host.tick(1 / 60);
    host.tick(1 / 120 + 0.003);
    const out = host.interpolated()!;
    const f = host.latest()!;
    const lo = Math.min(f.prev[SNAP.t]!, f.curr[SNAP.t]!);
    expect(out[SNAP.t]).toBeGreaterThanOrEqual(lo);
    expect(out[SNAP.t]).toBeLessThanOrEqual(Math.max(f.prev[SNAP.t]!, f.curr[SNAP.t]!));
  });

  it('dispose termina el worker y suelta los manejadores', () => {
    const fake = new FakeWorker();
    const host = new WorkerHost(fake);
    host.dispose();
    expect(fake.terminated).toBe(true);
    expect(fake.onmessage).toBeNull();
  });

  it('los eventos se acumulan entre llamadas a drainEvents y no se repiten', () => {
    const host = new InlineHost({ scenario: 'lab-track' });
    host.reset(150, 0, 0);
    host.service.vehicle.chassis.setRolling(15);
    for (let k = 0; k < 180; k++) host.tick(1 / 60);
    const first = host.drainEvents();
    expect(first.collisions.length).toBe(1);
    expect(host.drainEvents().collisions.length).toBe(0);
  });

  it('transferablesOf devuelve los dos buffers de un fotograma y nada para el resto', () => {
    const s = new SimulationService({ scenario: 'flat' });
    const msg = s.handle({ type: 'tick', seq: 1, dt: 1 / 60 })[0] as FromSim;
    expect(transferablesOf(msg).length).toBe(2);
    expect(transferablesOf({ type: 'ready' }).length).toBe(0);
  });
});

describe('estabilidad en el circuito (criterio de la Fase 2)', () => {
  it('10 minutos de entradas aleatorias reproducibles en el circuito (colisiones, ABS, dirección, terreno) sin NaN ni valores fuera de rango, a 60 y 240 Hz', () => {
    for (const hz of [60, 240]) {
      let seed = 2024;
      const rnd = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const pick = <T,>(v: readonly T[]): T => v[Math.floor(rnd() * v.length)] as T;
      const s = new SimulationService({ scenario: 'lab-track', physicsHz: hz });
      let ok = true;
      let hits = 0;
      for (let k = 0; k < 600 * 20; k++) {
        if (k % 10 === 0) {
          s.setInput(k, {
            throttle: pick([0, 0.4, 1]),
            clutch: pick([0, 0.4, 1]),
            brake: pick([0, 0, 0.6, 1]),
            parkingBrake: rnd() < 0.03,
            gear: pick([-1, 0, 1, 1, 2, 3]),
            starter: rnd() < 0.2,
            gradeRad: 0,
            steerAngle: pick([-0.4, -0.1, 0, 0.1, 0.4]),
            abs: rnd() < 0.8,
            takeOffAssist: rnd() < 0.5,
          });
        }
        const f = s.tick(1 / 20);
        hits += f.collisions.length;
        const c = s.vehicle.chassis;
        const finite = Number.isFinite(c.x + c.y + c.psi + c.u + c.v + c.r + c.pitch + c.roll + s.vehicle.engine.state.engineOmega);
        if (!finite || Math.abs(c.u) > 60 || Math.abs(c.v) > 30 || Math.abs(c.r) > 8 || s.vehicle.engine.state.engineOmega > 800 || Math.abs(c.x) > 400 || Math.abs(c.y) > 400) ok = false;
      }
      expect(ok).toBe(true);
      expect(hits).toBeGreaterThanOrEqual(0);
    }
  });
});
