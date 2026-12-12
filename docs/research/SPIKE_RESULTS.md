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

## S-03 — cerrado en GitHub Pages real
**Fecha:** 04/12/2026 · **Ejecutó:** propietario (resultado comunicado por él) · **URL:** `…/zaragoza-drivesim/` · **Navegador del resultado detallado:** Electron/Chromium (agente de usuario de VS Code); el propietario informa además de que compila y funciona en otros navegadores, **sin detalle**.

| Sondeo | Resultado en Pages |
|---|---|
| `BASE_URL` / ubicación | `/zaragoza-drivesim/` / `/zaragoza-drivesim/` (la `base` funciona en subruta) |
| HTTP Range | 206, 16 bytes, `content-range: bytes 16-31/256`, sin `content-encoding` |
| WebAssembly | `application/wasm`, compila (instantiateStreaming utilizable) |
| `crossOriginIsolated` / `SharedArrayBuffer` | `false` / no disponible (como se esperaba; ADR-0004 se mantiene) |
| IndexedDB, Cache API, Service Worker, Workers, WebGL2, WebGPU | OK |

**Veredicto:** S-03 **aprobado** para Chromium. **Pendiente de detalle:** Firefox y Safari (Range con `Content-Encoding`, riesgo R9). No bloquea.

## S-06 — primera evaluación con teclado (propietario)
**Datos recibidos (v1 del banco):** 139 s de sesión, 1 calado, máximo 1025 rpm y 3,7 km/h, 0 retroceso, notas: embrague 4/5, acelerador y freno 4/5, **"¿se puede aprender a salir sin calar?" 2/5**. Comentario: el ralentí debería rondar 1000 rpm; en su coche real basta ir soltando el embrague poco a poco, mientras que en el banco había que acelerar hasta ~1500 rpm. Pide investigar los parámetros de un coche normal.

**Diagnóstico (causas distintas, todas mías):**
1. **Parámetros sin base:** par máximo 130 N·m (real 93), capacidad de embrague 250 N·m (2,7× el par; típico 1,4–1,8×), 1.ª a 1000 rpm = 3,5 km/h (real 6,1) y ralentí 850 rpm.
2. **Control de ralentí ingenuo:** PI lento sin aire base (el ralentí se hundía a ~820 rpm antes de tocar el embrague), sin derivada y sin la **ayuda de arranque** que anticipa la carga del embrague en coches reales.
3. **Suelta del embrague del banco poco realista:** rampa lineal a ritmo constante. Un conductor baja rápido hasta el contacto y pasa **despacio** por él; con la rampa lineal el par de embrague crecía más deprisa de lo que el coche podía acelerar, y no se podía "ir soltando poco a poco".
4. **Mis pruebas no lo detectaron:** pasaban con parámetros genéricos y sin reproducir tu intento (salir sin acelerar con la tecla). Ahora hay una prueba que lo reproduce exactamente.

**Cambios (04/12/2026):** coche de referencia SEAT Ibiza 1.0 MPI (`docs/modules/vehicle-reference-data.md`); control de ralentí con aire base, PI, derivada y ayuda de arranque (retirada al acoplar); suelta con tecla consciente del contacto (`clutchBiteSeconds`, 2,5 s por defecto); interruptor de la ayuda en el banco; modelo genérico antiguo conservado solo como segunda configuración de robustez.

**Resultado en Node (no en tu navegador):** 61 pruebas correctas con el mini-sustituto de vitest; 8 mutaciones de la calibración y el control detectadas (una sobrevivió a la primera pasada —quitar el aire base— y se añadió una prueba). Salida sin acelerar en llano: ✓ con 1,5, 2,5 y 4 s por el contacto, acabando a ~5,7 km/h y ~940 rpm; ✓ con 3 % de pendiente; **cala con 10 %** (esperable en un 1.0 de 80 CV) y **cala sin la ayuda de arranque**. Arranque en pendiente del 10 % con freno de mano: 0,000 m de retroceso a 60/120/240 Hz; sin freno de mano: ≈1,1 m. Contraste con ficha: velocidad máxima −2,7 %, 0–100 km/h +9 a +16 %.
**Estado:** S-06 **ajustado, pendiente de tu segunda evaluación.**

## S-05 — física del vehículo (concluido, 06/12/2026)
**Ejecutaron:** Claude en Node (sin red) y **el propietario** el banco de Rapier (Node) y `#/bench` (Chromium 150 dentro de Electron/VS Code). Informe completo: `docs/research/S05_PHYSICS_EVALUATION.md`. **Decisión: ADR-0005 aceptado (dinámica propia).**

| Pregunta | Resultado | Estado |
|---|---|---|
| ¿Qué modela el controlador de Rapier? | Cuerpo rígido con ruedas por raycast; fuerza motriz, freno, dirección; adherencia por dos multiplicadores; sin curva de neumático ni giro de rueda acoplado | 🟢 documental |
| ¿Es estable Rapier? | Sí: sin NaN ni deriva; 5,3 µs/paso (38,8 con 200 cuerpos, 217 con 1 000) | ✔ medido por el propietario |
| ¿Converge Rapier con el paso? | **No del todo:** guiñada en curva 0,902 / 0,948 / 0,973 × la cinemática a 60/120/240 Hz (8 %); 1,33–1,45 g (sin límite de adherencia con `frictionSlip` = 10, valor de mi banco) | ✔ medido (⚠ mi banco tenía windup: cifras recalculadas con la velocidad real) |
| ¿Es estable y convergente el modelo propio? | Sí: guiñada idéntica a 5 cifras a 60/120/240 Hz (también a 30,5 m/s: 0,477× y 0,71 g); 10 min aleatorios sin NaN | ✔ ejecutado |
| ¿Se comporta como un coche? | Subviraje creciente con la velocidad, límite lateral 0,79 g, frenada = par nominal (0,27 / 0,45 / 0,62 g), bloqueo delantero a fondo (0,68 g) | ✔ cualitativo; valores 🔴 sin calibrar |
| Coste del modelo propio | 3,5–14,5 µs por paso (chasis); 15–22 µs con el tren motriz acoplado | ✔ |
| Precisión de 32 bits (Rapier real) | 0,1 m/s durante 60 s: +2,5 % a 500 m, **+17 % a 2 km**, **congelado a 20 km**; a 14 m/s ≤ 0,45 % → **origen flotante ≤ 500 m** (ADR-0009) | ✔ medido (peor que mi emulación) |
| Latencia del worker en navegador (`#/bench`) | p50 4,0–4,6 ms; p99 10–11 ms (coche solo y 200 agentes), 16,5 ms con 1 000; hilo principal: 0 ms; 60 fps y 0 fotogramas largos en todo; paso de simulación 15–104 µs | ✔ ejecutado (una vez, en Electron; 86 instantáneas/s con 1 000 agentes: causa sin determinar) |

**Correcciones a mi primera entrega (06/12):** tres defectos míos en el chasis, hallados al prototipar S-14 (freno aplicado tras el paso implícito → frenaba 30–100 % más que su par; un solo paso de Newton → ciclo límite en la rueda saturada; el cuerpo usaba la fuerza en ω vieja → resistencia espuria ∝ h). Giro, límite lateral y escalón de volante **no cambian**; las frenadas pasan de 0,38 / 0,58 / 0,72 g a 0,27 / 0,45 / 0,62 g. Detalle en `S05_PHYSICS_EVALUATION.md` §4.6.

**Verificación:** 96 pruebas de `sim-core` + 12 de `lab` + 4 de `bench` con sustituto mínimo de vitest; `tsc` estricto sobre `sim-core`; análisis de mutaciones del chasis y del acoplamiento (14: 12 detectadas, 1 equivalente, 1 casi equivalente). **`npm run ci` (Vitest real, `vite build`) no se ha ejecutado tras estos cambios.**

## S-14 — acoplamiento del tren motriz con las ruedas (prototipo, 06/12/2026)
**Ejecutó:** Claude, en Node. Informe: `docs/research/S14_DRIVETRAIN_COUPLING.md`.

| Pregunta | Resultado | Estado |
|---|---|---|
| ¿Se puede acoplar sin inestabilidad? | Sí: motor + embrague + caja + diferencial abierto + 2 ruedas con neumático, resuelto como sistema rígido (Newton 2×2 con búsqueda en línea); estable y mismo resultado a 60/120/240 Hz, 10 min aleatorios sin NaN, determinista | ✔ |
| ¿Reproduce los criterios de S-06? | 0–100 km/h 17,23–17,26 s (S-06: 17,05); arranque en cuesta del 10 % con freno de mano: **0,000 m** de retroceso (S-06: 0,000); sin freno de mano −0,97…−1,18 m (S-06 −0,94…−1,15); calado por volcado en 1.ª–3.ª (0,20–0,24 s); marcha atrás 6,69 km/h a 1000 rpm (publicado 6,7) | ✔ |
| Excepciones | Frenada máxima 0,68–0,70 g (el criterio literal `v²/2μg` pedía 0,9 g: **no se cumple**); el umbral de calado sin ayuda difiere del de S-06; con el motor calado y marcha puesta repta 0,7–1,4 cm/s (dependiente de Hz) | ⚠ documentado; calibración en T2-09 |
| Coste | 15–22 µs por paso (1,5 % del presupuesto) | ✔ |

## Fase 2 — física y simulación (06/12/2026)
**Ejecutó:** Claude, en Node (sin red). Detalle: `S14_DRIVETRAIN_COUPLING.md`, `CALIBRATION_REPORT.md`, `docs/modules/collision.md`, `docs/modules/simulation-host.md`, ADR-0009 a ADR-0011.

| Pregunta | Resultado | Estado |
|---|---|---|
| ¿Se puede retener al coche parado con el motor calado y marcha puesta? | Sí: la transmisión retiene como un trinquete (solo en el sentido en que el motor tendría que girar hacia atrás): **0,000 m en 60 s** a 60 y 120 Hz (antes 0,7–1,4 cm/s dependientes de Hz); cuesta abajo se arrastra el motor (freno motor). Se probó un solver aparte de la restricción ω_motor = 0 y **no aportó nada medible**: se eliminó | ✔ |
| ¿Funciona el ABS? | 0,80–0,83 g desde 50 y 100 km/h sin bloquear (límite analítico 0,814 g; óptimo 0,865 g); sin ABS 0,68–0,69 g; con ABS el coche **mantiene la dirección** (rumbo 0,40 rad frente a −0,03 rad con las delanteras bloqueadas) | ✔ |
| ¿Cumple el 0–100 km/h (±10 %)? | Con piloto de pruebas **15,59 s (+1,9 %)**; con conductor lento 17,26 s (+12,8 %): depende del conductor. Velocidad máxima 164,9 km/h (−2,7 %) | ✔ con matiz |
| ¿Funciona la colisión propia? | Choque frontal sin atravesar el muro hasta 150 km/h (60 Hz), idéntico a 60/120/240 Hz, la energía nunca aumenta (400 casos aleatorios), rejilla = celda única; 12 de 12 mutaciones detectadas. **Cuatro defectos reales hallados y corregidos** (túnel en muros finos, sesgo de guiñada con 6 iteraciones, restitución cancelada, peatón con 16 impulsos) | ✔ |
| ¿Funciona el `SimulationHost`? | Servicio idéntico inline y con worker falso, contrapresión, entrada previa a `ready`, 10 de 10 mutaciones detectadas; **worker real sin probar en navegador** | ✔ en Node |
| ¿Estable 10 min en el circuito con colisiones, ABS, dirección y terreno? | Sin NaN ni valores fuera de rango a 60 y 240 Hz | ✔ |

**Cosas que me equivoqué o cambié durante la fase:** (1) di por «incumplimiento oculto» el 0–100 cuando ya estaba declarado en los datos de referencia; (2) el primer filtro de cara de entrada de la colisión usaba la velocidad y falló tras un rebote; (3) las pruebas del chasis de la primera entrega estaban calibradas sobre el resultado. Cambia también la **calibración del laboratorio**: sin ayuda de arranque el coche cala con 1,5 s de paso por el contacto y no con 2,0 s (S-06: hasta 2,5 s); la prueba «reproduce el intento del usuario» usa ahora 1,5 s.

**Verificación:** 165 pruebas de `sim-core` + 20 de `lab` + 4 de `bench` con sustituto mínimo de vitest; `tsc` estricto de `sim-core`; tipos de `src/lab` y `src/sim-host` con un shim de React (**`LabPage.tsx` no se ha compilado con React real**). **`npm run ci` no se ha ejecutado tras estos cambios.**

## Fase 3 — infraestructura vial y señalización (06/12/2026)
**Ejecutó:** Claude, en Node, **con una red sintética** (no hay datos reales todavía). Detalle: ADR-0012, `docs/modules/road-network.md`, `docs/modules/rule-engine.md`.

| Pregunta | Resultado | Estado |
|---|---|---|
| ¿Grafo sin carriles huérfanos, con el 100 % de señales asignadas y fases sin conflicto? | Pueblo de prueba: 30 carriles, 40 movimientos, 44 conflictos, 16/16 señales asignadas, 0 huérfanos, 0 conflictos de fase. El validador detecta además 13 códigos de error y 3 de aviso inyectados a propósito | ✔ (sintético) |
| ¿Pasa el `RuleEngine` los escenarios STOP / ceda / semáforo / glorieta? | Sí: STOP (sin parar, parada completa, umbral 0,5 m/s), ceda (TTC 2 s y 12 s), semáforo (verde, ámbar, rojo, todo-rojo, parar y arrancar), giro a la izquierda, glorieta (anillo ocupado/vacío, sentido contrario), velocidad con niveles y zona 30, peatón en cebra | ✔ |
| ¿Se ve en el navegador? | `#/lab` modo «Pueblo»: red dibujada, luces con su color, límite, próximo control y faltas. **No lo he podido ver; hace falta que lo pruebes** | ⚠ |
| ¿Hay datos reales de Zaragoza? | **No.** Pipeline S2/S5 sin hacer; planes semafóricos reales sin localizar (G-12) | ✘ |

**Hallazgos:** (1) sin la intención de ruta del otro vehículo, un «recto» contaba como amenaza de un giro: se añadió `intent`; (2) en las T reales de la red la regla de la derecha coincide siempre con la del giro a la izquierda: hubo que aislarla con etiquetas intercambiadas para que una prueba la distinguiera; (3) los pasos de peatones deben comprobarse también contra el carril de aproximación y el de salida; (4) las propiedades de parámetro de TypeScript (`constructor(readonly x)`) no corren con el modo de solo borrado de tipos de Node: se evitan en `src/`.

**Catálogo de señales (web):** verificados R-1, R-2, R-301, R-402 y S-13. **S-30/S-31 ambiguos:** el catálogo anterior los usa para «zona a 30» y la reforma de 2025 (BOE-A-2025-12199) parece reutilizar S-30 para «zona peatonal».

**Verificación:** 235 pruebas de `sim-core` + 27 de `lab` + 4 de `bench`; análisis de mutaciones del módulo vial: **20 de 20 detectadas** tras cerrar cinco huecos de pruebas; `tsc` estricto de `sim-core` y tipos de `src/lab` con un shim de React (**`LabPage.tsx` no compilado con React real**). **`npm run ci` no se ha ejecutado tras estos cambios.**
