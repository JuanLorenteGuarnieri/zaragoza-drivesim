/**
 * Punto de entrada de sim-core (sin DOM, React ni render; ADR-0004).
 * Hoy solo fija constantes y contratos mínimos: la simulación se implementa en la Fase 2.
 */

/** Frecuencia base provisional de la física (se confirma en los spikes S-05/S-06). */
export const PHYSICS_HZ = 120;

/** Entrada normalizada: teclado, mando y volante se traducen a esto (docs/ARCHITECTURE.md §2.1). */
export interface InputFrame {
  /** Marca de tiempo de simulación, en segundos. */
  readonly t: number;
  readonly throttle: number; // 0..1
  readonly brake: number; // 0..1
  readonly clutch: number; // 0..1 (1 = pisado a fondo)
  readonly steering: number; // -1..1
  readonly gear: number; // -1 = marcha atrás, 0 = punto muerto, 1..N
  readonly parkingBrake: boolean;
}

export * from './vehicle/params.ts';
export * from './vehicle/powertrain.ts';
export * from './clock.ts';
export * from './input/driver.ts';
export * from './vehicle/chassis.ts';
export * from './vehicle/coupled.ts';
export * from './world/terrain.ts';
export * from './world/collision.ts';
export * from './world/vehicle-contact.ts';
export * from './world/lab-track.ts';
export * from './host/index.ts';
export * from './road/index.ts';
export * from './traffic/index.ts';
export * from './evaluator/index.ts';
