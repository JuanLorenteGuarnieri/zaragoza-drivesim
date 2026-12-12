# S-05 · Evaluación de la física del vehículo (Rapier · modelo propio · Jolt)

**Fecha:** 05/12/2026 (primera entrega) · 06/12/2026 (resultados del propietario, decisión y correcciones) · **Estado:** **concluido — se aprueba la opción C (dinámica propia, ADR-0005 Aceptado).** Quedan abiertos dos puntos de medición menores (§4.5), ninguno afecta a la decisión.

## 1. Criterios de aceptación (ROADMAP)
Sin divergencia a 60/120/240 Hz · error de precisión aceptable a ±2 km · latencia de worker ≤ 1 fotograma adicional. Se añaden dos que surgieron al investigar: coste por paso y capacidad de modelar el neumático.

## 2. Qué se ha hecho
| Trabajo | Dónde | Ejecutado |
|---|---|---|
| Lectura de la API real de Rapier (guía y referencia oficiales) | — | ✔ (documental) |
| Comprobación de que JoltPhysics.js expone vehículos | cabecera `JoltJS.h` | ✔ (documental) |
| **Modelo propio** de chasis plano con 4 neumáticos (f64) | `src/sim-core/vehicle/chassis.ts` + 21 pruebas | ✔ en Node |
| Estudio de precisión float32 a distintas distancias | `scripts/s05/float32-study.mjs` | ✔ en Node |
| Latencia de mensajes a un worker (Node `worker_threads`) | `scripts/s05/worker-latency.mjs` | ✔ en Node (indicativa) |
| Banco de Rapier | `scripts/s05/rapier-harness.mjs` | ✔ **ejecutado por el propietario (Node, 06/12)** — §4.4 |
| Banco de latencia en navegador | `#/bench` (`src/bench/`) | ✔ **ejecutado por el propietario (Chromium 150 en Electron/VS Code, 06/12)** — §4.5 |
| Acoplamiento tren motriz–ruedas (S-14) | `src/sim-core/vehicle/coupled.ts` + 26 pruebas | ✔ en Node — [`S14_DRIVETRAIN_COUPLING.md`](S14_DRIVETRAIN_COUPLING.md) |

## 3. Evidencia documental
**Rapier (🟢 guía y referencia oficiales):** el controlador es un único cuerpo rígido (el chasis) cuyas ruedas son rayos con una suspensión de muelle; se ejecuta con `updateVehicle(dt)` antes de `world.step()` y **conviene un paso fijo**. Cada rueda recibe **fuerza motriz, freno y ángulo de dirección**; el ajuste es la suspensión (rigidez, compresión, relajación) y la adherencia mediante dos multiplicadores (`frictionSlip`, `sideFrictionStiffness`). Es el controlador portado de `btRaycastVehicle`. **No hay curva de deslizamiento, ni combinación longitudinal/lateral por rueda, ni velocidad angular de rueda acoplada a un motor.**
**Jolt (🟢 cabecera de los bindings):** `JoltJS.h` incluye `VehicleConstraint`, `VehicleConstraintStepListener` y el control de vehículo con ruedas, y la documentación de C++ muestra motor, transmisión y diferenciales. Madurez, peso del WASM y rendimiento en navegador: **no comprobados** 🔴.

## 4. Resultados ejecutados
### 4.1 Modelo propio (Node, 4 subpasos internos, 120 Hz salvo indicación)
| Maniobra | Resultado | Lectura |
|---|---|---|
| Giro estacionario a 5 m/s (δ = 0,10 rad) | guiñada = 1,000 × la cinemática de Ackermann | exacto a baja velocidad |
| Giro a 10 / 20 / 25 m/s | 0,983 / 0,854 / 0,764 × cinemática (0,20 / 0,54 / 0,57 g) | **subvira y más cuanto más rápido**, como un coche de tracción delantera |
| Límite lateral a 15 m/s | 0,79 g (μ nominal 0,9) | plausible para un 185/65 R15 (🔴 sin dato de referencia) |
| Frenada recta desde 50 km/h, pedal 0,3 / 0,5 / 0,7 | **0,27 / 0,45 / 0,62 g** (par nominal 0,27 / 0,44 / 0,62 g), sin bloqueo (deslizamiento máx. 0,02 / 0,04 / 0,07) | **corregido el 06/12** (la primera entrega decía 0,38 / 0,58 / 0,72 g: era un artefacto, ver §4.6) |
| Frenada a fondo (sin ABS) | las delanteras bloquean (deslizamiento 1,0), **0,68 g**, sigue recto | bloqueo realista; sin ABS |
| Escalón de volante a 20 m/s a 60 / 120 / 240 Hz | guiñada **idéntica a 5 cifras** (0,31023); trayectorias que difieren ≤ 0,2 m en ~106 m (0,2 %) | sin divergencia |
| 10 min de entradas aleatorias a 60 / 120 / 240 Hz | sin NaN; velocidades acotadas | estable |
| Energía en rodadura libre | nunca aumenta | sin energía espuria |
| **Coste** | **3,5 µs (frenando) a 14,5 µs (crucero con volante) por paso**; antes 2,8–5 µs (Node 22, V8; presupuesto 1500 µs) | despreciable; sube por la rueda implícita no lineal (§4.6) |

**Cómo se verificó:** 21 pruebas del chasis con un sustituto mínimo de vitest, `tsc` estricto, y análisis de mutaciones (ver §4.6 y `S14_DRIVETRAIN_COUPLING.md` §5: 14 mutaciones en total, 12 detectadas, 1 equivalente y 1 casi equivalente). Las filas de **giro, límite lateral y escalón de volante se comprobaron idénticas antes y después de las correcciones del 06/12** (p. ej. δ = 0,10: 0,995 / 0,975 / 0,487 / 0,313 × la cinemática a 5 / 10 / 20 / 25 m/s en ambas versiones). Solo cambiaron las frenadas.

**Hallazgo técnico clave:** el deslizamiento longitudinal es un sistema **rígido** a baja velocidad (la derivada de la fuerza respecto a la velocidad de rueda es enorme). Con integración explícita fallan tres pruebas. La primera entrega lo resolvía con **un** paso de Newton con la derivada inicial; el 06/12 se vio que **eso no basta** (ciclo límite de periodo 2 cuando la rueda saturada entra en la zona lineal, §4.6) y la rueda se resuelve ahora con **Newton acotado sobre la ecuación implícita no lineal**. Rapier evita esa rigidez porque su rueda no tiene grados de libertad de giro, y es exactamente la razón por la que no puede acoplarse a un motor (S-14).

### 4.2 Precisión float32 (aproximación de un motor WASM de 32 bits)
| Distancia al origen | ulp (mm) | Velocidad mínima que mueve la posición a 120 Hz |
|---|---|---|
| 100 m | 0,008 | 0,46 mm/s |
| 500 m | 0,031 | 1,8 mm/s |
| 2 000 m | 0,122 | 7,3 mm/s |
| 20 000 m | 1,95 | **117 mm/s** |

Recorrido en 60 s a 120 Hz frente al valor exacto: a ≥ 1 m/s y 2 km el error es ≤ 0,4 % (a 20 km, hasta 6 %); a 0,1 m/s es del 2,5 % a 2 km y **el coche se congela** a 20 km; a 0,01 m/s hay errores de 10 % a 100 % ya a 500–2 000 m. **Conclusión:** conducir a velocidad normal tolera ±2 km, pero **aparcar, el retroceso en cuesta y el arrastre a baja velocidad no**, y Zaragoza mide ~20 km. Hace falta **origen flotante con re-basado a ≤ 500 m** en cualquier motor de 32 bits (y, de todos modos, para el render en GPU).
*Limitación de esta emulación:* simula la suma en float32, no mide Rapier. **La medida real está en §4.4 y es peor que la emulación** (17 % de error a 2 km con 0,1 m/s, frente al 2,5 % emulado): el ruido de redondeo se amplifica en el solver de contactos.

### 4.3 Latencia de mensajes a un worker (Node `worker_threads`; indicativa)
Ida y vuelta a 120 mensajes/s: **p50 ≈ 0,03 ms, p95 ≈ 0,07–0,10 ms, p99 ≈ 0,12–0,15 ms** con el estado del coche (64 valores), con 200 agentes (1 464) y con 1 000 agentes (7 064), con buffers transferibles o copiados (sin diferencia apreciable a estos tamaños). Hubo picos aislados de 3–26 ms (arranque/GC). **La mensajería no es el cuello de botella;** lo que añade latencia es esperar al siguiente paso del worker. **No equivale a un Web Worker de navegador:** la cifra que decide es la de `#/bench`.

### 4.4 Banco de Rapier (ejecutado por el propietario en Node, 06/12/2026; `@dimforge/rapier3d-compat`)
| Prueba | 60 Hz | 120 Hz | 240 Hz | Lectura |
|---|---|---|---|---|
| Reposo: altura final del chasis (m) | 0,4643 | 0,4606 | 0,4588 | estable (deriva 0, rango Y 0) pero la altura de equilibrio **depende del paso** (4,5 mm) |
| Curva (δ = 0,04 rad): guiñada medida (rad/s) | 0,4287 | 0,4517 | 0,4638 | **no converge con el paso** |
| … en × la cinemática, **recalculado con la velocidad real** (30,5 m/s) | **0,902** | **0,948** | **0,973** | dispersión del 8 % entre 60 y 240 Hz |
| … aceleración lateral | 1,33 g | 1,41 g | 1,45 g | **imposible** para un 185/65 R15: no hay límite de adherencia con `frictionSlip` = 10 |
| 60 s de entradas aleatorias: velocidad máxima (m/s) | 4,0 | 2,7 | 2,2 | finito, pero misma secuencia de entradas ⇒ resultados distintos (evidencia débil: la entrada es caótica) |

**Mismo escenario con el modelo propio** (30,5 m/s, δ = 0,04): **0,477 × la cinemática y 0,71 g a 60, 120 y 240 Hz, idéntico a 5 cifras** (el límite de adherencia sí aparece y hay subviraje fuerte).

> ⚠ **Fallo de mi banco, que invalida las columnas `kinematic` y `ratio` del JSON:** el controlador de velocidad de la prueba de curva tenía *windup* del integrador y el coche acabó a 30,5 m/s en lugar de los 20 m/s previstos; el JSON compara contra la cinemática a 20 m/s (0,312) y por eso da razones de 1,37–1,49. Las cifras de la tabla usan la velocidad real. `scripts/s05/rapier-harness.mjs` queda corregido (anti-windup y referencia con la velocidad real) pero **no se ha reejecutado**.
>
> **Alcance de la conclusión:** `frictionSlip` = 10 es el valor que puse en el banco, no una limitación de Rapier. Es posible que bajarlo (≈ μ) produzca un límite de adherencia; **no se probó**. Lo que sí es robusto: la respuesta depende del paso, y el parámetro de adherencia es un multiplicador abstracto sin curva de deslizamiento ni combinación longitudinal/lateral.

| Precisión lejos del origen | desplazamiento medido en 60 s a 0,1 m/s (esperado 6,000 m) | a 14 m/s en 10 s (esperado 140 m) |
|---|---|---|
| 0 m | 6,001 | 139,999 |
| 500 m | 6,152 (**+2,5 %**) | 140,039 |
| 2 000 m | 7,031 (**+17 %**) | 139,654 (−0,25 %) |
| 20 000 m | **0 (el coche se congela)** | 140,625 (+0,45 %) |

Confirma el modo de fallo de §4.2 (a 20 km no se mueve a 0,1 m/s) y lo **agrava a 2 km**. Con motor de 32 bits hace falta origen flotante con re-basado a ≤ 500 m (ADR-0009, actualizado); el modelo propio en f64 no tiene este problema.

| Coste por paso (Node del propietario) | Rapier |
|---|---|
| solo el coche | 5,3 µs |
| + 200 cuerpos dinámicos | 38,8 µs |
| + 1 000 cuerpos dinámicos | 217,2 µs |
| inicialización | 36 ms |

Todo lejos del presupuesto de 1 500 µs. **No es comparable directamente con mis 3,5–22 µs**: máquinas y runtimes distintos (los cuerpos extra son cajas en reposo, probablemente dormidas, y los agentes de tráfico no necesitarían cuerpo rígido). **El coste no decide nada: ambos son despreciables.**

### 4.5 `#/bench` (ejecutado por el propietario, 06/12/2026)
**Entorno:** Chromium 150 dentro de **Electron 43 (VS Code)**, 16 hilos, `crossOriginIsolated = false`. No es un navegador independiente: Firefox y Safari **sin probar**. Una sola ejecución por configuración (sin varianza). Los máximos de coste del paso (500 / 700 / 600 / 1000 µs) son múltiplos de 100 µs porque sin aislamiento cross-origin `performance.now()` se redondea a 100 µs: **se ignoran los máximos; las medias son válidas**.

| Configuración | fotograma p50/p95/p99 (ms) | latencia entrada→estado p50/p95/p99 (ms) | antigüedad del estado p50/p95 (ms) | instantáneas/s | paso de simulación (µs, media) | fotogramas largos |
|---|---|---|---|---|---|---|
| Hilo principal (sin worker) | 16,7 / 17,1 / 17,4 | 0 / 0 / 0 | 0 / 0 | — | 14,6 | 0 |
| Worker · solo el coche | 16,7 / 17,1 / 17,3 | 4,3 / 10 / 11 | 6,7 / 9,7 | 119,6 | 18,1 | 0 |
| Worker · coche + 200 agentes | 16,7 / 17,1 / 17,4 | 4,0 / 7,6 / 10 | 4,5 / 7,4 | 119,7 | 32,6 | 0 |
| Worker · coche + 1 000 agentes | 16,7 / 17,1 / 17,3 | 4,6 / 16 / 16,5 | 9,7 / 17 | **86,2** | 103,7 | 0 |

**Lectura:**
- **Criterio «latencia de worker ≤ 1 fotograma adicional» (16,7 ms): se cumple** con el coche solo y con 200 agentes (p99 ≤ 11 ms) y queda **justo en el límite con 1 000 agentes** (p99 16,5 ms).
- **El paso de simulación cuesta 15–104 µs: el worker no se justifica por rendimiento a estas cargas.** El hilo principal también va a 60 fps sin un solo fotograma largo y con latencia cero. El worker se justificará cuando el coste del mundo (tráfico, peatones, evaluador, colisiones) se acerque al presupuesto de fotograma, o para aislar la carga de sectores (S-03/S-04). Ver nota en ADR-0004.
- **Anomalía sin explicar:** con 1 000 agentes solo llegan 86 instantáneas/s (hay 120 pasos/s). El reloj de paso fijo no descarta pasos, así que el worker está procesando varios pasos por iteración (el temporizador tarda más de 8,3 ms en volver). Hipótesis (no verificada): `setTimeout(…, 2)` queda limitado a ≥ 4 ms al encadenarse y se retrasa con la carga/GC; no es un problema del modelo. **Corrección propuesta para el diseño real:** publicar una instantánea por fotograma de pantalla (2 pasos por instantánea a 120 Hz) en vez de una por paso, y despertar al worker por mensaje en lugar de por temporizador.
- **Pendiente:** repetir en Chrome/Firefox independientes con 3–5 ejecuciones y ventana en primer plano.

### 4.6 Correcciones a mi primera entrega (descubiertas el 06/12 al prototipar S-14)
Al acoplar el tren motriz a las ruedas aparecieron **tres defectos míos en `chassis.ts`**, que las pruebas de la primera entrega no detectaban:

| # | Defecto | Efecto | Cómo se detectó | Corrección |
|---|---|---|---|---|
| 1 | El freno se aplicaba **después** del paso implícito de la rueda (decremento de velocidad) | el par de neumático en equilibrio salía inflado en `1 + R·k·h/I`: **frenaba un 30–100 % más que su par** (pedal 0,3 → 0,36 g medidos frente a 0,27 g nominales) | comparando la frenada medida con el par nominal | el freno de Coulomb va **dentro** de la ecuación implícita, con rozamiento estático exacto |
| 2 | Un solo paso de Newton con la derivada **al inicio** (y un coeficiente `R²·dfdw` en lugar de `R·dfdw`) | con la rueda saturada la derivada es ≈ 0 y el paso se pasa de largo la zona lineal (±0,1 m/s): **ciclo límite de periodo 2** en arranques con patinaje y bloqueos | aislando la rueda con el cuerpo parado | Newton acotado sobre la ecuación implícita **no lineal** (raíz única) |
| 3 | La rueda se integraba con la fuerza en ω nueva pero el cuerpo recibía la fuerza en ω vieja | **resistencia espuria ∝ h**: −8 % de aceleración en cuesta a 120 Hz (el doble a 60 Hz) | comparando la aceleración en cuesta con la analítica | el cuerpo recibe la misma fuerza que la rueda (momento conservado) |

Por qué no se vio antes: las pruebas tenían umbrales **calibrados sobre el resultado** (p. ej. «0,5–0,65 g» a pedal medio) en lugar de sobre el valor analítico (0,44 g nominales). Ahora las pruebas de frenada, pendiente y reparto de cargas comparan con la expresión analítica, e incluyen regresiones para los tres defectos (cada uno reintroducido a propósito y detectado).

## 5. Comparación y decisión
| Criterio | A · Rapier raycast tal cual | B · Rapier (cuerpo y colisión) + neumáticos propios | **C · Todo propio (f64) + colisión propia** | D · Jolt |
|---|---|---|---|---|
| Neumático con deslizamiento, combinado y carga | ✘ 🟢 | ✔ propio | ✔ propio (ejecutado) | parcial 🟡 |
| Rueda acoplada al tren motriz | ✘ 🟢 | ✔ si se calcula fuera | ✔ (a integrar, S-14) | ✔ nativo 🟢, con embrague viscoso |
| Determinismo | f32/WASM 🟡 | f32/WASM 🟡 | **f64, misma salida con mismas entradas** ✔ | 🟡 |
| Precisión lejos del origen | rebase ≤ 500 m | rebase ≤ 500 m | no aplica a la física | rebase ≤ 500 m |
| Colisiones y consultas de escena | ✔ | ✔ | **a construir** 🔴 | ✔ |
| Peso y dependencias | WASM | WASM | **ninguna** | WASM |
| Prueba headless en Node | posible | posible | **trivial (hecho)** | 🔴 |
| Evidencia | docs 🟢 · banco pendiente | sin datos | **ejecutada** | docs 🟢 |

**Decisión (06/12/2026): se aprueba la opción C — dinámica del vehículo propia en f64 (ADR-0005 → Aceptado).** Razones, ahora con evidencia ejecutada:

1. **Rapier es viable, no es descartable por fallo:** estable (sin NaN ni deriva) y rápido (5,3 µs/paso). Se decide por lo que **no** da y por lo que cuesta integrarlo.
2. **Neumático:** Rapier no tiene curva de deslizamiento ni combinación longitudinal/lateral; con el valor de adherencia del banco no llega a saturar (1,4 g) y su respuesta en curva **depende del paso** (8 % entre 60 y 240 Hz). El modelo propio da el mismo resultado a 5 cifras a 60/120/240 Hz y muestra límite de adherencia y subviraje.
3. **Tren motriz:** la rueda de Rapier no tiene grado de giro acoplable a un motor. Con rueda propia, S-14 demuestra el acoplamiento motor–embrague–caja–ruedas, **reproduce los criterios de S-06 (0–100 km/h en 17,2–17,3 s frente a 17,05 s; arranque en cuesta con retroceso 0,000 m; 1.ª y calado)** y es estable a 60/120/240 Hz. Con Rapier habría que calcular fuera todo menos el chasis.
4. **Precisión:** Rapier con 32 bits sufre errores del 2,5 % a 500 m y del 17 % a 2 km a 0,1 m/s y se congela a 20 km. El modelo propio no los tiene en la física (f64); solo el render necesita origen flotante (ADR-0009).
5. **Determinismo y pruebas sin navegador:** f64, misma salida con mismas entradas; el evaluador DGT se prueba en Node.

**Lo que se asume con esta decisión (riesgo 🔴):** hay que **construir la colisión propia** (polígonos de edificios, bordillos, círculos de peatones y rejilla espacial) y todos los parámetros de neumático y masas son estimaciones sin validar. Rapier queda como **opción B solo para colisiones y consultas** si la colisión propia resulta insuficiente o hace falta geometría 3D (rampas, puentes); no se incluye en el bundle.

**Los criterios que habrían cambiado la decisión no se dieron:** el banco de Rapier **no** muestra una precisión excelente (+17 % a 2 km), y `#/bench` **no** muestra latencia > 1 fotograma salvo en el límite con 1 000 agentes (e, incluso entonces, no afectaría a la elección de motor).

## 6. Estado de las ejecuciones
1. `#/bench`: ✔ ejecutado (§4.5). Pendiente solo repetir en navegadores independientes (3–5 ejecuciones).
2. Banco de Rapier: ✔ ejecutado (§4.4). El banco está corregido (anti-windup) pero no se ha reejecutado: no hace falta para la decisión.
3. Reproducir mis cifras: `npm run s05:float32` y `npm run s05:latency`.

## 7. Lo que NO prueba este spike (y riesgos)
- El modelo propio es **plano**: sin suspensión vertical, cabeceo ni balanceo como grados de libertad, sin terreno 3D (solo pendiente constante) ni colisiones, sin ABS. Los parámetros de neumático y masas son **estimaciones** (`vehicle-reference-data.md`).
- Los resultados demuestran estabilidad numérica y comportamiento cualitativo; **no** validan el realismo cuantitativo ante un coche real. Ejemplo: la frenada máxima sin ABS sale a 0,68 g (14,5 m desde 50 km/h), por debajo de lo que daría un coche real bien frenado; es consecuencia de parámetros estimados (μ, sensibilidad a la carga, forma de la curva), no un resultado validado.
- **S-14 (acoplamiento tren motriz–ruedas): prototipado y ejecutado** — ver [`S14_DRIVETRAIN_COUPLING.md`](S14_DRIVETRAIN_COUPLING.md), con sus límites (no repta con freno, sí repta en marcha puesta con el motor calado, tracción delantera únicamente, umbral de calado sin ayuda distinto del de S-06).
