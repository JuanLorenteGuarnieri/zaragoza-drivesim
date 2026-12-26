# Red viaria, señales y semáforos (`src/sim-core/road/`)

**Decisiones:** ADR-0012 y ADR-0013. **Estado:** implementada y probada en Node (42 pruebas de red/semáforos/validación/rutas de la Fase 3, 20 mutaciones de 20; más las de la Fase 3b en `rules-3b.test.ts`) con redes **sintéticas** (pueblo y avenida). Datos reales: pendientes (Fase 1, pipeline S2/S5).

## Piezas
| Archivo | Qué hace |
|---|---|
| `types.ts` | Formato de datos v1 (`RoadData`): nodos, aristas, carriles, conexiones con control, señales, marcas, pasos de peatones, planes semafóricos; catálogo mínimo de señales |
| `geometry.ts` | `Polilínea` (posición, rumbo y proyección con signo por distancia), Bézier, arcos, intersección de segmentos |
| `network.ts` | `RoadNetwork`: índices por carril/conexión, rejilla espacial, `locate(x, y, psi)`, límite de velocidad en vigor, **conflictos**, prioridad (`mustYield`), pasos de peatones por movimiento |
| `signal.ts` | `SignalSystem`: semáforos de tiempo fijo (fases, ámbar, todo-rojo, desfase), `stateOf`, `timeToChange` |
| `validate.ts` | `validateRoadData`: errores y avisos de topología y coherencia |
| `route.ts` | `findRoute` (Dijkstra por longitud sobre carriles y movimientos) y `Route` (polilínea continua) |
| `catalog.ts` | **(3b)** Catálogo de señales como datos: `código → efecto`; el motor lee el efecto, no el código |
| `rules.ts` / `rules-ext.ts` / `rules-types.ts` | Motor de reglas: Fase 3 y detectores de la 3b (ver `rule-engine.md`) |
| `synthetic.ts` | `buildTestTown()`: el pueblo de pruebas (y el `Builder`, exportado) |
| `synthetic-avenue.ts` | **(3b)** `buildTestAvenue()`: avenida con 2 carriles por sentido, estrechamiento con incorporación, cruce con señales y flechas, carril de entrada prohibida y carriles bus/bici/aparcamiento |
| `testing.ts` | Soporte de pruebas (no se exporta) |

## Extensiones de la Fase 3b al formato (aditivas y opcionales)
- `LaneData.neighbors.{left,right} = { laneId, sameDirection }`: carril contiguo respecto al sentido de la marcha. Los del mismo sentido están al lado opuesto del otro (`A.right = B` ⇒ `B.left = A`); los del sentido contrario, al mismo lado (`A.left = O` ⇒ `O.left = A`). El validador exige la reciprocidad.
- `MarkingData`: `solid-line`/`dashed-line` con `laneId`, `side`, tramo `s`…`s1`; `arrow` con `maneuvers`; `bus-stop` con tramo. Una línea puede declararse en cualquiera de los dos carriles que separa.
- `ConnectionData.flashingControl`: control que rige si su semáforo parpadea. `SignalPlanData.mode: 'flashing-amber'`.
- Accesores de `RoadNetwork`: `neighbor`, `lineAt`, `arrowManeuvers`, `busStopAt`, `restrictionsAt` (adelantar/parar/estacionar en vigor en `s`, hasta señal de fin o fin de carril 🟡), `junctionRules` (giros prohibidos y direcciones obligatorias del carril de aproximación). `speedLimitKmh` también entiende R-500/R-501.
- **Limitación:** un carril que se incorpora a otro (movimientos que se tocan solo en su extremo) se etiqueta `cross`, no `merge`; el ceda funciona igual.

## Grafo peatonal (Fase 4)
`RoadData.pedestrianGraph` (opcional): `nodes` (esquinas de acera y extremos de pasos) y `links` bidireccionales de tipo `sidewalk` o `crossing` (este referencia su `CrossingData`; sus extremos deben coincidir con los de la geometría del paso). El validador comprueba ids únicos, referencias, extremos de los pasos (`PED_CROSSING_ENDS`) y avisa si el grafo no es conexo (`PED_DISCONNECTED`). `road/synthetic-grid.ts` lo genera para la malla de pruebas.

## Convenios
Marco local en metros (x este, y norte); el carril se define **en el sentido de la marcha**; `d` lateral **positivo a la izquierda**; circulación **por la derecha**. Una conexión sale del final de un carril y entra en el inicio de otro; su curva interna es una Bézier si no se da una propia. Una **línea de detención** es una marca `stop-line` con su `s` en el carril de aproximación (si falta, el final del carril).

## Conflictos y prioridad
- **Conflicto:** `cross` (las curvas se cortan) o `merge` (mismo carril de destino); los movimientos del mismo carril de origen divergen y no entran en conflicto.
- **Orden de resolución** de `mustYield(c)`: (1) jerarquía por control — `priority` 0 < semáforo 1 < sin control 2 < `yield`/`roundabout-entry`/giro permisivo 3 < `stop` 4; (2) el **giro a la izquierda cede**; (3) **regla de la derecha** (cede quien tiene al otro por su derecha).
- Un movimiento con semáforo en verde que no es permisivo no cede en `RuleEngine`.

## Semáforos
Un plan es una secuencia de fases; en cada una están en verde sus grupos; al final de cada fase hay `amberSeconds` de ámbar y `allRedSeconds` de todo-rojo. Los grupos de peatones van en las mismas fases. El validador comprueba que **dentro de una fase no hay dos movimientos en conflicto a la vez en verde** ni un vehículo y un peatón sobre el mismo paso, salvo giros `permissive`.

## Validación (`npm run roads:validate -- <fichero.json> | --town | --avenue`)
Errores: ids duplicados, referencias rotas (nodo, arista, carril, grupo), ancho o geometría inválidos, **carriles huérfanos** (sin entrada o sin salida y sin marcar como extremo), anillo de glorieta abierto, conexión que salta > 60 m o curva propia que no encaja, **señal sin carril** o fuera de él, R-301 sin valor, **fases en conflicto**, fase demasiado corta. Errores de la 3b: vecino inexistente (`REF_NEIGHBOR`) o no recíproco (`NEIGHBOR_ASYMMETRIC`), línea sin lado (`MARK_SIDE`), flecha sin movimientos (`MARK_ARROW`), marca sin carril (`MARK_LANE`) o fuera de él (`MARK_RANGE`). Avisos de la 3b: señal de giro prohibido sin ese movimiento (`SIGN_NOOP`), plan intermitente sin `flashingControl` (`FLASHING_NO_FALLBACK`). Avisos: control sin línea de detención, STOP/ceda sin su señal, código de señal fuera del catálogo, grupo semafórico sin uso. Sale con código 1 si hay errores.

## El pueblo de pruebas (`buildTestTown()`, `data/test/test-town.road.json`)
30 carriles, 40 movimientos, 44 conflictos, 16 señales. Calle Mayor (E–O) con una T con **ceda** (x = −100), un **paso de cebra** (x = −50), un cruce de 4 ramales con **semáforos y pasos de peatones** (x = 0; plan de 60 s: 30 + 3 + 2 s para el eje este–oeste y 20 + 3 + 2 s para el norte–sur), una T con **STOP** (x = 100) y una **glorieta** de 4 ramales (x = 250, radio 12 m, anillo antihorario). Zona 30 en el ramal sur del cruce semaforizado.

## Límites
- Los datos son sintéticos: **no prueban nada sobre Zaragoza**. El pipeline tendrá que producir conexiones con control y planes semafóricos (los datos más difíciles: R2, G-12).
- Sin carriles múltiples en el mismo sentido, adelantamientos, cambios de carril, carriles bus/bici con reglas propias ni aparcamientos.
- La curva interna de las entradas a la glorieta es una Bézier de 3 m con giro brusco: sirve para la lógica, no para conducir realista a través de ella.
- Códigos de señal: R-1, R-2, R-301, R-402 y S-13 verificados; **S-30/S-31 pendientes** (la reforma de 2025 los reorganiza).
