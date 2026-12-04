# SRS — Especificación de requisitos

**Versión:** 0.1 · Prioridad: **M** (imprescindible) / **S** (debería) / **C** (podría). Fase = fase de `ROADMAP.md`. Las pruebas se detallan en `TEST_PLAN.md`.

## 1. Requisitos de plataforma y despliegue
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RP-01 | La app de producción es 100 % estática; sin backend propio ni secretos en el cliente. | M | 0 |
| RP-02 | Se despliega con GitHub Actions a GitHub Pages desde `main`, con ejecución manual. | M | 0 |
| RP-03 | Funciona bajo `https://USUARIO.github.io/REPO/` y bajo dominio propio sin cambiar código (solo `VITE_BASE`). | M | 0 |
| RP-04 | Navegación con *hash routing*; sin dependencia de redirecciones del servidor. | M | 0 |
| RP-05 | Todo recurso (modelos, worker, WASM, sectores) se resuelve con `assetUrl()`; el CI verifica las rutas del build. | M | 0 |
| RP-06 | Ninguna funcionalidad esencial depende de servicios externos en tiempo de ejecución. | M | 0 |
| RP-07 | WebGL2 como ruta obligatoria; WebGPU opcional con detección. | M | 1 |
| RP-08 | Sitio publicado ≤ 600 MB; ≤ 15 MB hasta poder conducir. | M | 1 |

## 2. Mundo y datos
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RM-01 | Carga progresiva por sectores alrededor del vehículo; nunca la ciudad entera. | M | 1 |
| RM-02 | Cada sector declara versión, procedencia, licencia y atribución. | M | 1 |
| RM-03 | Representación lógica de carriles, sentidos, intersecciones, glorietas, pasos, carriles bici, aparcamiento y paradas. | M | 3 |
| RM-04 | Señales verticales y horizontales y semáforos (vehículos y peatones) con fases. | M | 3 |
| RM-05 | Pantalla de créditos con todas las atribuciones. | M | 1 |
| RM-06 | Ampliación de zonas sin cambiar el cliente (solo datos nuevos). | S | 7 |

## 3. Vehículo
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RV-01 | Turismo compacto manual: motor (curva de par, ralentí, freno motor), embrague con punto de fricción, caja, diferencial. | M | 2 |
| RV-02 | Calado del motor reproducible y señalizado. | M | 2 |
| RV-03 | Dirección, suspensión, neumáticos con deslizamiento y transferencia de masas. | M | 2 |
| RV-04 | Arranque en pendiente con freno de estacionamiento y detección de retroceso. | M | 2 |
| RV-05 | Física con paso fijo, independiente de los fps. | M | 2 |
| RV-06 | Controles: acelerador, freno, embrague, dirección, marchas, intermitentes, luces, freno de mano, claxon. | M | 2 |
| RV-07 | Cámara interior principal; espejos virtuales; cámaras externas opcionales. | M/S | 2 |
| RV-08 | Mando/volante/pedalera como entradas normalizadas. | C | 6+ |

## 4. Tráfico y peatones
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RT-01 | Vehículos autónomos con seguimiento (IDM), cambio de carril, prioridades, semáforos y glorietas. | M | 4 |
| RT-02 | Detección de obstáculos y reacción ante peatones. | M | 4 |
| RT-03 | Peatones por aceras, cruces habilitados, semáforos y reacción ante vehículos. | M | 4 |
| RT-04 | Densidad configurable y degradación automática por rendimiento. | M | 4 |

## 5. Reglas y evaluación
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RR-01 | Motor de reglas único (prioridades, límites, señales, semáforos) usado por IA y evaluador. | M | 3–5 |
| RE-01 | Evaluador por eventos y reglas con criterios DGT versionados (dic. 2026). | M | 5 |
| RE-02 | Clasificación E/D/L y baremo oficial de resultado. | M | 5 |
| RE-03 | Cada incidencia registra tipo, momento, posición, contexto vial, estado del vehículo, regla y evidencias. | M | 5 |
| RE-04 | Distinguir errores observables, heurísticos e instrumentados; mostrarlo en el informe. | M | 5 |
| RE-05 | Aviso visible de que no es certificación oficial. | M | 5 |
| RE-06 | Informe local (JSON + HTML imprimible) sin servicios externos. | M | 5 |

## 6. Modos y progreso
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RO-01 | Modo libre sin evaluación y con tráfico configurable. | M | 2–4 |
| RO-02 | Modo prácticas con lecciones guiadas (arranque, cambios, STOP, glorietas, estacionamiento, pendiente). | M | 6 |
| RO-03 | Modo examen: examinador virtual, instrucciones (voz o texto), recorrido y evaluación. | M | 6 |
| RO-04 | Historial, estadísticas y progreso. | M | 6 |

## 7. Persistencia
| ID | Requisito | Prio | Fase |
|---|---|---|---|
| RS-01 | IndexedDB para datos estructurados; LocalStorage para preferencias. | M | 6 |
| RS-02 | Exportación/importación con `schemaVersion`, checksum y migraciones. | M | 6 |
| RS-03 | Funciona sin registro ni cuenta; sin sincronización. | M | 6 |

## 8. No funcionales
| ID | Requisito | Objetivo (hipótesis a medir) |
|---|---|---|
| RN-01 | Rendimiento | ≥ 60 fps GPU dedicada; ≥ 30 fps GPU integrada (nivel bajo) |
| RN-02 | Estabilidad física | 10 min sin NaN ni divergencia a 60/120/240 Hz |
| RN-03 | Determinismo | Semilla + entradas ⇒ misma traza |
| RN-04 | Memoria | Tope configurable por perfil de calidad; evicción de sectores |
| RN-05 | Calidad de código | TypeScript estricto; `sim-core` sin DOM (verificado por `tsc`) |
| RN-06 | Accesibilidad básica | Controles reasignables; texto alternativo a la voz |
| RN-07 | Navegadores | Chrome/Edge/Firefox/Safari recientes de escritorio; compatibilidad por spike |
| RN-08 | Privacidad | Sin telemetría ni envío de datos de usuario |

## 9. Supuestos y dependencias
Disponibilidad y licencia de datos (R1); WebGL2 disponible; los criterios DGT vigentes son los de diciembre de 2026 (revisar en cada release).
