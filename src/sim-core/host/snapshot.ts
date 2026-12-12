import type { CoupledVehicle } from '../vehicle/coupled.ts';

/**
 * Instantánea del vehículo con DISEÑO FIJO en un Float64Array (transferible entre hilos, sin copias ni SharedArrayBuffer;
 * ADR-0004 y ADR-0011). El render interpola entre dos instantáneas consecutivas con `alpha`.
 */
export const SNAP = {
  t: 0,
  x: 1,
  y: 2,
  psi: 3,
  u: 4,
  v: 5,
  r: 6,
  pitch: 7,
  roll: 8,
  steer: 9,
  omegaFL: 10,
  omegaFR: 11,
  omegaRL: 12,
  omegaRR: 13,
  rpm: 14,
  gear: 15,
  clutchTorque: 16,
  position: 17,
  flags: 18,
  ax: 19,
  ay: 20,
  slipFL: 21,
  slipFR: 22,
  length: 24,
} as const;

/** Bits de `flags`. */
export const FLAG = { running: 1, clutchLocked: 2, stuck: 4, abs: 8, rev: 16 } as const;

export function writeSnapshot(v: CoupledVehicle, steer: number, out: Float64Array): void {
  const c = v.chassis;
  const s = v.engine.state;
  out[SNAP.t] = c.time;
  out[SNAP.x] = c.x;
  out[SNAP.y] = c.y;
  out[SNAP.psi] = c.psi;
  out[SNAP.u] = c.u;
  out[SNAP.v] = c.v;
  out[SNAP.r] = c.r;
  out[SNAP.pitch] = c.pitch;
  out[SNAP.roll] = c.roll;
  out[SNAP.steer] = steer;
  out[SNAP.omegaFL] = c.omega[0] as number;
  out[SNAP.omegaFR] = c.omega[1] as number;
  out[SNAP.omegaRL] = c.omega[2] as number;
  out[SNAP.omegaRR] = c.omega[3] as number;
  out[SNAP.rpm] = v.rpm;
  out[SNAP.gear] = s.gear;
  out[SNAP.clutchTorque] = s.clutchTorque;
  out[SNAP.position] = v.position;
  out[SNAP.flags] = (s.running ? FLAG.running : 0) | (s.clutchLocked ? FLAG.clutchLocked : 0) | (c.stuck ? FLAG.stuck : 0) | (c.absActive ? FLAG.abs : 0);
  out[SNAP.ax] = c.ax;
  out[SNAP.ay] = c.ay;
  out[SNAP.slipFL] = c.slipRatio[0] as number;
  out[SNAP.slipFR] = c.slipRatio[1] as number;
}

const TWO_PI = Math.PI * 2;

/** Interpolación para el render: lineal salvo el rumbo (arco corto); marcha, banderas y par se toman de la instantánea nueva. */
export function interpolateSnapshots(prev: Float64Array, curr: Float64Array, alpha: number, out: Float64Array): Float64Array {
  const a = Math.min(Math.max(alpha, 0), 1);
  for (let i = 0; i < SNAP.length; i++) out[i] = (prev[i] as number) + ((curr[i] as number) - (prev[i] as number)) * a;
  let dpsi = ((curr[SNAP.psi] as number) - (prev[SNAP.psi] as number)) % TWO_PI;
  if (dpsi > Math.PI) dpsi -= TWO_PI;
  else if (dpsi < -Math.PI) dpsi += TWO_PI;
  out[SNAP.psi] = (prev[SNAP.psi] as number) + dpsi * a;
  out[SNAP.gear] = curr[SNAP.gear] as number;
  out[SNAP.flags] = curr[SNAP.flags] as number;
  out[SNAP.clutchTorque] = curr[SNAP.clutchTorque] as number;
  return out;
}
