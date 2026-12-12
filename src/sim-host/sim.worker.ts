import { SimulationService, transferablesOf } from '../sim-core/index.ts';
import type { FromSim, ToSim } from '../sim-core/index.ts';

/**
 * Worker de la simulación (ADR-0011): solo hace de TRANSPORTE. Toda la lógica está en `SimulationService` (sim-core), que se prueba
 * en Node. Se le despierta por mensaje (`tick`), no por temporizador, y publica una instantánea doble por tick, transferida sin copia.
 */
let service: SimulationService | null = null;

self.onmessage = (event: MessageEvent<ToSim>): void => {
  const msg = event.data;
  let out: FromSim[];
  if (msg.type === 'init') {
    service = new SimulationService(msg.config);
    out = [{ type: 'ready' }];
  } else if (service === null) {
    out = [{ type: 'error', message: 'el worker recibió un mensaje antes de init' }];
  } else {
    out = service.handle(msg);
  }
  for (const m of out) self.postMessage(m, { transfer: transferablesOf(m) });
};
