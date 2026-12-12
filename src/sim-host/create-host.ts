import { InlineHost, WorkerHost } from '../sim-core/index.ts';
import type { HostConfig, SimulationHost, WorkerLike } from '../sim-core/index.ts';

export type HostMode = 'inline' | 'worker';

/**
 * Crea el host de simulación. `inline` (por defecto) ejecuta el servicio en el hilo principal: latencia 0 y coste de 15–100 µs por
 * paso (S-05/S-14). `worker` lo ejecuta en un Worker de módulo con contrapresión (ADR-0011); si el navegador no lo soporta, o falla
 * al crearlo, se cae a `inline`.
 */
export function createSimulationHost(mode: HostMode = 'inline', config: Partial<HostConfig> = {}): SimulationHost {
  if (mode === 'worker' && typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      return new WorkerHost(worker as unknown as WorkerLike, config);
    } catch {
      /* se cae a inline */
    }
  }
  return new InlineHost(config);
}
