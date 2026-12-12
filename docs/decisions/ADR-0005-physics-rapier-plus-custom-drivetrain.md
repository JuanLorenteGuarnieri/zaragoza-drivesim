# ADR-0005: Física del vehículo — dinámica propia; Rapier solo si hace falta para colisiones

**Estado:** **Aceptado el 06/12/2026** (decidido por Claude por delegación del propietario, con los resultados de `#/bench` y del banco de Rapier ejecutados por él) · **Fecha original:** 2026-12-03 · **Decisores:** propietario del proyecto (delegado)
*(Sustituye a la versión inicial "Rapier + transmisión y neumáticos propios".)*

## Contexto
Para practicar un coche manual hacen falta embrague con punto de fricción, calado, caja y arranque en pendiente (S-06, validado en Node y en tu navegador) y, para conducir, un neumático con deslizamiento, transferencia de cargas y límite de adherencia. El controlador de vehículo de Rapier (portado de `btRaycastVehicle`) es un cuerpo rígido con ruedas por raycast que solo admite fuerza motriz, freno, dirección y dos multiplicadores de fricción por rueda: **no tiene curva de neumático ni deslizamiento combinado, y su rueda no tiene giro propio** (🟢 guía oficial). Jolt expone vehículos con motor y transmisión en sus bindings JS (🟢 cabecera) pero no se ha probado. Detalle y cifras: `docs/research/S05_PHYSICS_EVALUATION.md`.

## Decisión
1. **Dinámica del vehículo propia, en doble precisión y sin WASM** (`src/sim-core/vehicle/chassis.ts`): chasis plano con 4 neumáticos, transferencia de cargas, Ackermann y rueda con integración implícita, acoplada después al tren motriz de S-06 (spike S-14).
2. **Colisiones y consultas de escena propias en la v1** (polígonos de edificios, bordillos, círculos de peatones, rejilla espacial) sobre el marco local.
3. **Rapier queda como opción (B) solo para colisiones/consultas**, no para la dinámica, y únicamente si la colisión propia resulta insuficiente o hace falta geometría 3D.

## Opciones consideradas
| Opción | Evaluación |
|---|---|
| A. Rapier, controlador de raycast tal cual | No modela neumático ni deslizamiento; descartada para el objetivo educativo. |
| B. Rapier (cuerpo + colisión) con neumáticos propios | Viable y estable (5,3 µs/paso). Medido: precisión de 32 bits mala a baja velocidad (+2,5 % a 500 m, +17 % a 2 km, congelado a 20 km a 0,1 m/s) y respuesta en curva que depende del paso (8 % entre 60 y 240 Hz). Queda como **opción para colisiones**. |
| **C. Todo propio (f64) + colisión propia** | **Elegida y ejecutada:** estable a 60–240 Hz, determinista, 3,5–22 µs/paso (con tren motriz acoplado, S-14), testable en Node. Coste: construir la colisión y el contacto con terreno. |
| D. Jolt (`WheeledVehicleController`) | Motor/transmisión nativos, pero embrague viscoso, WASM y madurez sin comprobar. |

## Compromisos
Más código propio (colisión, terreno, contacto) y la responsabilidad de validarlo; sin suspensión ni cabeceo/balanceo en la v1. A cambio: control total del neumático, determinismo, pruebas sin navegador y ninguna dependencia nativa.

## Consecuencias
Fácil: repeticiones deterministas, evaluador probado en CI, depuración. Difícil: **acoplar tren motriz y ruedas** (sistema rígido) y el contacto con terreno inclinado. Cambia: Rapier deja de ser un requisito obligatorio de la arquitectura.

## Qué me habría hecho cambiar de opinión (y qué ocurrió)
Que el banco de Rapier mostrase coste **y** precisión excelentes y la colisión propia se complicase. **Coste:** excelente (5,3 µs). **Precisión: no** (+17 % a 2 km a 0,1 m/s). Y la colisión propia aún no se ha construido (riesgo asumido). No se cumplió la condición ⇒ no cambia la decisión. **Se reabrirá si** el prototipo de colisión propia (T2-07) resulta inviable o aparece geometría 3D compleja (puentes, rampas) en la zona piloto.

## Evidencia
- **S-06:** el tren motriz propio es estable y reproduce calado, contacto y arranque en pendiente; ajustado con tus datos (`SPIKE_RESULTS.md`).
- **S-05 (Node):** el chasis propio subvira con la velocidad, frena lo que da su par (0,27 / 0,45 / 0,62 g con pedal 0,3 / 0,5 / 0,7), bloquea delante a fondo (0,68 g) y da el mismo resultado a 60/120/240 Hz. **Corregido el 06/12:** la primera entrega daba 0,38 / 0,58 / 0,72 g por un defecto del freno (`S05_PHYSICS_EVALUATION.md` §4.6).
- **S-05 (tu banco de Rapier, 06/12):** estable y rápido; con la adherencia del banco no satura (1,33–1,45 g) y la guiñada en curva varía 8 % entre 60 y 240 Hz (0,902 / 0,948 / 0,973 × la cinemática; el modelo propio, 0,477 idéntico a 5 cifras). Errores de precisión de 32 bits confirmados (§4.4). Fallo de mi banco (windup del PID) corregido y señalado.
- **S-05 (`#/bench`, 06/12):** latencia añadida por el worker p99 ≤ 11 ms hasta 200 agentes y 16,5 ms con 1 000; el paso de simulación cuesta 15–104 µs (ADR-0004, nota).
- **S-14 (Node):** el acoplamiento motor–embrague–caja–ruedas es estable y reproduce los criterios de S-06 (0–100 km/h 17,2–17,3 s frente a 17,05 s; cuesta con freno de mano 0,000 m de retroceso); 96 pruebas, 12 de 14 mutaciones detectadas (`S14_DRIVETRAIN_COUPLING.md`). Excepciones: frenada máxima 0,68–0,70 g, umbral de calado sin ayuda, reptado con motor calado en marcha.

## Acciones
[x] Prototipo del tren motriz · [x] Prototipo del chasis propio · [x] Estudio de precisión y banco de latencia · [x] `#/bench` en tu navegador · [x] Banco de Rapier · [x] Spike S-14 (acoplamiento) · [x] Aprobación (06/12/2026) · [x] Colisión propia (T2-07, ADR-0010) · [x] Enganche estático para ruedas retenidas por la transmisión (06/12/2026) · [x] ABS y calibración de la frenada (T2-09, `CALIBRATION_REPORT.md`) · [x] `CoupledVehicle` integrado en el laboratorio · [x] `SimulationHost` (ADR-0011) · [ ] Calibrar el umbral de calado sin ayuda con tus datos · [ ] Integrar el modelo con geometría real de Zaragoza (Fase 1).
