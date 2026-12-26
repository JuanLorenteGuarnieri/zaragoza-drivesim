# Plan de pruebas

**Regla:** nunca se afirma que una prueba se ha ejecutado si no se ha ejecutado. Esta tabla distingue *definida* de *ejecutada*.

## 1. Estado actual de ejecución (03/12/2026)
| Comprobación | Estado |
|---|---|
| Sintaxis del workflow YAML (`yaml.safe_load`) | **Ejecutada**, correcta |
| `resolveBase` (6 casos) | **Ejecutada**, resultados esperados |
| `check-dist-base.mjs` (correcto, base errónea, recurso inexistente) | **Ejecutada**, comportamiento esperado |
| `npm run ci` (instalación, `tsc`, `vitest`, `vite build`, `verify:dist`) | **Ejecutada por el propietario en su equipo (04/12/2026): pasa.** Informado por él; no reproducido por mí |
| Sondeo M0 con `npm run dev` | **Ejecutado por el propietario**; resultados en `docs/research/SPIKE_RESULTS.md` (solo servidor local de Vite, **no** Pages) |
| 266 pruebas: 235 de `sim-core` (tren motriz 35, chasis 33, acoplamiento 34, colisión 17, terreno 7, host 20, conductor 13, red viaria 42, reglas 28, reloj 5, índice 1), 27 de `src/lab` y 4 de `src/bench` | **Ejecutadas por Claude el 06/12 con un mini-sustituto de vitest** y pasan; **pendiente confirmar con `npm run ci`** (Vitest real) tras los cambios de la Fase 2 |
| `tsc` estricto sobre `src/sim-core` y sobre la app | **Ejecutado por Claude** con tipos simulados de vitest, react y vite: sin errores. No valida la API real de React |
| Interfaces `#/lab` y `#/bench`, y `scripts/s05/rapier-harness.mjs` | **No ejecutadas por Claude** (necesitan navegador/Rapier). **El propietario ejecutó `#/lab`, `#/bench` y el banco de Rapier (06/12/2026)**; resultados en `docs/research/S05_PHYSICS_EVALUATION.md`. El banco de Rapier se corrigió después (anti-windup) y **no se ha reejecutado** |
| Comprobación por mutación (4 tren motriz + 7 conductor/sesión/reloj + 8 calibración/ralentí + 9 chasis + 3 protocolo, y el 06/12 **14 del chasis y el acoplamiento**: 12 detectadas, 1 equivalente, 1 casi equivalente; y en la Fase 2, **11 de la retención/ABS/pendiente/terreno** (10 detectadas, 1 eliminada por redundante), **12 de la colisión** **10 del host**, **20 del módulo vial** (Fase 3) y **20 de los detectores de reglas** (Fase 3b, 12/12/2026: 19 detectadas a la primera y la 20.ª tras añadir la prueba del estado del semáforo intermitente), todas detectadas tras añadir las pruebas que faltaban) | **Ejecutada por Claude**; ver `SPIKE_RESULTS.md` y `S14_DRIVETRAIN_COUPLING.md` §5 |
| Despliegue real en Pages (S-03 completo), E2E, rendimiento, resto de spikes | **No ejecutados** |

## 2. Pirámide de pruebas
| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Tipos | `tsc` con `tsconfig.sim-core.json` (sin DOM) | Frontera de `sim-core` |
| Unitarias | Vitest (Node) | Física (analíticas), IDM/MOBIL, reglas, evaluador, esquema de datos, migraciones |
| Integración (headless) | Vitest + `InlineHost` | Simulación determinista de N minutos; trazas grabadas; *golden files* del evaluador |
| Datos | Validadores del pipeline (S8) | Topología, esquemas, presupuestos, atribuciones |
| E2E | Playwright sobre `vite preview` **con subruta** | Carga bajo `/REPO/`, workers, WASM, sectores, hash routing |
| Rendimiento | Playwright + trazas/`performance.mark` | Presupuestos de `PERFORMANCE.md` |
| Despliegue | Lista de `DEPLOYMENT.md` §7 + `verify:dist` | Rutas y recursos |
| Compatibilidad | Chrome, Edge, Firefox, Safari | WebGL2, Range, almacenamiento, voz |

## 3. Pruebas por subsistema
| Subsistema | Pruebas clave |
|---|---|
| Física del vehículo | Frenada, aceleración, calado, arranque en pendiente, estabilidad a 60/120/240 Hz, determinismo (`vehicle-physics.md` §4) |
| Streaming | Evicción LRU, tope de memoria, sector corrupto (hash erróneo → reintento/aviso), recorrido a alta velocidad |
| Grafo vial | Conectividad, continuidad, conflictos simétricos, señales asignadas |
| Reglas | Escenarios STOP, ceda, semáforo, glorieta, peatón en paso |
| Tráfico/peatones | Sin colisiones IA–IA en 10 min; sin bloqueo de cruces; reacción ante peatón |
| Evaluador | Un *golden file* por regla + recorrido limpio sin incidencias; baremo (E, DD, D+5L, 10L) con combinaciones límite |
| Persistencia | Round-trip exportar/importar; migraciones v1→vN; cuota llena |
| UI/accesibilidad | Reasignación de controles; alternativa de texto a la voz |

## 4. Criterios de salida por fase
Definidos en `ROADMAP.md`. Una fase solo se da por terminada con sus pruebas **ejecutadas** y los resultados registrados en el repositorio.

## 5. Datos de prueba
Fixtures pequeñas en `data/fixtures/` (red sintética, sectores de juguete). **Nunca** datos originales ni sectores reales completos en el repo.

## Fase 4 (tráfico y peatones)
| Prueba | Qué comprueba | Estado |
|---|---|---|
| `traffic/idm.test.ts` | IDM (vía libre, equilibrio, parada, frenada máxima), MOBIL (seguridad, ganancia, sesgo, cortesía), PRNG | Ejecutada por Claude |
| `traffic/traffic.test.ts` | seguimiento, STOP, semáforo (4 horas de llegada), ámbar (se puede parar / no / dilema), cesión, glorieta, cambios de carril (con hueco, sin hueco, línea continua), incorporación, densidad, reproducibilidad, vehículo externo | Ejecutada por Claude |
| `traffic/pedestrians.test.ts` | grafo, cruce solo en verde, estado hacia el evaluador, escenarios, nivel de detalle, el tráfico cede a los peatones | Ejecutada por Claude |
| `traffic/world.test.ts` | gobernador, pasos fijos, degradación y recuperación con reloj falso, escritura de poses | Ejecutada por Claude |
| `traffic/acceptance.test.ts` | 10 min, 200 vehículos + 100 peatones: 0 choques, 0 atropellos, 0 eventos del evaluador, 0 bloqueos; presupuesto de CPU en Node | Ejecutada por Claude (semilla fija) |
| `npm run traffic:campaign` | la misma comprobación sobre varias semillas | **Pendiente de ejecutar con la versión final** |
| S-08 / S-09 en navegador | coste en un worker real | **Pendiente** |

## Fase 5 (evaluador de conducción)
| Prueba | Qué comprueba | Estado |
|---|---|---|
| `evaluator/baremo.test.ts` | 1 E · 2 D · 1 D + 5 L · 10 L, y los casos justo por debajo | Ejecutada por Claude |
| `evaluator/table.test.ts` | tabla válida; las clasificaciones **confirmadas** coinciden con las del documento (`dgt-evaluator.md` §3); rechazo de ids duplicados, grupo 10, gravedades inválidas, confirmadas sin subclave | Ejecutada por Claude |
| `evaluator/evaluator.test.ts` | trazas *golden* sobre el `RuleEngine` real (limpio, rojo, STOP, exceso 10/20/30, glorieta, peatón), calado ×3/×9/×10, bordillo, colisión, los 29 tipos de evento, fusión y escalada, doble veredicto, tiempo mínimo, heurísticos, observación, informe, determinismo | Ejecutada por Claude |
| `report/report-html.test.ts` | aviso no oficial, veredicto, autocontenido (sin recursos externos), **escape** de texto variable, mapa | Ejecutada por Claude |
| `report/rules-data.test.ts` | el JSON emitido coincide con la tabla del código; no inventa `sha256` | Ejecutada por Claude |
| `lab/lab-evaluation.test.ts` | integración en el laboratorio: exceso, calado, intermitente, observación con y sin mirada, nueva evaluación, resumen v5, malla con tráfico (densidad, reproducibilidad, choque con la IA, 60 s parado) | Ejecutada por Claude |
| `world/vehicle-contact.test.ts` | solapamiento de cajas orientadas | Ejecutada por Claude |
| `npm run evaluator:mutate` | 25 mutaciones deliberadas del evaluador, baremo y tabla | **25 de 25 detectadas** (18/12/2026) |
| `npm run traffic:campaign` | 13 semillas × 600 s | **12 limpias; semilla 9 con una espera de 180 s en un STOP** (ver ADR-0014) |
| Concordancia ≥ 85 % con revisión humana (incidencias A) | trazas reales + revisor | **Pendiente** |
| Prueba manual en navegador (pintado de la malla, J/L, informe en pestaña nueva) | `#/lab` en Chrome/Firefox/Safari | **Pendiente: no se ha ejecutado en un navegador** |

## Fase 5b (catálogo completo, ADR-0016)
| Prueba | Qué comprueba | Estado |
|---|---|---|
| `evaluator/catalog-golden.test.ts` | un escenario golden por CADA falta detectada o dirigida por eventos (128) y ninguno de más; 7 casos negativos (frenada progresiva, retroceso corto, giro bien señalizado, parada inicial…) | Ejecutada por Claude |
| `evaluator/table.test.ts` | 322 faltas / 82 claves, ids únicos, recuentos por clave y gravedad (muestra contrastada con el índice de la guía), filas «confirmed» = documento oficial, TODOS los `F.*` existen con la descripción esperada, cobertura 120/8/26/168 | Ejecutada por Claude |
| `report/rules-data.test.ts` | JSON emitido = código; el catálogo coincide con `guia-fallos-extraccion.txt` (322 líneas, mismos recuentos) | Ejecutada por Claude |
| `lab/lab-evaluation.test.ts` | cinturón, luces de noche con escalada, limpiaparabrisas con lluvia, cambio rechazado, puerta, HUD de equipo | Ejecutada por Claude |
| `npm run evaluator:mutate` | 40 mutaciones de detectores (eventos, mandos, contexto, entorno, núcleo, baremo) | **40 de 40 detectadas** (20/12/2026) |
| Contraste con el PDF oficial de la DGT (S-12) | gravedades, subclaves, versión de dic-2026 | **Pendiente** |
| Concordancia ≥ 85 % con examinadores | trazas reales + revisor | **Pendiente** |

## Fase 6 (prácticas, examen, persistencia)
| Prueba | Qué comprueba | Estado |
|---|---|---|
| `storage/storage.test.ts` (27) | contrato de Store en memoria e IndexedDB (fake), reapertura, base más nueva, copia ida y vuelta, checksum, 500 sesiones, fusión, migraciones inyectadas, prefs, cuota, versión | Ejecutada por Claude |
| `exam/exam.test.ts` | rutas (≥ 25 min, deterministas, sin U), preguntas, voz, examinador (anuncios, desobediencia, eliminatoria, intervención, peticiones, final, alargar), controlador, **examen completo con RuleEngine + Evaluator**, guardado en IndexedDB y reimpresión del informe | Ejecutada por Claude |
| `exam/exam-routes-all.test.ts` | las 3 rutas oficiales: examen limpio de ≥ 25 min, APTO | Ejecutada por Claude |
| `practice/practice.test.ts`, `history/history.test.ts` | lecciones, métricas, criterios, estadísticas | Ejecutada por Claude |
| `lab/phase6-session.test.ts` | controlador y lecciones sobre `LabSession` (física real) | Ejecutada por Claude |
| `phase6-ui.test.tsx` | las 5 páginas se renderizan (SSR), examen sin ajustes ni faltas, rutas, guardado | Ejecutada por Claude |
| Examen de 25 min con tráfico y peatones y conductor humano | falsos positivos / rendimiento | **Pendiente** |
| Navegadores reales (S-10 persistencia, S-13 voz, pintado, teclas) | Chrome, Firefox, Safari | **Pendiente: no se ha abierto la app en ningún navegador** |
