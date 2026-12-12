import { FixedStepClock, IBIZA_CHASSIS, PlanarVehicle } from '../sim-core/index.ts';
import { decodeSnapshot } from './protocol.ts';
import type { SnapshotView, ToWorker } from './protocol.ts';
import { mean, percentile, round } from './stats.ts';

export type BenchMode = 'worker' | 'inline';
export interface BenchCase {
  readonly label: string;
  readonly mode: BenchMode;
  readonly agents: number;
}

export interface BenchResult {
  readonly label: string;
  readonly mode: BenchMode;
  readonly agents: number;
  readonly seconds: number;
  readonly frames: number;
  readonly frameP50Ms: number;
  readonly frameP95Ms: number;
  readonly frameP99Ms: number;
  readonly frameMaxMs: number;
  /** Tiempo desde que se envía una entrada hasta recibir una instantánea que ya la refleja (solo modo worker). */
  readonly inputLatencyP50Ms: number;
  readonly inputLatencyP95Ms: number;
  readonly inputLatencyP99Ms: number;
  /** Antigüedad de la última instantánea disponible en el momento de dibujar. */
  readonly stateAgeP50Ms: number;
  readonly stateAgeP95Ms: number;
  readonly snapshotsPerSecond: number;
  readonly simStepMicrosAvg: number;
  readonly simStepMicrosMax: number;
  readonly longFrames: number;
}

const epochNow = (): number => performance.timeOrigin + performance.now();

export const DEFAULT_CASES: readonly BenchCase[] = [
  { label: 'Hilo principal (sin worker)', mode: 'inline', agents: 0 },
  { label: 'Worker · solo el coche', mode: 'worker', agents: 0 },
  { label: 'Worker · coche + 200 agentes', mode: 'worker', agents: 200 },
  { label: 'Worker · coche + 1000 agentes', mode: 'worker', agents: 1000 },
];

/** Ejecuta un caso durante `seconds` con un bucle requestAnimationFrame y devuelve las métricas. */
export function runBench(c: BenchCase, seconds: number): Promise<BenchResult> {
  return new Promise((resolve) => {
    const frameMs: number[] = [];
    const latencies: number[] = [];
    const ages: number[] = [];
    let snapshots = 0;
    let stepAvg = 0;
    let stepMax = 0;
    let latest: SnapshotView | null = null;
    let seq = 0;
    const pending = new Map<number, number>();
    let worker: Worker | null = null;
    let car: PlanarVehicle | null = null;
    const clock = new FixedStepClock(1 / 120, 16);
    let inlineSum = 0;
    let inlineCount = 0;
    let inlineMax = 0;

    if (c.mode === 'worker') {
      worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<Float64Array>): void => {
        const received = epochNow();
        const snap = decodeSnapshot(e.data);
        latest = snap;
        snapshots++;
        stepAvg = snap.stepMicrosAvg;
        stepMax = snap.stepMicrosMax;
        for (const [s, sentAt] of pending) {
          if (s <= snap.ackSeq) {
            latencies.push(received - sentAt);
            pending.delete(s);
          }
        }
      };
      const start: ToWorker = { type: 'start', agents: c.agents, hz: 120 };
      worker.postMessage(start);
    } else {
      car = new PlanarVehicle(IBIZA_CHASSIS);
      car.setRolling(15);
    }

    const t0 = performance.now();
    let lastFrame = t0;
    const frame = (now: number): void => {
      const dt = now - lastFrame;
      lastFrame = now;
      if (frameMs.length > 0 || now > t0 + 100) frameMs.push(dt); // ignora el primer fotograma (arranque)
      const t = (now - t0) / 1000;
      const steer = 0.05 * Math.sin(t * 2);
      if (worker !== null) {
        const sentAt = epochNow();
        pending.set(seq, sentAt);
        const msg: ToWorker = { type: 'input', seq, sentAt, steer, torque: 300, brake: 0 };
        worker.postMessage(msg);
        seq++;
        if (latest !== null) ages.push(epochNow() - latest.stamp);
      } else if (car !== null) {
        const steps = clock.advance(dt / 1000);
        for (let k = 0; k < steps; k++) {
          const s0 = performance.now();
          car.step({ steerAngle: steer, driveTorque: 300, brake: 0 }, clock.stepSeconds);
          const micros = (performance.now() - s0) * 1000;
          inlineSum += micros;
          inlineMax = Math.max(inlineMax, micros);
          inlineCount++;
        }
      }
      if (now - t0 < seconds * 1000) {
        requestAnimationFrame(frame);
        return;
      }
      worker?.postMessage({ type: 'stop' } satisfies ToWorker);
      worker?.terminate();
      const elapsed = (now - t0) / 1000;
      resolve({
        label: c.label,
        mode: c.mode,
        agents: c.agents,
        seconds: round(elapsed, 1),
        frames: frameMs.length,
        frameP50Ms: round(percentile(frameMs, 0.5)),
        frameP95Ms: round(percentile(frameMs, 0.95)),
        frameP99Ms: round(percentile(frameMs, 0.99)),
        frameMaxMs: round(Math.max(0, ...frameMs)),
        inputLatencyP50Ms: round(percentile(latencies, 0.5)),
        inputLatencyP95Ms: round(percentile(latencies, 0.95)),
        inputLatencyP99Ms: round(percentile(latencies, 0.99)),
        stateAgeP50Ms: round(percentile(ages, 0.5)),
        stateAgeP95Ms: round(percentile(ages, 0.95)),
        snapshotsPerSecond: round(snapshots / elapsed, 1),
        simStepMicrosAvg: round(c.mode === 'worker' ? stepAvg : inlineCount === 0 ? 0 : inlineSum / inlineCount),
        simStepMicrosMax: round(c.mode === 'worker' ? stepMax : inlineMax),
        longFrames: frameMs.filter((m) => m > 25).length,
      });
    };
    requestAnimationFrame(frame);
    void mean; // reservado para resúmenes futuros
  });
}
