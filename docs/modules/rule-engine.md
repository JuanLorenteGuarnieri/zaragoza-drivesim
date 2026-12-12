# RuleEngine v1 (`src/sim-core/road/rules.ts`)

**Decisión:** ADR-0012. **Estado:** implementado y probado en Node (28 pruebas de escenarios) sobre la red sintética. Lo usan `#/lab` (modo pueblo) y lo usarán el tráfico (Fase 4) y el evaluador DGT (Fase 5).

## Qué hace
Observa el movimiento de uno o varios vehículos (`update(id, t, {x, y, psi, speed, intent?})`) y devuelve el **contexto** y los **eventos** de ese instante. Un evento (`RuleEvent`) lleva tipo, instante, posición, carril, movimiento y **evidencia observable**. **No decide la gravedad** (leve/deficiente/eliminatoria): eso es del evaluador.

| Evento | Se emite cuando | Evidencia |
|---|---|---|
| `SPEED_EXCESS` | exceso ≥ 5 km/h sostenido 1 s; vuelve a emitir al subir de nivel (≥ 5, 10, 20, 30 km/h) y se rearma al bajar a +2 km/h | límite, velocidad, exceso, nivel, zona 30 |
| `RED_LIGHT` | se cruza la línea de detención con el grupo del movimiento en rojo (incluye el todo-rojo) | grupo, color, velocidad |
| `STOP_NOT_STOPPED` | se cruza la línea de un STOP sin haber bajado de 0,5 m/s en los 20 m previos | velocidad mínima, velocidad en la línea |
| `YIELD_FAILED` | al entrar en un movimiento que debe ceder, otro vehículo con prioridad llega al conflicto en < 4 s (o lo acaba de pasar hace < 3 m) | otro vehículo, tipo de conflicto, TTC, velocidad |
| `WRONG_WAY` / `ROUNDABOUT_WRONG_WAY` | rumbo opuesto al carril (> 126°) a > 1,5 m/s durante 0,7 s | diferencia de rumbo, velocidad |
| `PEDESTRIAN_PRIORITY` | el vehículo en marcha entra a ≤ 1,5 m de un paso con un peatón encima (una vez por paso y 5 s) | paso, peatón, velocidad, distancia |

El **contexto** (`RoadContext`) da carril/movimiento, límite en vigor, zona 30, si está en el anillo y el **próximo control** con su distancia a la línea de detención y el color del semáforo: lo que necesita el HUD y la IA.

## Decisiones de diseño
- **Límite:** el del último R-301 pasado en el carril; si no hay, el de la arista (30 en zona 30). Se arrastra dentro de la arista y **se reinicia al cambiar de arista** (🟡 hipótesis a contrastar con el reglamento).
- **Cruce de la línea:** al cruzarla se guarda lo observado (velocidad mínima, color de los grupos); se resuelve cuando el vehículo se localiza en el movimiento elegido (o en el carril de destino si salta el cruce).
- **Ceda/prioridad:** usa los conflictos y `mustYield` de la red. Con **`intent`** (ids de los movimientos que el otro va a seguir) solo cuentan esos; sin él, el criterio es **conservador**: un vehículo en un carril cuenta para todos los movimientos que salen de él.
- **Determinista y sin reloj propio:** el tiempo lo da el llamante (el reloj de la simulación).

## Qué NO hace todavía
Ámbar con distancia de frenado (cruzar en ámbar nunca es falta), adelantamientos, cambios de carril, distancia de seguridad, estacionamiento y paradas, ceda a ciclistas, señales fuera del catálogo v1, direcciones obligatorias/prohibidas, carriles bus/bici. El ceda y los peatones solo se pueden evaluar con otros actores registrados (en `#/lab` no hay ninguno: allí solo se ven velocidad, semáforo, STOP y sentido contrario).

## Escenarios probados (`rules.test.ts`)
Velocidad (niveles, rearme, exceso breve, zona 30), semáforo (verde/ámbar/rojo/todo-rojo, parar y arrancar en verde o en rojo, otro eje), STOP (sin parar, parada completa, umbral 0,5 m/s, parada previa a la línea y avance lento, el ceda no exige parar), ceda (TTC 2 s y 12 s, vehículo que ya pasó, vehículo olvidado), giro a la izquierda con verde, recto frente a giro, intención conocida frente a conservador, glorieta (anillo ocupado, vacío, lejano; sentido contrario), peatones, contexto del HUD y determinismo.
