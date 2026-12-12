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

## Evidencia S-05 (`#/bench`, 06/12/2026, Chromium 150 en Electron)
Latencia entrada→estado con worker: **p50 4,0–4,6 ms; p99 10–11 ms (coche solo y 200 agentes), 16,5 ms con 1 000 agentes** (un fotograma = 16,7 ms): la suposición «≈1 fotograma» se confirma como **cota superior**. El hilo principal cuesta **cero latencia** y el paso de simulación solo 15–104 µs, sin un fotograma largo en ninguna configuración. Con 1 000 agentes solo llegan 86 instantáneas/s de 120 pasos/s (causa no determinada: pacing del worker, no el modelo).

**Enmienda ACEPTADA el 06/12/2026 e implementada (ADR-0011, `docs/modules/simulation-host.md`; no cambia la decisión de arriba):** (a) que el `SimulationHost` tenga `InlineHost` y `WorkerHost` intercambiables como ya prevé la arquitectura, y que el **coche del jugador** pueda ejecutarse inline mientras el coste del mundo sea pequeño; (b) que el **mundo** (tráfico, peatones, evaluador, colisiones) vaya a worker cuando su coste se acerque al presupuesto de fotograma; (c) publicar **una instantánea por fotograma de pantalla** (no una por paso) y despertar al worker por mensaje, no por `setTimeout`. Implementado: `SimulationService` + `InlineHost` + `WorkerHost` con contrapresión, probados en Node con un worker falso. **Falta** construir el worker real con Vite, probarlo en navegador y repetir `#/bench` en Chrome y Firefox independientes (varias ejecuciones).

## Acciones
[x] tsconfig sin DOM · [ ] `SimulationHost` + `InlineHost`/`WorkerHost` (Fase 2) · [x] Medir latencia (S-05, 06/12/2026; repetir en navegadores independientes).
