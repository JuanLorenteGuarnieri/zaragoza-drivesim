# RuleEngine (`src/sim-core/road/rules.ts` + `rules-ext.ts`)

**Decisiones:** ADR-0012 (Fase 3) y ADR-0013 (Fase 3b). **Estado:** implementado y probado en Node (28 pruebas de la Fase 3 + 54 de la 3b, 20 mutaciones de 20 detectadas en la 3b) sobre redes **sintéticas** (pueblo y avenida). Lo usan `#/lab` (modo pueblo) y lo usarán el tráfico (Fase 4) y el evaluador DGT (Fase 5).

## Qué hace
Observa el movimiento de uno o varios vehículos (`update(id, t, {x, y, psi, speed, intent?, indicator?, halfWidth?, length?, kind?})`) y devuelve el **contexto** y los **eventos** de ese instante. Un evento (`RuleEvent`) lleva tipo, instante, posición, carril, movimiento y **evidencia observable**. **No decide la gravedad** (leve/deficiente/eliminatoria): eso es del evaluador.

| Evento | Se emite cuando | Evidencia |
|---|---|---|
| `SPEED_EXCESS` | exceso ≥ 5 km/h sostenido 1 s; vuelve a emitir al subir de nivel (≥ 5, 10, 20, 30 km/h) y se rearma al bajar a +2 km/h | límite, velocidad, exceso, nivel, zona 30 |
| `RED_LIGHT` | se cruza la línea de detención con el grupo del movimiento en rojo (incluye el todo-rojo) | grupo, color, velocidad |
| `STOP_NOT_STOPPED` | se cruza la línea de un STOP sin haber bajado de 0,5 m/s en los 20 m previos | velocidad mínima, velocidad en la línea |
| `YIELD_FAILED` | al entrar en un movimiento que debe ceder, otro vehículo con prioridad llega al conflicto en < 4 s (o lo acaba de pasar hace < 3 m) | otro vehículo, tipo de conflicto, TTC, velocidad |
| `WRONG_WAY` / `ROUNDABOUT_WRONG_WAY` | rumbo opuesto al carril (> 126°) a > 1,5 m/s durante 0,7 s | diferencia de rumbo, velocidad |
| `PEDESTRIAN_PRIORITY` | el vehículo en marcha entra a ≤ 1,5 m de un paso con un peatón encima (una vez por paso y 5 s) | paso, peatón, velocidad, distancia |

### Fase 3b (`rules-ext.ts`, salvo donde se indica)
Los umbrales marcados 🟡 son hipótesis (`LANE_RULE_CONSTANTS`, `RULE_CONSTANTS`). Las señales se leen por su **efecto** (`catalog.ts`), no por su código.

| Evento | Se emite cuando | Evidencia |
|---|---|---|
| `AMBER_RUN` (`rules.ts`) | se cruza la línea en ámbar y, al empezar el ámbar, la distancia era ≥ `v·1 s + v²/(2·3,05)` 🟡 (se podía parar) | grupo, distancia y velocidad al empezar el ámbar, distancia de parada necesaria |
| *(ámbar intermitente)* | el plan es `flashing-amber`: no hay `RED_LIGHT` ni `AMBER_RUN`; rige `flashingControl` de cada movimiento (por defecto, ninguno → regla de la derecha; con `stop`, `STOP_NOT_STOPPED`) | — |
| `SOLID_LINE_CROSSED` | el cuerpo del vehículo pisa una línea continua ≥ 0,4 s, o la cruza | lado, mismo sentido, solape, duración |
| `LANE_KEEPING` | circula ≥ 3 s a caballo de una línea discontinua/sin marca, o ≥ 2 s sobre el bordillo; **no cuenta el tiempo invadiendo el carril contrario** | lado, línea, solape, duración |
| `LANE_CHANGE_NO_SIGNAL` | cambia de carril (o invade el contrario) sin el intermitente de ese lado puesto antes de empezar (+ 0,5 s) | lado, intermitente, antelación |
| `LANE_CHANGE_UNSAFE` | al cambiar, otro vehículo en el carril de destino a < 3 m o < 1 s (el que viene detrás es quien frena) | otro, delante/detrás, hueco, separación temporal |
| `OVERTAKE_FORBIDDEN` | adelanta (por la izquierda o por el contrario) a un vehículo más lento con señal de adelantamiento prohibido, línea continua, a < 30 m de una intersección o a < 20 m de un paso | motivos, objetivo, distancia |
| `OVERTAKE_ONCOMING` | adelanta por el carril contrario y un vehículo de frente llega antes de 8 s 🟡 | otro, distancia, cierre, segundos necesarios/disponibles |
| `OPPOSITE_LANE_INVASION` | invade el carril contrario sin vehículo más lento delante en 60 m | motivo, velocidad |
| `TAILGATING` | ≥ 3 s con separación temporal < 1 s (nivel 1) o < 0,5 s (nivel 2) 🟡 a ≥ 5 m/s; solo vehículos del mismo carril | otro, separación, hueco, velocidad, nivel |
| `INDICATOR_MISSING` | al entrar en un giro a izquierda/derecha/media vuelta, o en una **salida de glorieta**, sin el intermitente correcto puesto ≥ 1 s 🟡 (entrar en la glorieta no lo exige 🟡) | requerido, maniobra, tiempo puesto |
| `PROHIBITED_TURN` | entra en un movimiento prohibido por una señal del carril de aproximación (giro derecha/izquierda/media vuelta) | señal, maniobra |
| `MANDATORY_DIRECTION` | entra en un movimiento que no figura entre las direcciones obligatorias del carril | señales, maniobra, permitidas |
| `LANE_ARROW_VIOLATION` | entra en un movimiento que no permiten las flechas del carril | maniobra, permitidas |
| `PROHIBITED_ENTRY` | pasa por una señal de entrada prohibida (vehículos de emergencia, exentos) | señal, velocidad |
| `RESERVED_LANE_USE` | entra en un carril bus/bici sin ser bus/bici (emergencias, exentos 🟡: ordenanzas locales pueden permitir más) | tipo de carril, vehículo |
| `BLOCKING_INTERSECTION` | detenido ≥ 3 s dentro de un movimiento a ≤ 4 m de un punto de conflicto (los giros permisivos están exentos) | segundos, conflicto |
| `STOPPED_PROHIBITED` | detenido ≥ 3 s sobre un paso de peatones, en carril/parada de bus ajeno o tras R-307, sin estar en cola ni esperando un control | dónde, segundos |
| `PARKED_PROHIBITED` | detenido ≥ 120 s 🟡 tras R-308 o en un carril de circulación sin cola ni control | dónde, segundos |
| `PARKING_POSITION` | detenido en un carril de aparcamiento a > 0,5 m del bordillo o torcido > 10° 🟡 | holgura, ángulo |
| `PEDESTRIAN_WAITING` (`rules.ts`) | un peatón/ciclista con `state: 'waiting'` a ≤ 2,5 m del paso y el vehículo lo cruza en marcha | paso, peatón |
| `CYCLIST_PRIORITY` (`rules.ts`) | como `PEDESTRIAN_PRIORITY`, para un ciclista (`kind: 'cyclist'`) en el paso | paso, ciclista |
| `CYCLIST_CLEARANCE` | adelanta a un ciclista (con `psi` y `speed`) con < 1,5 m 🟡 libres, fuera de carril bici segregado | ciclista, holgura, velocidades |

El **contexto** (`RoadContext`) da carril/movimiento, límite en vigor, zona 30, si está en el anillo y el **próximo control** con su distancia a la línea de detención y el color del semáforo: lo que necesita el HUD y la IA.

## Decisiones de diseño
- **Carril propio (3b):** cada vehículo conserva el último carril con el que coincide su rumbo aunque `locate` lo sitúe en el contrario; así un adelantamiento no es «sentido contrario» (`WRONG_WAY` se suprime mientras invade siguiendo su rumbo).
- **Intermitentes opcionales (3b):** `indicator === undefined` = no observado → no se juzga nada de intermitentes; `null` = apagado.
- **Límite:** el del último R-301 pasado en el carril; si no hay, el de la arista (30 en zona 30). Se arrastra dentro de la arista y **se reinicia al cambiar de arista** (🟡 hipótesis a contrastar con el reglamento).
- **Cruce de la línea:** al cruzarla se guarda lo observado (velocidad mínima, color de los grupos); se resuelve cuando el vehículo se localiza en el movimiento elegido (o en el carril de destino si salta el cruce).
- **Ceda/prioridad:** usa los conflictos y `mustYield` de la red. Con **`intent`** (ids de los movimientos que el otro va a seguir) solo cuentan esos; sin él, el criterio es **conservador**: un vehículo en un carril cuenta para todos los movimientos que salen de él.
- **Determinista y sin reloj propio:** el tiempo lo da el llamante (el reloj de la simulación).

- **Peatón que espera ante un semáforo peatonal (Fase 4):** si la fase del paso no está en verde, `PEDESTRIAN_WAITING` no se emite (el peatón no tiene derecho a cruzar). El peatón que ya está cruzando sigue generando `PEDESTRIAN_PRIORITY` aunque cruce en rojo (el vehículo debe evitarlo igualmente).

## Qué NO hace todavía
- **No observables sin instrumentación adicional** (Fase 5): observación (espejos, ángulo muerto, mirada), uso de luces, claxon, cinturón, embrague y punto de fricción.
- **Condiciones y contexto:** velocidad adaptada a lluvia/curva/visibilidad, vehículos prioritarios y su prioridad, agentes de tráfico, señales circunstanciales y obras.
- **Glorietas multicarril** (selección de carril, salir desde el carril interior), semáforos actuados, semáforos de ciclistas y la **fase peatonal** como condición de prioridad.
- **Prioridad de ciclistas en giros** con carril bici recto; cambio de sentido fuera de cruces; marcha atrás y aparcamiento en batería (solo se evalúa la posición final).
- **Distancia de seguridad** entre vehículos de carriles distintos aunque vayan a coincidir (solo mismo carril).
- **Señales:** solo las 14 de la Fase 3b + las 7 de la v1 tienen efecto; el resto (peligro, informativas, otras prohibiciones) no producen eventos.
- **Datos reales:** todo se ha probado en redes sintéticas; con datos reales de Zaragoza habrá que revisar la numeración de señales (reforma 2025) y calibrar los umbrales 🟡.
- El ceda y los peatones solo se evalúan con otros actores registrados (en `#/lab` no hay ninguno).

## Escenarios probados (`rules.test.ts`)
Velocidad (niveles, rearme, exceso breve, zona 30), semáforo (verde/ámbar/rojo/todo-rojo, parar y arrancar en verde o en rojo, otro eje), STOP (sin parar, parada completa, umbral 0,5 m/s, parada previa a la línea y avance lento, el ceda no exige parar), ceda (TTC 2 s y 12 s, vehículo que ya pasó, vehículo olvidado), giro a la izquierda con verde, recto frente a giro, intención conocida frente a conservador, glorieta (anillo ocupado, vacío, lejano; sentido contrario), peatones, contexto del HUD y determinismo.

## Escenarios probados de la Fase 3b (`rules-3b.test.ts`)
Ámbar (se podía parar / no se podía / en rojo / el caso de la auditoría), ámbar intermitente (no cicla, informa ámbar, `flashingControl` = STOP), giros prohibidos (R-302/303/304), dirección obligatoria (R-400b), flechas, entrada prohibida (R-101, emergencias exentas), intermitentes (sin información, bien, ausente, contrario, tardío, recto, glorieta), cambio de carril (con/sin intermitente, hueco), línea central continua, calzada→bus, mantenimiento del carril (discontinua y bordillo), adelantamientos (legal, sin objetivo, R-305, línea continua, tráfico de frente, sin intermitente), distancia de seguridad (nivel 2, sin evento, nivel 1), incorporación, paradas (paso, R-307, R-308, carril de circulación, parada de bus, posición en el aparcamiento), carriles bus/bici, intersección bloqueada, peatón que espera, ciclista en el paso, separación a ciclistas y validación de datos.
