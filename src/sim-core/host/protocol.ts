import type { PowertrainEvent } from '../vehicle/powertrain.ts';
import type { CoupledInput } from '../vehicle/coupled.ts';
import type { ContactEvent } from '../world/collision.ts';

/** Configuración del servicio de simulación. */
export interface HostConfig {
  /** Frecuencia del paso fijo de física (Hz). */
  readonly physicsHz: number;
  readonly maxStepsPerFrame: number;
  /** Subpasos internos del vehículo por paso. */
  readonly substeps: number;
  /** Escenario: 'flat' (llano, sin mundo) o 'lab-track' (circuito del laboratorio). */
  readonly scenario: 'flat' | 'lab-track';
}

export const DEFAULT_HOST_CONFIG: HostConfig = { physicsHz: 120, maxStepsPerFrame: 8, substeps: 4, scenario: 'lab-track' };

/** Resultado de un fotograma de simulación (lo que recibe el render). */
export interface HostFrame {
  /** Instantánea ANTERIOR al último paso y POSTERIOR al último paso; el render interpola con `alpha`. */
  readonly prev: Float64Array;
  readonly curr: Float64Array;
  readonly alpha: number;
  /** Pasos de física ejecutados en este fotograma. */
  readonly steps: number;
  readonly engineEvents: PowertrainEvent[];
  readonly collisions: ContactEvent[];
  /** Segundos de simulación descartados por la espiral de la muerte (acumulado). */
  readonly droppedSeconds: number;
  /** Media de microsegundos por paso de física en este fotograma (0 si no hubo pasos). */
  readonly stepMicros: number;
}

export type ToSim =
  | { readonly type: 'init'; readonly config?: Partial<HostConfig> }
  | { readonly type: 'input'; readonly seq: number; readonly input: CoupledInput }
  /** Avanza la simulación `dt` segundos reales (suma de los fotogramas desde el último envío). */
  | { readonly type: 'tick'; readonly seq: number; readonly dt: number }
  | { readonly type: 'reset'; readonly x: number; readonly y: number; readonly psi: number };

export type FromSim =
  | { readonly type: 'ready' }
  | { readonly type: 'frame'; readonly tickSeq: number; readonly inputSeq: number; readonly frame: HostFrame }
  | { readonly type: 'error'; readonly message: string };

/** Buffers que conviene TRANSFERIR (sin copiar) al publicar un mensaje del servicio. */
export function transferablesOf(msg: FromSim): ArrayBuffer[] {
  return msg.type === 'frame' ? [msg.frame.prev.buffer as ArrayBuffer, msg.frame.curr.buffer as ArrayBuffer] : [];
}
