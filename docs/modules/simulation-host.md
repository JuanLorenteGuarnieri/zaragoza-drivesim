# SimulationHost (`src/sim-core/host/`, `src/sim-host/`)

**Decisión:** ADR-0011 (y la enmienda a ADR-0004, aprobada el 06/12/2026). **Estado:** servicio, protocolo, `InlineHost` y `WorkerHost` implementados y probados en Node con un worker falso (20 pruebas, 10 mutaciones detectadas de 10). **El worker real (`src/sim-host/sim.worker.ts`) y `createSimulationHost` están escritos pero no los ha construido Vite ni se han ejecutado en un navegador** (nada del laboratorio los importa todavía).

## Piezas
| Pieza | Qué hace |
|---|---|
| `SimulationService` (`service.ts`) | Lógica pura: reloj de paso fijo + `CoupledVehicle` + mundo (escenario `flat` o `lab-track`). `tick(frameSeconds)` ejecuta los pasos que toquen y devuelve **una instantánea doble** (antes y después del último paso) y los eventos. `handle(msg)` procesa el protocolo |
| Instantánea (`snapshot.ts`) | `Float64Array(24)` de diseño fijo (`SNAP`), transferible sin copia; `interpolateSnapshots(prev, curr, alpha)` (rumbo por el arco corto; marcha, banderas y par del estado nuevo) |
| Protocolo (`protocol.ts`) | `ToSim`: `init`, `input`, `tick`, `reset`. `FromSim`: `ready`, `frame`, `error`. `transferablesOf` |
| `InlineHost` (`host.ts`) | Ejecuta el servicio en el hilo principal: latencia 0 |
| `WorkerHost` (`host.ts`) | Habla con un `WorkerLike`: un `tick` por fotograma de pantalla con **contrapresión** (un solo tick en vuelo; el tiempo de los intermedios se acumula, máx. 0,25 s) y entrada previa a `ready` retenida |
| `sim.worker.ts`, `create-host.ts` (`src/sim-host/`) | Transporte del worker y fábrica con caída a `inline` |

## Por qué así (evidencia de S-05, `#/bench`)
- El paso de simulación cuesta 15–22 µs: el hilo principal lo soporta sin un solo fotograma largo y con latencia cero. El worker añadió 4–16 ms de latencia sin ventaja de rendimiento a esas cargas.
- La anomalía de 86 instantáneas/s con 1 000 agentes se atribuyó (sin verificar) al temporizador del worker: por eso el worker se despierta **por mensaje**, no por `setTimeout`, y publica **una instantánea por fotograma**, no por paso.

## Qué usa el laboratorio
`#/lab` ejecuta el vehículo **inline** y con el modelo de conductor **dentro del paso** (así la realimentación por rpm del anticalado sigue a 120 Hz). `SimulationHost` es la infraestructura para el simulador (tráfico, peatones y evaluador irán al worker cuando su coste lo pida).

## Pendiente
- Construir con Vite y probar el worker real en un navegador (Chrome y Firefox); medir latencia con `#/bench`.
- Llevar el modelo de conductor al servicio si algún día el vehículo del jugador va al worker (hoy el servicio recibe pedales ya resueltos).
- Mundo del servicio: hoy los dos escenarios son fijos; la Fase 1 aportará los sectores reales.
