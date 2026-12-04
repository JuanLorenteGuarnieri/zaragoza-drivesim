# Resultados de spikes

Registro fechado. Cada entrada indica **quién ejecutó** y **dónde**, para no confundir evidencia local con evidencia de producción.

## S-03 (parcial) — Sondeo M0 en servidor local de Vite
**Fecha:** 04/12/2026 · **Ejecutó:** propietario del proyecto (resultado comunicado por él) · **Entorno:** `npm run dev`, `BASE_URL=/` · **Navegador:** no indicado (WebGPU disponible, por lo que casi seguro Chromium).

| Sondeo | Resultado | Lectura |
|---|---|---|
| WebGL2 | OK | Ruta base disponible |
| WebGPU | OK, adaptador obtenido | Disponible en este equipo; sigue siendo opcional (ADR-0003) |
| Workers / OffscreenCanvas | OK · 16 hilos lógicos | Margen amplio de paralelismo en este equipo; no representa el equipo base |
| Aislamiento cross-origin | `crossOriginIsolated=false`, sin `SharedArrayBuffer` | Coincide con lo esperado en Pages: no depender de ello (ADR-0004) |
| IndexedDB | OK | Sin incidencias |
| Cuota | uso 0 MB · cuota ≈ 380 GB · `persistente=false` | Normal: la app aún no llama a `navigator.storage.persist()` |
| Cache API / Service Worker | OK | Disponibles |
| HTTP Range | 206 · 16 bytes · `content-range: bytes 16-31/256` · sin `content-encoding` | Correcto **en Vite dev** |
| WebAssembly | `application/wasm` · compila | Correcto **en Vite dev** |

**Qué NO demuestra:** el servidor de desarrollo de Vite no es GitHub Pages. Range, MIME de `.wasm`, compresión de binarios y caché pueden comportarse distinto en Pages; tampoco hay datos de Firefox ni Safari.

**Pendiente para cerrar S-03:** repetir el sondeo en la URL real de Pages tras el primer despliegue (y, si es posible, en Firefox y Safari) y anotar aquí los resultados. Aceptación: `Range = 206` correcto y `.wasm` con MIME válido, o plan alternativo documentado.

## S-06 (parcial) — Prototipo de motor, embrague y caja (`src/sim-core/vehicle/`)
**Fecha:** 04/12/2026 · **Ejecutó:** Claude, en su entorno de trabajo (Node 22, sin red) · **Código:** `params.ts`, `powertrain.ts`, `powertrain.test.ts`.

**Cómo se verificó (y qué no):**
- Las 17 pruebas de `powertrain.test.ts` se ejecutaron con un **mini-sustituto de `vitest`** (no el real, que no se pudo instalar) y pasan. **Ejecuta `npm run ci` para confirmarlo con Vitest real.**
- `tsc` 6.0.3 estricto (`noUncheckedIndexedAccess`) pasa sobre `src/sim-core` con un `.d.ts` simulado de `vitest`; **la parte React/DOM (`tsconfig.app.json`) no se comprobó aquí.**
- **Comprobación por mutación:** se rompió el modelo a propósito (embrague sin límite de par, sin calado, sin rozamiento estático, lógica antigua de cruce de deslizamiento) y se verificó que alguna prueba falla en cada caso. La primera pasada **no** detectaba la lógica antigua de cruce; se añadió una prueba determinista que sí la detecta.

**Hallazgo corregido durante el desarrollo:** al perder el bloqueo con deslizamiento exactamente 0, la versión inicial acoplaba de nuevo "inelásticamente" y **superaba la capacidad del embrague en ese subpaso** (error lógico real, ahora cubierto por prueba). En mis exploraciones no produjo un síntoma visible; una lectura mía de un valor en km/h como m/s me hizo pensar lo contrario, y la rectifico aquí.

**Qué modela:** motor (curva de par, arrastre, ralentí con PI, limitador, calado por umbral de rpm, arranque con seguro), embrague con punto de fricción y estados bloqueado/deslizando (par cinético ±Tcap; acople inelástico al anularse el deslizamiento), caja de 5 marchas + marcha atrás, y dinámica longitudinal (rodadura, aerodinámica, pendiente, freno de servicio y de estacionamiento, rozamiento estático), con 4 subpasos internos.
**Qué NO modela todavía:** deslizamiento de neumáticos, transferencia de masas, dirección, suspensión, sincronizadores ni `GEAR_GRIND`, ABS. Los parámetros son de **referencia, sin calibrar**.

| Medida (120 Hz, conductor simulado) | Resultado | Criterio de `vehicle-physics.md` §4 |
|---|---|---|
| Calado en 3.ª, embrague soltado en 0,2 s sin acelerar | ENGINE_STALL a los 0,117 s | Calado en < 1 s → **cumple** |
| Frenada 30 / 50 / 90 km/h (en seco, μ=0,9) | 3,98 / 11,04 / 35,54 m frente a v²/(2μg) = 3,93 / 10,93 / 35,41 m | ±10 % → **cumple** (+1,3 % a +1,2 %) |
| Arranque en pendiente del 10 % con freno de mano | retroceso 0,000 m, sin calado, termina avanzando | Retroceso < 0,1 m → **cumple** |
| Mismo arranque sin freno de mano | retroceso medible (~1 m) | Retroceso medible → **cumple** |
| Freno de mano sostiene en 10 % | desplazamiento < 1e-6 m en 3 s | → **cumple** |
| Equivalencia entre 60 / 120 / 240 Hz | velocidad a los 7 s dentro del 3 %; 0–100 km/h: 15,12 / 15,13 / 15,13 s | Sin divergencia → **cumple** |
| 10 min de entradas aleatorias reproducibles a 60/120/240 Hz | sin NaN, velocidades y rpm acotadas, par de embrague ≤ Tcap | Estabilidad numérica → **cumple** |
| Determinismo | estado idéntico en dos ejecuciones | **cumple** |
| 0–60 / 0–100 km/h con conductor simulado (salida de 2 s + cambios a 6000 rpm) | 7,6 s / 15,1 s | "±10 % de un modelo de referencia" → **sin evaluar**: no hay modelo de referencia elegido ni calibración |

**Qué demuestra y qué no:** demuestra que el modelo de embrague con estados bloqueado/deslizando es **numéricamente estable a 60–240 Hz** y reproduce cualitativamente calado, punto de fricción, freno motor y arranque en pendiente. **No demuestra** que se sienta bien con teclado (eso exige probarlo en el navegador con entradas reales), ni realismo cuantitativo (sin calibrar), ni que Rapier lo integre sin problemas (S-05). Veredicto provisional: **la ruta "transmisión propia" de ADR-0005 es viable**; queda abierta la comparación con Jolt.

### S-06 · Banco de pruebas de conducción (`#/lab`) — construido, **pendiente de tu evaluación**
**Fecha:** 04/12/2026 · **Ejecutó:** Claude (código y pruebas en Node); **la interfaz no se ha ejecutado en ningún navegador.**
- 42 pruebas ejecutables en Node (reloj de paso fijo, conductor, sesión, teclas, ruta, tren motriz) pasan con el mini-sustituto de vitest; 7 mutaciones del código nuevo se detectan.
- `tsc` estricto pasa sobre `sim-core` y sobre la app **con declaraciones simuladas de React/Vite**: valida mi código y su uso de `sim-core`, no el uso correcto de la API real de React.
- Falta: que lo abras (`#/lab`), sigas el protocolo de `docs/modules/driving-lab.md` y pegues el resumen. Con eso se cierra S-06 como aprobado, ajustado o rechazado.
