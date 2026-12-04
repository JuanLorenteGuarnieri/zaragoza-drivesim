# ADR-0004: `sim-core` sin DOM, paso fijo y sin `SharedArrayBuffer`

**Estado:** Aceptado · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
La lógica de simulación no debe depender de React ni del render; debe poder ejecutarse en Worker, hilo principal y Node. GitHub Pages no permite fijar cabeceras `COOP/COEP`, por lo que `SharedArrayBuffer` no está garantizado.

## Decisión
1. `src/sim-core` solo usa APIs de ES2022 (sin DOM); lo impone `tsconfig.sim-core.json`.
2. Bucle de **paso fijo** con acumulador; render interpolado.
3. Comunicación worker↔UI con `postMessage` y `ArrayBuffer` **transferibles** (doble búfer); entradas normalizadas (`InputFrame`) para teclado, mando y volante.
4. Ejecución determinista: semilla + entradas.

## Opciones
| Opción | Evaluación |
|---|---|
| Física en hilo principal | Simple pero compite con render/UI. Permitida solo como `InlineHost` (tests, depuración). |
| Worker + `postMessage` transferible (elegida) | Funciona en Pages; añade ≈1 fotograma de latencia (medir en S-05). |
| Worker + `SharedArrayBuffer` | Requiere aislamiento cross-origin; no garantizado. |

## Consecuencias
Fácil: tests deterministas, repeticiones, evaluación sin navegador. Difícil: diseño cuidadoso de instantáneas; latencia de entrada a vigilar.

## Acciones
[x] tsconfig sin DOM · [ ] `SimulationHost` + `InlineHost`/`WorkerHost` (Fase 2) · [ ] Medir latencia (S-05).
