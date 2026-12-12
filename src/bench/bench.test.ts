import { describe, expect, it } from 'vitest';
import { IBIZA_CHASSIS, PlanarVehicle } from '../sim-core/index.ts';
import { AGENT_STRIDE, decodeSnapshot, encodeSnapshot, SNAPSHOT_HEADER, snapshotLength } from './protocol.ts';
import { mean, percentile, round } from './stats.ts';

describe('estadísticas del banco', () => {
  it('percentil por posición y media', () => {
    const xs = [5, 1, 3, 2, 4, 10, 9, 8, 7, 6];
    expect(percentile(xs, 0.5)).toBe(6);
    expect(percentile(xs, 0.95)).toBe(10);
    expect(percentile([], 0.5)).toBe(0);
    expect(mean([1, 2, 3])).toBe(2);
    expect(round(1.23456, 2)).toBe(1.23);
  });
});

describe('protocolo de instantáneas', () => {
  it('codifica y decodifica la cabecera sin pérdida (incluida una marca de tiempo de época en ms)', () => {
    const car = new PlanarVehicle(IBIZA_CHASSIS);
    car.setRolling(12);
    for (let k = 0; k < 240; k++) car.step({ steerAngle: 0.03, driveTorque: 200, brake: 0 }, 1 / 120);
    const buf = new Float64Array(snapshotLength(3));
    const stamp = 1_764_900_000_123.456; // no cabe en float32
    encodeSnapshot(buf, car, { stamp, ackSeq: 41, stepMicrosAvg: 2.5, stepMicrosMax: 9, agentCount: 3 });
    const v = decodeSnapshot(buf);
    expect(v.stamp).toBe(stamp);
    expect(v.ackSeq).toBe(41);
    expect(v.x).toBe(car.x);
    expect(v.psi).toBe(car.psi);
    expect(v.u).toBe(car.u);
    expect(v.agentCount).toBe(3);
    expect(v.time).toBe(car.time);
  });

  it('la cabecera sola (sin agentes) contiene todos los campos, incluido el último', () => {
    const car = new PlanarVehicle(IBIZA_CHASSIS);
    for (let k = 0; k < 10; k++) car.step({ steerAngle: 0, driveTorque: 0, brake: 0 }, 1 / 120);
    const buf = new Float64Array(snapshotLength(0));
    encodeSnapshot(buf, car, { stamp: 1, ackSeq: 2, stepMicrosAvg: 3, stepMicrosMax: 4, agentCount: 0 });
    expect(decodeSnapshot(buf).time).toBe(car.time);
    expect(SNAPSHOT_HEADER).toBeGreaterThan(19); // el último campo usado es el índice 19
  });

  it('el tamaño crece con los agentes', () => {
    expect(snapshotLength(0)).toBe(SNAPSHOT_HEADER);
    expect(snapshotLength(200)).toBe(SNAPSHOT_HEADER + 200 * AGENT_STRIDE);
  });
});
