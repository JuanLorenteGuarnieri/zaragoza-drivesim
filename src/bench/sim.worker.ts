import { FixedStepClock, IBIZA_CHASSIS, PlanarVehicle } from '../sim-core/index.ts';
import { AGENT_STRIDE, encodeSnapshot, SNAPSHOT_HEADER, snapshotLength } from './protocol.ts';
import type { ToWorker } from './protocol.ts';

/**
 * Worker del banco #/bench: ejecuta el modelo propio a paso fijo y publica una instantánea transferible por paso.
 * Los "agentes" son ruido de coste: avanzan por una circunferencia para que la carga de mensajes sea realista.
 */
const now = (): number => performance.timeOrigin + performance.now();

let car = new PlanarVehicle(IBIZA_CHASSIS);
let clock = new FixedStepClock(1 / 120, 16);
let agents = 0;
let agentData = new Float64Array(0);
let input = { steer: 0, torque: 0, brake: 0 };
let ackSeq = -1;
let timer: ReturnType<typeof setTimeout> | undefined;
let last = 0;
let stepMicrosSum = 0;
let stepMicrosMax = 0;
let stepCount = 0;

function advanceAgents(t: number): void {
  for (let i = 0; i < agents; i++) {
    const base = i * AGENT_STRIDE;
    const phase = i * 0.37 + t * (0.2 + (i % 7) * 0.03);
    agentData[base] = i;
    agentData[base + 1] = 1;
    agentData[base + 2] = 100 * Math.cos(phase);
    agentData[base + 3] = 100 * Math.sin(phase);
    agentData[base + 4] = 0;
    agentData[base + 5] = phase;
    agentData[base + 6] = 8;
  }
}

function loop(): void {
  const t = performance.now();
  const steps = clock.advance((t - last) / 1000);
  last = t;
  for (let k = 0; k < steps; k++) {
    const t0 = performance.now();
    car.step({ steerAngle: input.steer, driveTorque: input.torque, brake: input.brake }, clock.stepSeconds);
    advanceAgents(car.time);
    const micros = (performance.now() - t0) * 1000;
    stepMicrosSum += micros;
    stepMicrosMax = Math.max(stepMicrosMax, micros);
    stepCount++;
  }
  if (steps > 0) {
    const out = new Float64Array(snapshotLength(agents));
    encodeSnapshot(out, car, { stamp: now(), ackSeq, stepMicrosAvg: stepCount === 0 ? 0 : stepMicrosSum / stepCount, stepMicrosMax, agentCount: agents });
    out.set(agentData, SNAPSHOT_HEADER);
    self.postMessage(out, { transfer: [out.buffer] });
  }
  timer = setTimeout(loop, 2);
}

self.onmessage = (event: MessageEvent<ToWorker>): void => {
  const msg = event.data;
  if (msg.type === 'start') {
    car = new PlanarVehicle(IBIZA_CHASSIS);
    car.setRolling(15);
    clock = new FixedStepClock(1 / msg.hz, 16);
    agents = msg.agents;
    agentData = new Float64Array(agents * AGENT_STRIDE);
    input = { steer: 0, torque: 0, brake: 0 };
    ackSeq = -1;
    stepMicrosSum = stepMicrosMax = stepCount = 0;
    last = performance.now();
    if (timer !== undefined) clearTimeout(timer);
    loop();
  } else if (msg.type === 'input') {
    input = { steer: msg.steer, torque: msg.torque, brake: msg.brake };
    ackSeq = msg.seq;
  } else if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
};
