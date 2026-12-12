import { PlanarVehicle } from '../sim-core/index.ts';

/**
 * Protocolo main ↔ worker del banco #/bench (S-05). La instantánea es un Float64Array transferible (sin copias, sin
 * SharedArrayBuffer): cabecera fija + `agentCount` agentes de 7 valores cada uno.
 */
export const SNAPSHOT_HEADER = 24;
export const AGENT_STRIDE = 7;

export type ToWorker =
  | { readonly type: 'start'; readonly agents: number; readonly hz: number }
  | { readonly type: 'input'; readonly seq: number; readonly sentAt: number; readonly steer: number; readonly torque: number; readonly brake: number }
  | { readonly type: 'stop' };

export interface SnapshotMeta {
  /** Marca de tiempo (ms, época) del instante en que el worker publicó la instantánea. */
  readonly stamp: number;
  /** Última secuencia de entrada ya aplicada por la simulación. */
  readonly ackSeq: number;
  readonly stepMicrosAvg: number;
  readonly stepMicrosMax: number;
  readonly agentCount: number;
}

export interface SnapshotView extends SnapshotMeta {
  readonly time: number;
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  readonly u: number;
  readonly v: number;
  readonly r: number;
}

export const snapshotLength = (agents: number): number => SNAPSHOT_HEADER + agents * AGENT_STRIDE;

export function encodeSnapshot(out: Float64Array, car: PlanarVehicle, meta: SnapshotMeta): void {
  out[0] = meta.stamp;
  out[1] = meta.ackSeq;
  out[2] = car.x;
  out[3] = car.y;
  out[4] = car.psi;
  out[5] = car.u;
  out[6] = car.v;
  out[7] = car.r;
  for (let i = 0; i < 4; i++) {
    out[8 + i] = car.omega[i] as number;
    out[12 + i] = car.fz[i] as number;
  }
  out[16] = meta.stepMicrosAvg;
  out[17] = meta.stepMicrosMax;
  out[18] = meta.agentCount;
  out[19] = car.time;
}

export function decodeSnapshot(buf: Float64Array): SnapshotView {
  const at = (i: number): number => buf[i] ?? 0;
  return {
    stamp: at(0),
    ackSeq: at(1),
    x: at(2),
    y: at(3),
    psi: at(4),
    u: at(5),
    v: at(6),
    r: at(7),
    stepMicrosAvg: at(16),
    stepMicrosMax: at(17),
    agentCount: at(18),
    time: at(19),
  };
}
