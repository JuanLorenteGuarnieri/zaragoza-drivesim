# Roadmap

**Principio:** primero una versión **conducible** en un área pequeña y real; después, capas. Las fases 0–2 están desglosadas en tareas; las 3–7 se desglosan al entrar en ellas (con criterios de aceptación ya fijados). Las estimaciones de esfuerzo se omiten a propósito: dependen de los resultados de los spikes.

## Hitos
| Hito | Se alcanza al terminar | Qué demuestra |
|---|---|---|
| **M0** | Fase 0 | Despliegue vacío funcional en Pages + decisiones arquitectónicas con evidencia |
| **M1 — primera versión conducible** | Fase 2 | Zona real de ~1 km² cargada desde recursos estáticos, con coche manual conducible en 3D |
| M2 | Fase 4 | Zona con tráfico y peatones coherentes |
| M3 | Fase 6 | Modo prácticas y examen con evaluación |
| M4 | Fase 7 | Varias zonas; ampliación incremental |

---

## Fase 0 — Investigación, spikes y arquitectura
| Campo | Contenido |
|---|---|
| **Objetivo** | Convertir las hipótesis en decisiones con evidencia y publicar un despliegue vacío que valide la cadena Vite → Actions → Pages. |
| **Funcionalidades** | Sondeo de capacidades del navegador (`src/app/probe.ts`); workflow de CI/CD; documentación y ADRs. |
| **Componentes** | Repositorio, `deploy.yml`, `check-dist-base`, spikes S-01…S-13. |
| **Dependencias** | Cuenta de GitHub con Pages habilitado; acceso a portales de datos. |
| **Riesgos** | R1, R2, R3, R9. |
| **Criterios de aceptación** | (1) URL de Pages abierta con el sondeo funcionando en Chrome, Firefox y Safari. (2) Resultados de S-01…S-13 documentados (aprobado/rechazado/cambios). (3) ADRs "provisional" pasan a "aceptado" o se sustituyen. (4) Zona piloto elegida. |
| **Pruebas** | Verificación de `dist`; sondeo Range/MIME en producción; ver cada spike. |
| **Entregables** | M0; informe de resultados de spikes en `docs/research/`; ADRs actualizados. |

### Spikes (cada uno: pregunta → método → criterio de paso)
| ID | Pregunta | Método | Aprobado si |
|---|---|---|---|
| S-01 | ¿Qué datasets municipales podemos usar y en qué formato? | Descargar LOD1/LOD2 (y CityGML si hay volcado); inspeccionar CRS y estructura; copiar el campo de licencia de cada ficha (sin contactar con terceros) | Edificios de 1 km² en formato utilizable con condiciones coherentes con `DATA_SOURCES.md` §1.1; si no, plan B con Catastro + LiDAR |
| S-02 | ¿Qué aporta TN-RO "Vías" vs. IGN-RT vs. OSM para carriles? | Comparar en la zona candidata: geometría, nº de carriles, sentidos, `turn:lanes` | Existe una combinación que permite construir el grafo con curación razonable |
| S-03 | ¿Cómo se comporta Pages? | Desplegar M0; probar Range, MIME `.wasm`, gzip de binarios, caché, subruta y dominio propio | Range 206 correcto en 3 navegadores; `.wasm` con MIME válido o plan alternativo **Estado: aprobado en Chromium sobre Pages real (04/12/2026); falta el detalle de Firefox/Safari.** |
| S-04 | Three.js vs Babylon.js vs CesiumJS | Misma escena (edificios 1 km² + coche): fps, tiempo de carga, peso del bundle, esfuerzo del marco ENU | Decisión justificada con cifras |
| S-05 | Rapier (raycast) vs modelo propio vs Jolt | Coche mínimo en Node/worker: estabilidad a 60/120/240 Hz, precisión a ±2 km, latencia worker | Sin divergencia; error de precisión aceptable; latencia ≤ 1 fotograma adicional **Estado: concluido (06/12/2026) — ADR-0005 aceptado: dinámica propia.** Rapier estable pero con respuesta en curva dependiente del paso (8 %) y error de precisión de 32 bits (+17 % a 2 km a 0,1 m/s, congelado a 20 km); `#/bench`: latencia de worker p99 ≤ 11 ms hasta 200 agentes y 16,5 ms con 1 000. Pendiente menor: repetir `#/bench` en Chrome/Firefox independientes. Ver `docs/research/S05_PHYSICS_EVALUATION.md`. |
| S-06 | ¿Es estable y "jugable" el embrague propio? | Prototipo en Node con pruebas analíticas; luego con teclado | Calado/arranque/pendiente conformes a `vehicle-physics.md` §4 **Estado: ajustado tras la 1.ª evaluación (coche de referencia, ralentí y suelta del embrague); falta la 2.ª evaluación con teclado.** |
| S-07 | ¿Streaming de sectores sin tirones? | Ruta sintética a 50/90 km/h con sectores del tamaño objetivo; decodificación en worker | Sin parada > 50 ms del hilo principal; memoria acotada |
| S-08 | Presupuesto de tráfico | IDM+MOBIL 1-D sobre grafo sintético en worker | ≥ 200 agentes L1 ≤ 3 ms/tick a 20 Hz |
| S-09 | Presupuesto de peatones | 150 agentes en grafo peatonal | ≤ 1 ms/tick a 10 Hz |
| S-10 | Persistencia | Esquema IndexedDB, exportación/importación, cuota en Chrome/Firefox/Safari | Round-trip sin pérdida; comportamiento de `persist()` documentado |
| S-11 | Evaluador sobre trazas | Motor de reglas con 5 reglas sobre trazas sintéticas | Salidas coinciden con *golden files* |
| S-12 | Reglas DGT dic-2026 | Transcribir la tabla E/D/L a JSON con verificación visual | 100 % de filas con clasificación comprobada |
| S-13 | Voz del examinador | `speechSynthesis` en español en 3 navegadores | Voz disponible o alternativa pregrabada acordada |
| S-14 | ¿Se puede acoplar el tren motriz (S-06) con las ruedas del chasis propio (S-05) sin inestabilidad? | Prototipo en Node: motor + embrague + caja + eje delantero con ruedas de giro propio y neumático; salida suave, calado, arranque en pendiente, frenada | Mismos criterios de `vehicle-physics.md` §4 que S-06, sin divergencia a 60/120/240 Hz **Estado: prototipo ejecutado en Node (06/12/2026): estable y reproduce S-06 (0–100 km/h 17,2–17,3 s frente a 17,05 s; cuesta con freno de mano 0,000 m de retroceso), con tres excepciones documentadas: frenada máxima 0,68–0,70 g, umbral de calado sin ayuda, reptado con el motor calado en marcha.** Ver `docs/research/S14_DRIVETRAIN_COUPLING.md`. |

### Tareas de Fase 0
| ID | Tarea | Aceptación |
|---|---|---|
| T0-01 | Crear repo, subir este scaffold, `npm install` y generar `package-lock.json` | `npm run ci` verde en local |
| T0-02 | Habilitar Pages (fuente: GitHub Actions) y desplegar M0 | URL pública con sondeo |
| T0-03 | Completar S-03 en la URL real de Pages (parcial en local: ver `SPIKE_RESULTS.md`) | Tabla en `docs/research/` |
| T0-04 | Leer y registrar las condiciones/licencia de cada dataset municipal y de CNIG | Tabla de condiciones en `DATA_SOURCES.md` |
| T0-05 | Ejecutar S-01 y S-02 | Informe de datos |
| T0-06 | Ejecutar S-04, S-05, S-06 | ADR-0003/0005 aceptados o sustituidos |
| T0-07 | Puntuar candidatos y elegir zona piloto | Zona confirmada por el propietario |
| T0-08 | Ejecutar S-07…S-13 | Resultados documentados |
| T0-09 | Revisión de arquitectura con el propietario | ADRs aceptados |

---

## Fase 1 — Primer entorno geográfico real en el navegador
| Campo | Contenido |
|---|---|
| **Objetivo** | Ver y recorrer (cámara libre) la zona piloto cargada desde recursos estáticos por sectores. |
| **Funcionalidades** | Pipeline S0–S8 para la zona; `SectorStreamer`; suelo, calzada y edificios; pantalla de créditos. |
| **Componentes** | `tools/geo-pipeline`, `SectorProvider`, render, `assetUrl`, Release de datos. |
| **Dependencias** | Resultados S-01, S-02, S-04, S-07; zona piloto. |
| **Riesgos** | R1, R2, R4. |
| **Criterios de aceptación** | Zona visible en Pages; datos desde la release con checksum; sectores cargan/descargan al moverse; ≤ 15 MB hasta ver la escena; atribuciones visibles; ≥ 30 fps en equipo de referencia bajo. |
| **Pruebas** | Validación de datos (S8); E2E de carga bajo subruta; medición de presupuesto. |
| **Entregables** | `data-v0.1.0`; M1a (entorno visible); `PERFORMANCE.md` con primeras cifras reales. |

Tareas: T1-01 pipeline S0–S2 · T1-02 edificios y suelo · T1-03 empaquetado y release · T1-04 `SectorStreamer` + caché · T1-05 render y cámara libre · T1-06 créditos · T1-07 job de CI que incorpora la release a `dist/data`.

## Fase 2 — Vehículo y física → **M1**
| Campo | Contenido |
|---|---|
| **Objetivo** | Conducir un coche manual en la zona piloto. |
| **Funcionalidades** | Motor, embrague, caja, calado, neumáticos, suspensión, arranque en pendiente; cámara interior, HUD (rpm, marcha, velocidad); entrada de teclado/ratón; colisión con edificios y bordillos. |
| **Componentes** | `sim-core` (vehículo), `SimulationHost` (worker), Rapier, input. |
| **Dependencias** | S-05, S-06; Fase 1 (colisión de calzada). |
| **Riesgos** | R5, R6. |
| **Criterios de aceptación** | Todas las pruebas de `vehicle-physics.md` §4 en verde; arrancar, cambiar de marcha, calar y volver a arrancar con teclado; estabilidad 10 min; ≥ 60 fps (nivel alto) y física a paso fijo independiente de los fps. |
| **Pruebas** | Unitarias y analíticas en Node; determinismo; E2E de arranque. |
| **Entregables** | **M1** desplegado; guía de controles; informe de calibración. |

**Estado de la Fase 2 (06/12/2026): la parte de física y simulación está hecha y probada en Node; faltan el render 3D y la cámara (dependen de la Fase 1) y tus pruebas en el navegador.**

| Tarea | Estado |
|---|---|
| T2-01 motor + embrague + caja | ✔ (S-06) |
| T2-02 neumáticos y chasis propio | ✔ con ABS, pendiente longitudinal y transversal, rozamiento estático y cabeceo/balanceo **visuales**. **No hay suspensión vertical con curso de rueda** (decisión: transferencia de masas cuasi-estática) |
| T2-03 acoplamiento tren motriz–ruedas | ✔ (S-14) con retención por transmisión; integrado en `#/lab` |
| T2-04 `SimulationHost` y snapshots | ✔ en Node (ADR-0011); **worker real sin construir con Vite ni probar en navegador** |
| T2-05 cámara interior, espejos, HUD | **Parcial**: HUD, vista cenital y G-meter en `#/lab`. Cámara interior y espejos esperan al render 3D (Fase 1) |
| T2-06 entradas y asistentes | ✔ teclado, ratón analógico (pedales y dirección), ayuda de arranque, anticalado, ABS |
| T2-07 colisiones y bordillos | ✔ (ADR-0010) con muros, edificios, bordillos y peatones; sin geometría real todavía |
| T2-08 pendiente y retroceso | ✔ terreno con pendiente longitudinal y transversal, medida de retroceso |
| T2-09 calibración | **Parcial** (`docs/research/CALIBRATION_REPORT.md`): faltan datos tuyos |

**Criterios de aceptación de la Fase 2:** §4 en verde ✔ (frenada reformulada, ver `vehicle-physics.md` §4.1) · estabilidad 10 min ✔ · física a paso fijo independiente de los fps ✔ · **arrancar, cambiar de marcha, calar y volver a arrancar con teclado: pendiente de que lo pruebes en `#/lab`** (el modelo cambió desde tu última prueba) · **≥ 60 fps con render 3D: no medido** (no hay render 3D). Entregables: guía de controles ✔ (`docs/CONTROLS.md`), informe de calibración ✔ parcial, **M1 desplegado: no** (necesita la Fase 1).

## Fase 3 — Infraestructura vial y señalización
| Campo | Contenido |
|---|---|
| **Objetivo** | Que el mundo tenga reglas legibles por máquina. |
| **Funcionalidades** | Grafo de carriles con conexiones y conflictos; señales verticales y marcas; semáforos con fases; motor de reglas v1 (límites, prioridad, semáforos, STOP). |
| **Componentes** | Pipeline S2/S5, `RuleEngine`, render de señales/marcas. |
| **Dependencias** | Fase 1; datos de carriles/señales (R2). |
| **Riesgos** | R2, R7. |
| **Criterios de aceptación** | Grafo sin carriles huérfanos; 100 % de señales asignadas a carril; fases semafóricas sin conflictos simultáneos; RuleEngine pasa escenarios STOP/ceda/semáforo/glorieta. |
| **Pruebas** | Validación de topología; escenarios en Node. |
| **Entregables** | `data-v0.2.0`; HUD de límite y señal actual. |

**Estado de la Fase 3 (06/12/2026): la lógica está hecha y probada en Node con una red SINTÉTICA; faltan los datos reales (pipeline S2/S5) y el render 3D.**

| Elemento | Estado |
|---|---|
| Grafo de carriles con conexiones y conflictos (`road/network.ts`) | ✔ cruces, confluencias, prioridad por control, giro a la izquierda y regla de la derecha |
| Señales verticales y marcas (datos) | ✔ formato y validación; se dibujan en la vista cenital 2D de `#/lab`. **Render 3D: Fase 1** |
| Semáforos con fases (`road/signal.ts`) | ✔ tiempo fijo con ámbar y todo-rojo, grupos de vehículos y peatones. **Los planes reales de Zaragoza no se han localizado (G-12): se sintetizan** |
| `RuleEngine` v1 (`road/rules.ts`) | ✔ límite en vigor, semáforo en rojo, STOP, ceda/prioridad, giro a la izquierda, sentido contrario (y en glorieta), peatón en el paso |
| Pipeline S2/S5 (datos reales) y `data-v0.2.0` | **✘ no hecho**: solo hay `data/test/test-town.road.json` (sintético). Necesita la Fase 1 y las fuentes reales |
| HUD de límite y señal actual | ✔ en `#/lab` (modo «Pueblo») |

### Fase 3b — Reglas de conducción restantes (12/12/2026)
Cierra los huecos detectados en la auditoría de la Fase 3 (`docs/research/AUDIT_FASE3.md`). Decisión: ADR-0013. **Probada en Node con una red SINTÉTICA (la avenida); no hay datos reales ni render 3D.**

| Elemento | Estado |
|---|---|
| Ámbar con distancia de frenado y ámbar intermitente | ✔ criterio ITE 🟡 |
| Líneas continuas/discontinuas, mantenimiento del carril, cambios de carril (intermitente y hueco) | ✔ |
| Adelantamientos (señal, línea continua, intersección, paso, tráfico de frente) | ✔ umbrales 🟡 |
| Distancia de seguridad, intermitentes en giros y salidas de glorieta | ✔ umbrales 🟡 |
| Señales de prohibición y obligación, flechas, entrada prohibida | ✔ numeración anterior a la reforma de 2025 🟡 |
| Paradas, estacionamiento, parada de bus, carriles bus/bici, intersección bloqueada | ✔ umbrales 🟡 |
| Peatón que espera, ciclista en el paso, separación a ciclistas | ✔ |
| Incorporación (carril que acaba) | ✔ (etiquetada `cross`, ver ADR-0013) |
| Validación de datos nuevos y avenida sintética | ✔ `data/test/test-avenue.road.json` |

**Criterios de aceptación de la 3b:** una prueba positiva y una negativa por regla ✔ · 20 mutaciones deliberadas de los detectores, 20 detectadas ✔ · la Fase 3 sin regresiones (269 pruebas previas en verde) ✔ · CI completo (typecheck, 325 pruebas, build, verificación del `dist`) ✔ · **numeración de señales y umbrales 🟡 contrastados con el reglamento/DGT: pendiente**.

**Sigue sin hacerse** (lista completa en `rule-engine.md`): observación y otras conductas no observables, glorietas multicarril, semáforos actuados y de ciclistas, vehículos prioritarios, prioridad de ciclistas en giros, datos reales.

### Fase 4 — Tráfico autónomo y peatones (13/12/2026)
Decisión: ADR-0014. **Probada en Node con una malla SINTÉTICA; no hay render, no se ha medido en navegador y no hay datos reales.**

| Elemento | Estado |
|---|---|
| IDM + MOBIL, conductores heterogéneos | ✔ |
| Controles: semáforo (ámbar con el criterio de `AMBER_RUN`), STOP, ceda, prioridad, glorieta | ✔ |
| Reservas de conflicto, «no entrar si no se puede salir», cola sobre pasos, cortesía | ✔ |
| Cambios de carril con intermitente, sin líneas continuas y con hueco | ✔ (solo probados en la avenida) |
| Peatones: grafo, cruce en verde, reclamación del paso, escenarios para el examen | ✔ |
| Aparición/eliminación (extremos y anillo alrededor del jugador), densidad configurable | ✔ |
| Gobernador de rendimiento (escala de degradación) | ✔ (probado con reloj falso) |
| El jugador como vehículo externo | ✔ (solo pose) |
| **Tráfico y peatones instanciados en el render / `#/lab`** | ✘ (no existe render) |
| Autobuses, ciclistas, motos, emergencias, adelantamientos de la IA | ✘ |
| S-08 / S-09 en navegador | ✘ pendiente |

**Criterios de aceptación**
1. *10 min con ≥ 200 agentes sin bloqueo ni colisiones entre IA*: ✔ en CI con la semilla 11 (`acceptance.test.ts`); **no** demostrado para todas las semillas (ver ADR-0014: en versiones previas, 1 de cada 5–10 semillas mostraba un contacto breve en la glorieta o una espera de 180 s; **campaña de la versión final ejecutada el 18/12/2026: 13 semillas, 0 choques/atropellos/infracciones, 12 limpias y 1 con una espera de 180 s en un STOP: ver ADR-0014**).
2. *Presupuesto de CPU*: ✔ en Node (≈ 0,8 ms con 200 vehículos + 100 peatones frente a 3 + 1 ms); **no medido en navegador**.
3. *Ninguna infracción de la IA detectada por el evaluador*: ✔ en CI con la semilla 11 (0 eventos sobre 200 vehículos en 600 s); el evaluador es el `RuleEngine` de la Fase 3/3b, con todos sus umbrales 🟡.
4. *Escala de degradación implementada*: ✔.


**Criterios de aceptación (sobre la red sintética):** sin carriles huérfanos ✔ · 100 % de señales asignadas a carril (16/16) ✔ · fases semafóricas sin conflictos simultáneos ✔ · `RuleEngine` pasa los escenarios STOP/ceda/semáforo/glorieta ✔. **No demuestran nada sobre Zaragoza:** la red es de juguete.

## Fase 4 — Tráfico autónomo y peatones → **M2**
| Campo | Contenido |
|---|---|
| **Objetivo** | Un mundo con vida propia que obedece las reglas. |
| **Funcionalidades** | IDM, MOBIL, rutas, intersecciones, glorietas; peatones y cruces; LOD y densidad configurable. |
| **Componentes** | `sim-core` (tráfico/peatones), instanciado en render. |
| **Dependencias** | Fase 3; S-08, S-09. |
| **Riesgos** | R6. |
| **Criterios de aceptación** | 10 min con ≥ 200 agentes sin bloqueo ni colisiones entre IA; presupuestos de CPU de `PERFORMANCE.md`; ninguna infracción de IA detectada por el evaluador en ejecución limpia. |
| **Pruebas** | Integración de larga duración; perfilado. |
| **Entregables** | M2; escala de degradación implementada. |

## Fase 5 — Evaluador de conducción
| Campo | Contenido |
|---|---|
| **Objetivo** | Detectar y clasificar errores con los criterios DGT. |
| **Funcionalidades** | Detectores A (por estado) y B (heurísticos); baremo; informe local; aviso no oficial; cámara de cabeza para observación (C). |
| **Componentes** | `Evaluator`, reglas JSON (S-12), generador de informe. |
| **Dependencias** | Fase 3 (reglas), Fase 4 (agentes), S-11, S-12. |
| **Riesgos** | R7. |
| **Criterios de aceptación** | *Golden files* de todas las reglas implementadas; informe con evidencias; concordancia ≥ 85 % en revisión humana de incidencias A. |
| **Pruebas** | Trazas sintéticas y reales grabadas. |
| **Entregables** | `rulesVersion dgt-2026-12`; informe imprimible. |

**Estado de la Fase 5 (20/12/2026): evaluador con el catálogo COMPLETO de 322 faltas, implementado y probado en Node y en `#/lab` (pueblo y malla con tráfico). Gravedades de una guía de terceros (DGT 2019), NO verificadas contra el PDF oficial (S-12 abierto). ADR-0015 y ADR-0016.**

| Elemento | Estado |
|---|---|
| `Evaluator` con detectores, fusión de repeticiones, escalada, baremo e informe | ✔ |
| Catálogo de 82 claves / 322 faltas (guía de terceros) con `status` confirmado / guía y `coverage` | ✔ — **S-12 sin cerrar**: sin contraste con el PDF, sin `sha256` |
| Faltas detectadas con un golden cada una | **120 de 296 aplicables (41 %)**; 8 más por eventos del examinador; **168 sin soportar** (motivo en `docs/modules/dgt-fault-coverage.md`); 26 no aplican al B |
| Entradas del laboratorio: mandos, intermitentes, mirada (J/L), luces, accesorios, cinturón, puerta, espejos, entorno | ✔ |
| Contacto jugador–vehículo (accidente con la IA) | ✔ solo detección, sin respuesta física |
| Informe JSON + HTML imprimible con aviso no oficial, doble veredicto, cobertura y lo no evaluado | ✔ |
| Persistencia en IndexedDB del informe | ✘ (Fase 6) |
| Examinador virtual, agentes, cámara de cabeza real | ✘ (Fase 6 / render 3D) |
| Modelos de maniobra (adelantamiento, estacionamiento, cambio de sentido), vías interurbanas, túneles… para las 168 sin soportar | ✘ |

**Criterios de aceptación de la Fase 5:** *golden files de todas las reglas implementadas* ✔ (un golden por falta detectada; los 29 tipos de evento; **40/40 mutaciones** con `npm run evaluator:mutate`) · *informe con evidencias* ✔ · *concordancia ≥ 85 % en revisión humana* **✘ no medida** · *`rulesVersion dgt-2026-12`* ✔ (transcripción parcial) · *informe imprimible* ✔. **«Todos los criterios detectables e implementados» NO se cumple: 41 % de las faltas aplicables.**

> **Pendientes y verificaciones abiertas (S-12, S-10, S-13…): [`PENDING.md`](PENDING.md).**

## Fase 6 — Prácticas y exámenes → **M3**
| Campo | Contenido |
|---|---|
| **Objetivo** | Aprender y examinarse dentro de la app. |
| **Funcionalidades** | Lecciones guiadas; examinador virtual con voz/texto; rutas de examen; historial, estadísticas, progreso; exportación/importación. |
| **Componentes** | Escenarios, UI, persistencia (IndexedDB), TTS. |
| **Dependencias** | Fase 5; S-10, S-13. |
| **Riesgos** | R8, R10. |
| **Criterios de aceptación** | Examen completo de ≥ 25 min con informe; copia de seguridad restaurable; lecciones con criterios de superación medibles. |
| **Pruebas** | E2E de examen; migraciones. |
| **Entregables** | M3. |

**Estado de la Fase 6 (20/12/2026): implementada y probada en Node (examen completo de ≥ 25 min con el motor de reglas y el evaluador reales, persistencia, copias, lecciones); NO probada en navegadores. ADR-0017 y ADR-0018.**

| Elemento | Estado |
|---|---|
| Examinador virtual con texto y voz (`speechSynthesis`) | ✔ lógica y voz probadas con dobles; **S-13 sin verificar en navegadores** |
| Rutas de examen (3 de ≥ 25 min + 1 corta no oficial) | ✔ |
| Examen completo de ≥ 25 min con informe | ✔ en Node con un **conductor cinemático sin tráfico**; ✘ con tráfico/peatones/física durante 25 min; ✘ en navegador |
| Lecciones con criterios de superación medibles | ✔ 8 lecciones (sin estacionamiento: no hay plazas en la red sintética) |
| Historial, estadísticas y progreso | ✔ |
| IndexedDB + copia de seguridad restaurable (checksum, fusión, versión) | ✔ en Node (`fake-indexeddb`); **S-10 sin verificar en navegadores** |
| Migraciones | ✔ mecanismo probado; **no existe ninguna migración real** (v1 es el primer esquema) |
| Páginas `#/exam`, `#/practice`, `#/history` | ✔ se renderizan sin errores (SSR); ✘ no abiertas en un navegador |
| Agentes de tráfico (11.1), estacionamiento, cambio de sentido en el examen | ✘ |
| Faltas del catálogo sin soportar (168) y verificación con el PDF (S-12) | ✘ (ver `PENDING.md`) |

**Criterios de aceptación:** *examen completo de ≥ 25 min con informe* ✔ (Node, robot) · *copia de seguridad restaurable* ✔ (ida y vuelta exacta en Node; no entre navegadores reales) · *lecciones con criterios medibles* ✔. **Pruebas:** *E2E de examen* ✔ (arnés) · *migraciones* ✔ solo el mecanismo.

## Fase 7 — Expansión progresiva
| Campo | Contenido |
|---|---|
| **Objetivo** | Ampliar la ciudad por sectores sin cambiar el cliente. |
| **Funcionalidades** | Nuevas zonas; caché offline (service worker si aporta); pulido de rendimiento. |
| **Componentes** | Pipeline, releases de datos, service worker opcional. |
| **Dependencias** | Presupuesto de Pages (R4); licencias. |
| **Riesgos** | R1, R4. |
| **Criterios de aceptación** | Zona nueva publicada solo con datos; sitio ≤ 600 MB; arranque offline tras primera carga (si se adopta). |
| **Pruebas** | Regresión de rendimiento y de datos. |
| **Entregables** | M4. |
