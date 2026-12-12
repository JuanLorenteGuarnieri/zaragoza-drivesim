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
