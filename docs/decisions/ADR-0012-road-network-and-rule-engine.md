# ADR-0012: Red viaria con conexiones y conflictos, semáforos de tiempo fijo y `RuleEngine` que emite observaciones

**Estado:** **Aceptado el 06/12/2026** (por delegación del propietario; revisable cuando haya datos reales) · **Fecha:** 2026-12-06 · **Decisores:** propietario del proyecto (delegado)

## Contexto
La Fase 3 exige un mundo con reglas legibles por máquina y que sirva igual al evaluador (Fase 5) y al tráfico (Fase 4). Los datos reales (pipeline S2/S5, Fase 1) no existen todavía, así que la lógica se construye contra una red sintética con el **mismo formato** que producirá el pipeline.

## Decisión
1. **Formato** (`road/types.ts`, esquema v1, JSON en desarrollo; binario en producción según ADR-0006): nodos, aristas, carriles (eje en el sentido de la marcha), **conexiones carril→carril con control** (`none`, `priority`, `yield`, `stop`, `signal`, `roundabout-entry`), señales (código del catálogo, carril, posición), marcas (línea de detención por carril y `s`), pasos de peatones y planes semafóricos.
2. **Conflictos como dato derivado:** al cargar, `RoadNetwork` calcula los conflictos entre movimientos (cruce geométrico o confluencia en el mismo carril de destino; los que parten del mismo carril divergen). La prioridad se resuelve en este orden: **jerarquía por control** (prioridad > semáforo > sin control > ceda/entrada de glorieta > stop), **el giro a la izquierda cede**, y **regla de la derecha**.
3. **Semáforos de tiempo fijo** con ámbar y todo-rojo; **el validador exige que las fases no tengan movimientos en conflicto a la vez en verde** (salvo giros marcados `permissive`, que ceden) ni vehículos y peatones sobre el mismo paso.
4. **`RuleEngine` emite OBSERVACIONES con evidencia, no categorías DGT** (leve/deficiente/eliminatoria): la gravedad es del evaluador (Fase 5). Es sin estado de red y con estado por vehículo. Acepta la **intención de ruta** de otros vehículos; sin ella es conservador.
5. **Validación única** (`validateRoadData`): se ejecuta en el pipeline (`npm run roads:validate`) y en las pruebas con el mismo código.

## Opciones
| Opción | Evaluación |
|---|---|
| **Conexiones y conflictos explícitos (elegida)** | Hace barato y verificable el ceda/prioridad; el coste es calcularlos al cargar (O(n²) por bbox; 44 conflictos en la red de prueba) |
| Reglas por señales y geometría en tiempo de ejecución | Frágil y cada consumidor reinterpretaría las reglas |
| Motor de reglas que clasifica faltas | Acopla Fase 3 a los criterios DGT, que cambian |

## Hallazgos de la implementación
- **Intención:** sin saber a dónde va el otro vehículo, quien está en un carril compartido cuenta como amenaza para *todos* los movimientos que salen de él (un «recto» contaba como si girase). Se añadió `intent` (ids de la ruta) y el criterio conservador queda como valor por defecto.
- **Regla de la derecha y giro a la izquierda coinciden** en la geometría real de las T de la red; una prueba con etiquetas intercambiadas aísla la regla del giro.
- **Cruces de peatones:** hay que comprobarlos también contra el carril de aproximación y el de salida, no solo contra la curva interna del cruce.
- **Mutaciones:** 20 de 20 detectadas tras cerrar cinco huecos de pruebas (conflicto entre movimientos tapado por el de peatones, huérfano solo por falta de entrada, desempate por rumbo, parada previa a la línea, regla del giro).

## Compromisos y límites
Solo datos **sintéticos**; los planes semafóricos reales son desconocidos (G-12); sin ámbar con distancia de frenado (cruzar en ámbar nunca es falta); el límite de una señal R-301 no cruza a otra arista (🟡 hipótesis); faltan adelantamientos, cambios de carril, distancias de seguridad y estacionamiento; **catálogo de señales: R-1, R-2, R-301, R-402 y S-13 verificados; S-30/S-31 ambiguos tras la reforma de 2025**. Detalle en `docs/modules/rule-engine.md`.

## Consecuencias
Fácil: el tráfico (Fase 4) y el evaluador (Fase 5) consumen el mismo motor y los mismos conflictos. Difícil: el pipeline real tendrá que producir conexiones con control y planes semafóricos (los dos datos más difíciles de obtener).

## Acciones
[x] Formato, red, semáforos, validador, `RuleEngine`, rutas, pueblo de pruebas y 70 pruebas · [x] Integración en `#/lab` · [ ] Contrastar S-30/S-31 y las reglas de prioridad con el BOE · [ ] Pipeline S2/S5 con datos reales · [ ] Planes semafóricos reales (G-12) · [ ] Ámbar con distancia de frenado
