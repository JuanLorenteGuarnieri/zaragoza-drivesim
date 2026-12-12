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
| Comprobación por mutación (4 tren motriz + 7 conductor/sesión/reloj + 8 calibración/ralentí + 9 chasis + 3 protocolo, y el 06/12 **14 del chasis y el acoplamiento**: 12 detectadas, 1 equivalente, 1 casi equivalente; y en la Fase 2, **11 de la retención/ABS/pendiente/terreno** (10 detectadas, 1 eliminada por redundante), **12 de la colisión** **10 del host** y **20 del módulo vial** (Fase 3), todas detectadas tras añadir las pruebas que faltaban) | **Ejecutada por Claude**; ver `SPIKE_RESULTS.md` y `S14_DRIVETRAIN_COUPLING.md` §5 |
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
