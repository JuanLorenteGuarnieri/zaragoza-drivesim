# ADR-0014 · Tráfico autónomo y peatones (Fase 4)

**Estado:** Aceptado · **Fecha:** 13/12/2026 · **Relacionado:** ADR-0012 (red y reglas), ADR-0013 (reglas de carril y señalización), `docs/modules/traffic-pedestrians.md`

## Contexto
La Fase 3/3b dejó una red viaria con reglas observables (`RuleEngine`). La Fase 4 debe dar vida al mundo: vehículos autónomos y peatones que **obedezcan esas mismas reglas**, sean reproducibles, escalen a ≥ 200 agentes dentro de un presupuesto de CPU y se degraden de forma controlada. El criterio de aceptación que pesa más es el tercero: *ninguna infracción de la IA detectada por el evaluador*.

## Decisión
1. **Agentes 1-D sobre segmentos** (`traffic/traffic.ts`): cada vehículo avanza por un carril o un movimiento (`Seg`); la pose 2-D se deriva de la geometría. Objetos con campos numéricos monomórficos, no SoA: con 200 agentes no es el cuello de botella (medido: ≈ 0,3–0,4 ms/paso) y simplifica el código; los datos salen en `Float32Array` planos (`writeAgents`/`writePedestrians`). Si el perfilado en navegador lo exige se pasará a SoA.
2. **Dinámica**: IDM (`idm.ts`) con conductores heterogéneos (factor de velocidad ≤ 1,0 para no generar exceso de velocidad; T ∈ [1,3; 1,7] s) y MOBIL (`mobil.ts`) para cambios de carril, con sesgo a la derecha. Frenada máxima 6,5 m/s².
3. **El evaluador es el oráculo**: la IA aplica las reglas con los mismos criterios que el `RuleEngine` y las pruebas pasan a cada agente por un `RuleEngine` (a 10 Hz) y por un detector de solapamientos de cuerpos (SAT). No hay una segunda definición de «infracción».
4. **Reserva de conflictos («claims»)**: antes de entrar en un movimiento el agente lo reserva; nadie entra en uno que entra en conflicto con otro reservado. Quien cede reserva tarde y despacio; quien tiene prioridad, también tarde (reservar pronto encadena reservas y deja sin hueco a la calle secundaria). Las reservas son **revocables** antes de cruzar la línea: en semáforos (si pasa a ámbar y no se puede cruzar), si se está parado > 3 s, o si quien cede encuentra a un vehículo con prioridad físicamente junto al conflicto.
5. **Cesión por tiempo propio, no por horizonte fijo**: se cede si el otro llega al conflicto antes de que *yo* lo haya despejado (mi tiempo calculado con mi velocidad y aceleración, más un margen de 2 s que la paciencia reduce hasta 1 s), suponiendo que el otro puede acelerar un 15 %. Un vehículo parado > 2 s no cuenta como «aproximándose».
6. **Ámbar con el criterio de `AMBER_RUN`** (distancia del centro a la línea ≥ v·1 s + v²/(2·3,05)), decidido una sola vez, y además solo se cruza si se llega antes del rojo (zona dilema: se frena). La decisión de cruzar es **vinculante**: nada la anula después (ni salida bloqueada ni límite de velocidad de giro).
7. **No entrar si no se puede salir**: hueco en la calle de salida (encadenando tramos cortos, p. ej. los 8 m de un tramo `pass` de glorieta), sin cola formándose junto a su inicio, sin peatones en los pasos de la salida; capacidad máxima del anillo (3 vehículos); y no detenerse sobre un paso de peatones si no cabe tras él.
8. **Cortesía** con quien lleva > 25 s parado en la línea, deteniéndose a ≥ 7 m del conflicto (pegado a la línea su propio cuerpo bloquearía al otro).
9. **Peatones** (`pedestrians.ts`) sobre un grafo peatonal del pipeline (`RoadData.pedestrianGraph`, validado: referencias, extremos de pasos y conectividad). Un peatón que espera **reclama** el paso (`entitled`) solo si puede cruzar de verdad (fase peatonal en verde con tiempo suficiente y ningún vehículo comprometido); mientras no, ni obliga al tráfico a parar ni se comunica al evaluador. Un vehículo ocupa un paso hasta que su cola lo despeja.
10. **Mundo** (`world.ts`): pasos fijos (tráfico 20 Hz, peatones 10 Hz) independientes del dt del llamante; **gobernador** (`governor.ts`) con 5 niveles de degradación (peatones → tráfico → cambios de carril → radio de detalle), histéresis y enfriamiento; nivel de detalle por distancia a un foco (L0 completo, más allá se elimina y se genera en un anillo exterior).
11. **El jugador es un vehículo externo** (`setExternal`): se sitúa en la red y la IA lo respeta como líder y como conflicto potencial (intención desconocida → conservador).
12. **Cambios aditivos en el motor de reglas**: un peatón que espera ante un semáforo peatonal que no está en verde no genera `PEDESTRIAN_WAITING`.

## Defectos encontrados al construirla (todos corregidos; el evaluador y la detección de choques los destaparon)
| Síntoma | Causa | Corrección |
|---|---|---|
| Entradas forzadas y choques | la reserva se liberaba en el siguiente tick (la condición «cola fuera» también se cumplía en la aproximación) | marcar cuándo se ha recorrido el movimiento (`trail`) |
| Cruce en rojo tras decidir «cruzo en ámbar» | otra regla (salida bloqueada; límite de velocidad de giro) lo frenaba después | la decisión es vinculante |
| Cruce en rojo en la zona dilema | el criterio de AMBER_RUN no garantiza llegar antes del rojo (ámbar de 3 s) | además se exige llegar antes del fin del ámbar |
| Bloqueo de la glorieta | tramos de 8 m < coche + margen: «salida libre» nunca se cumplía | encadenar el espacio libre del tramo siguiente |
| Choques en la glorieta | entrada y salida de un ramal a 3,2 m de arco (geometría sintética) | isleta de 4 m (la geometría, no la IA) |
| `YIELD_FAILED` en la glorieta | agentes dentro de movimientos y a 2–3 movimientos de distancia invisibles; horizonte fijo de 6 s | índice de aproximación con distancias y movimientos posibles; tiempo propio |
| Espera de 2 vehículos con la reserva cruzada | quien cedía mantenía su reserva y bloqueaba al prioritario | quien cede suelta la reserva |
| Inanición en calles con STOP | reservas tempranas encadenadas; vehículos parados contados como «llegando»; pelotones | reserva tardía; ignorar parados; paciencia; cortesía a distancia |
| Faltas de prioridad peatonal | el peatón empezaba a cruzar con el coche aún encima del paso (cola dentro) | el vehículo es amenaza hasta que su cola despeja el paso |
| Cortesía que bloqueaba | el que cedía se paraba pegado a la línea | detenerse a 7 m |

## Resultados medidos (todo en Node, malla SINTÉTICA de 30 cruces, 150 carriles, 87 pasos)
- **Coste**: 200 vehículos ≈ 0,3–0,4 ms por paso; 200 vehículos + 100 peatones ≈ 0,75–0,85 ms (presupuesto 🟡: ≤ 3 ms tráfico + ≤ 1 ms peatones). **No medido en un navegador ni en un worker** (S-08/S-09 siguen pendientes).
- **Prueba de aceptación en CI** (semilla 11, 600 s, 200 vehículos + 100 peatones, evaluador sobre cada vehículo, solapamientos de cuerpos y atropellos): ver `acceptance.test.ts`.
- **Más allá de la semilla de CI** (mediciones durante el desarrollo; el código cambió entre ellas, por lo que NO son una campaña de la versión final): tras el último ajuste importante, el tráfico solo con semillas 3, 8 y 2 (600 s) dio 0 choques; la semilla 2 mostró una espera ≥ 120 s (`PARKED_PROHIBITED`). Con el mundo completo (300 s) las semillas 11, 3, 77 y 5 salieron sin choques, atropellos ni infracciones. Versiones anteriores mostraron, en 1 de cada 5–10 semillas, un contacto de pocos fotogramas en la glorieta o un agente parado 180 s. **Campaña de la versión final (18/12/2026, `npm run traffic:campaign`, 600 s, 200 vehículos + 100 peatones, 13 semillas: 3, 77, 5, 21, 8, 11, 42, 100, 1, 2, 4, 6, 9): 0 choques, 0 atropellos y 0 infracciones del evaluador en las 13; 12 limpias y 1 (semilla 9) con un vehículo eliminado tras 180 s parado en una cola de STOP de una calle secundaria (`deadlockRemovals: 1`; en esa semilla se vieron varias colas > 100 s).** El criterio «sin bloqueo» **no se cumple para todas las semillas**: es inanición por demanda en un STOP con tráfico principal denso, no un bloqueo mortal ni un choque, y queda como límite conocido (no se ha ajustado la paciencia de cesión para no reabrir el riesgo de choques en glorieta).
- Las esperas máximas observadas fueron de ≈ 90–160 s en calles con STOP con tráfico principal denso (demanda, no bloqueo mortal). El vigilante elimina a un agente tras 180 s parado (`deadlockRemovals`); la prueba exige que no haya ninguno.

## Compromisos y límites
- **Sintético**: ninguna prueba usa datos de Zaragoza; la malla es de un carril por sentido salvo en la avenida (solo ahí se ejercitan MOBIL, líneas y la incorporación).
- Solo turismos: sin autobuses, ciclistas, motos ni vehículos de emergencia como agentes.
- Los agentes **no adelantan por el carril contrario** ni invaden carriles reservados; no hacen cambio de sentido ni aparcan.
- 1-D: no hay cuerpo físico (L0 con Rapier); el contacto con el jugador se **detecta** (Fase 5, `vehicle-contact.ts`) pero no tiene respuesta física: el jugador atraviesa al otro vehículo, que sí frena ante él.
- Peatones: geometría de aceras en línea recta, sin ciclistas, grupos ni cruces indebidos; reacción al tráfico mínima (se detienen un instante si un vehículo se echa encima).
- 🟡 Todas las constantes (márgenes, horizontes, capacidad del anillo, cortesía, paciencia, presupuesto) son hipótesis a calibrar.
- **Entregable pendiente**: «tráfico y peatones instanciados en el render» — el render (Fase 1) no existe; las poses están disponibles en `writeAgents`/`writePedestrians`. El laboratorio `#/lab` no muestra todavía el tráfico.

## Opciones descartadas
- *Rapier para todos los agentes*: coste y complejidad sin beneficio hasta que haya render (ADR-0005).
- *Semáforos y reservas globales («intersection manager» centralizado)*: más fácil de hacer seguro, pero no reproduce el comportamiento que el evaluador juzga en el jugador.
- *Horizonte de cesión fijo*: demostró ser la causa de varios choques; se sustituyó por el tiempo propio.

## Acciones
- [ ] Ejecutar la campaña de semillas con la versión final y registrar la tasa.
- [ ] Medir S-08/S-09 en navegador (worker) y recalibrar el presupuesto.
- [ ] Instanciar agentes y peatones en el render y en `#/lab`.
- [ ] Agentes de otras clases (bus, ciclista, emergencia) y adelantamientos de la IA.
- [ ] Datos reales de carriles contiguos, marcas y grafo peatonal desde el pipeline.
