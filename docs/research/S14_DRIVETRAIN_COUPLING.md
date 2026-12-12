# S-14 · Acoplamiento del tren motriz con las ruedas del chasis propio

**Fecha:** 06/12/2026 (actualizado el mismo día con la Fase 2) · **Estado:** **prototipo ejecutado en Node; criterios cumplidos. De las tres excepciones iniciales (§4), la 1 y la 3 quedaron resueltas con ABS y con la retención por transmisión; la 2 se mantiene.** No validado en navegador ni contra un coche real.

## 1. Pregunta y criterios (ROADMAP)
¿Se puede acoplar el tren motriz (S-06) con las ruedas del chasis propio (S-05) sin inestabilidad? Prototipo en Node con motor + embrague + caja + eje delantero con ruedas de giro propio y neumático; salida suave, calado, arranque en pendiente, frenada. **Criterio:** los mismos de `vehicle-physics.md` §4 que S-06, sin divergencia a 60/120/240 Hz.

## 2. Qué se construyó
| Pieza | Dónde |
|---|---|
| `CoupledVehicle`: motor, embrague, caja y **diferencial abierto** en el eje delantero (tracción delantera) sobre las 4 ruedas del chasis | `src/sim-core/vehicle/coupled.ts` |
| Chasis refactorizado en fases (`evaluate` → `integrateWheel` ×4 → `integrateBody`), con pendiente, freno de mano y rozamiento estático | `src/sim-core/vehicle/chassis.ts` |
| Tres métodos del tren motriz hechos públicos (`engineTorque`, `clutchCapacity`, `emit`), **sin cambiar su comportamiento** (las 35 pruebas de S-06 siguen en verde) | `powertrain.ts` |
| 26 pruebas del acoplamiento (+ 6 nuevas del chasis) | `coupled.test.ts`, `chassis.test.ts` |

**Formulación.** El sistema motor–embrague–ruedas es **rígido** (la inercia del motor reflejada a las ruedas, `η·Je·i²/R²`, vale ~540 kg en 1.ª, el 48 % de la masa del coche). Se resuelve por estados, como en S-06:
- **Abierto / punto muerto:** motor y ruedas independientes.
- **Deslizando:** el embrague ejerce ±Tcap sobre el motor y `Tcap·i·η` sobre las ruedas (a partes iguales); la rueda se integra de forma implícita no lineal.
- **Bloqueado:** `ω_motor = i·(ωL+ωR)/2` y las **tres inercias se resuelven juntas** con un Newton 2×2 con búsqueda en línea sobre las ecuaciones implícitas de ambas ruedas (neumático no lineal, freno regularizado). Si `|Tc| > Tcap` o el motor tendría que girar hacia atrás, pasa a deslizar; si el deslizamiento se anula, acopla de forma inelástica **conservando el momento angular** (inercia de las dos ruedas vista desde el motor: `2·I/i²`).

## 3. Resultados ejecutados (Node 22, 60/120/240 Hz)
| Escenario | Acoplado (S-14) | Referencia S-06 (1-D) / publicado | Estado |
|---|---|---|---|
| Salida en 1.ª sin acelerar (contacto 1,5 / 2,5 / 4 s) | no cala; acaba a 5,9 km/h y ~960 rpm; trazas a 60/120/240 Hz casi idénticas (704 / 700 / 700 rpm a los 2 s) | ~6,1 km/h a 1000 rpm | ✔ |
| Soltar de golpe en 1.ª / 2.ª / 3.ª, con y sin ayuda | cala en las 18 combinaciones (0,23–0,24 s en 1.ª; 0,20 s en 2.ª y 3.ª) | S-06: cala a 0,20 s | ✔ |
| 0–100 km/h (conductor simulado) | **17,23 / 17,26 / 17,26 s** | S-06: 17,05 s (+1,1…1,2 %); publicado 15,3 s | ✔ (±3 % de S-06) |
| Marcha atrás | −6,28 km/h a 938 rpm = **−6,69 km/h a 1000 rpm** | publicado 6,7 | ✔ |
| Arranque en cuesta del 10 % **con freno de mano** | **retroceso 0,000 m**, sin calado, 39 km/h al final | S-06: 0,000 m; criterio < 0,1 m | ✔ |
| El mismo **sin freno de mano** | −0,97 / −1,18 / −1,16 m | S-06: −0,94 / −1,15 / −1,13 m (≤ 3 %) | ✔ |
| Aparcado en cuesta del 10 % con solo el freno de mano | **0,000 m en 60 s** (sin rozamiento estático: −0,28 m cada 10 s, 2,8 cm/s) | debe quedarse quieto | ✔ (tras el enganche estático) |
| Aceleración con el embrague bloqueado en 2.ª y 3.ª | 1,94 y 1,19 m/s² | analítica `(η·i·Te/R − F)/(m + 4I/R² + η·Je·i²/R²)`: 1,949 y 1,187 | ✔ (±4 %) |
| Arranque agresivo (5000 rpm, embrague de golpe) | patina (deslizamiento máx. 4,3), se recupera, **39,6 km/h a los 6 s en los tres Hz** | — | ✔ estable |
| 10 min de entradas aleatorias × 3 frecuencias | sin NaN; régimen en [0, 800] rad/s; `|Tc| ≤ capacidad` | — | ✔ |
| Determinismo (hash de la traza) | idéntico | — | ✔ |
| **Coste** | **15–22 µs por paso** (4 en ralentí), 1,5 % del presupuesto de 1500 µs | — | ✔ |

## 4. Excepciones y límites (lo que NO se cumple o no se modela)
> **Actualización de la Fase 2 (06/12/2026):** el límite 1 se reformuló y se cumple con ABS (0,80–0,83 g frente a 0,814 g analíticos); el límite 3 (reptado con el motor calado) **está resuelto** (0,000 m en 60 s); el límite 2 (umbral de calado sin ayuda) sigue abierto. Ver `CALIBRATION_REPORT.md`. El texto de abajo conserva el estado de la primera entrega de S-14.
1. **Frenada seca: el criterio literal no se cumple.** `vehicle-physics.md` §4 pedía `d ≈ v²/(2·μ·g)` ±10 % (10,9 m desde 50 km/h). El modelo frena a **0,70 g como máximo sin bloquear (14,0 m, pedal 0,8) y 0,68 g a fondo con las delanteras bloqueadas (14,5 m)**, un 28–33 % más de distancia. Causas: transferencia de carga, sensibilidad a la carga del neumático y bloqueo delantero sin ABS (el criterio se escribió para el neumático plano de S-06). Es un resultado del modelo con **parámetros estimados**, no validado; un coche real bien frenado queda por encima. **Pendiente de calibración (T2-09)**; reformular el criterio contra el pico del propio neumático.
2. **Umbral de calado sin ayuda de arranque distinto del de S-06.** Con el contacto de 2,5 s S-06 cala y el acoplado no (cala con 1,5 s; no con 4 s). Es compliancia del neumático, no inestabilidad. Hay que **recalibrar la ayuda de arranque** (T2-09).
3. **Reptado con el motor calado y marcha puesta, cara a la cuesta del 10 %:** retrocede 0,7–1,4 cm/s (0,2–0,6 m en 45 s) y **depende de la frecuencia**. El enganche estático solo cubre ruedas retenidas por freno, no por la transmisión: la restricción `ω_motor ≥ 0` se resuelve alternando bloqueado/deslizando. Fijado en una prueba de caracterización (< 2 cm/s). **Remedio previsto:** extender el enganche a las ruedas retenidas por la transmisión (capacidad `η·i·Tcap`).
4. **No se modela:** tracción trasera/total y autoblocante, sincronizadores (`GEAR_GRIND`), ABS, suspensión vertical, terreno 3D (solo pendiente constante), rozamiento estático lateral (el enganche es longitudinal). El freno de Coulomb del eje delantero con la marcha puesta y el embrague bloqueado está **regularizado** (±0,3 rad/s) en lugar de exacto.
5. Neumático, masas y curvas de motor son **estimaciones** (`vehicle-reference-data.md`): el comportamiento cuantitativo (p. ej. 2,75 s de patinaje en el arranque agresivo) no está validado.

## 5. Cómo se verificó
- **96 pruebas** en `sim-core` (chasis 21, acoplado 26, S-06 35, resto 14), `tsc` estricto sobre `tsconfig.sim-core.json` sin errores. Las pruebas se ejecutaron con un **sustituto mínimo de vitest** en Node 22 (`--experimental-strip-types`) porque el entorno no tenía red: **`npm test` y `npm run build` no se han ejecutado**; hazlo en tu máquina.
- **Referencia cruzada con S-06:** los escenarios de arranque, calado, 0–100 y cuesta se ejecutan con el modelo 1-D y con el acoplado y se comparan (±3 %, ±10 % en el retroceso sin freno).
- **Análisis de mutaciones** (14 mutaciones): **12 detectadas**, 1 equivalente y 1 casi equivalente. Detectadas: inercia reflejada al revés (el fallo real de esta sesión), sin rozamiento estático, freno aplicado tras el paso implícito, un solo paso de Newton, cuerpo con la ω anterior, residuo sin inercia del motor (×2), rendimiento mal aplicado, sentido del deslizamiento invertido, capacidad del embrague duplicada, pendiente con signo invertido, freno de mano inactivo. **Equivalente:** quitar el término cruzado `c` del jacobiano (solo cambia la velocidad de convergencia, no el resultado). **Casi equivalente:** no conservar el momento al acoplar (las ruedas vistas desde el eje del motor pesan 0,0043 kg·m² frente a 0,14 del motor: 3 %).
- **Errores míos hallados y corregidos durante el spike** (el de la inercia reflejada, y los tres del chasis de §4.6 de `S05_PHYSICS_EVALUATION.md`).

## 6. Conclusión y qué sigue
**Sí se puede.** El acoplamiento es estable, determinista y barato, y reproduce los criterios de S-06 salvo las tres excepciones de §4. Se confirma la decisión de ADR-0005 (dinámica propia).

Siguiente trabajo (no hecho):
1. Enganche estático para ruedas retenidas por la transmisión (límite 3).
2. Calibrar frenada, ayuda de arranque y neumático (límites 1 y 2; T2-09) y reformular el criterio de frenada.
3. Integrar `CoupledVehicle` en `driving-lab` y en el `SimulationHost` (T2-04); hoy el laboratorio sigue usando el tren motriz 1-D.
4. Colisión propia (T2-07) y terreno/pendiente variable (T2-08).
5. ABS opcional y tracción a las cuatro ruedas solo si algún escenario lo exige.
