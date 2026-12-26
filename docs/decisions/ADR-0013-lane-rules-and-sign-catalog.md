# ADR-0013 · Reglas de carril, adelantamiento y señalización como datos (Fase 3b)

**Estado:** Aceptado · **Fecha:** 12/12/2026 · **Decisores:** proyecto · **Relacionado:** ADR-0008 (reglas DGT como datos), ADR-0012 (red y motor de reglas)

## Contexto
La auditoría de la Fase 3 (`docs/research/AUDIT_FASE3.md`) mostró que el motor cubría velocidad, semáforo en rojo, STOP, ceda, sentido contrario y peatón en el paso, pero **no** ámbar, líneas, mantenimiento del carril, cambios de carril, adelantamientos, distancia de seguridad, intermitentes, paradas/estacionamiento, carriles reservados, señales de prohibición/obligación ni flechas. Eso bloqueaba la Fase 4 (MOBIL, adelantamientos) y dejaba sin valor el criterio «la IA no comete infracciones detectables». Además, el catálogo de señales cambió con la reforma de 2025 (RD 465/2025).

## Decisión
1. **Datos aditivos, sin subir `schemaVersion`:** `LaneData.neighbors` (carril contiguo a izquierda/derecha, con `sameDirection`), `MarkingData.side/s1/maneuvers` y el tipo `bus-stop`, `ConnectionData.flashingControl`, `SignalPlanData.mode: 'flashing-amber'`. Todos son opcionales: los ficheros de la Fase 3 siguen siendo válidos y producen el mismo comportamiento (el JSON del pueblo no cambió).
2. **Catálogo de señales como datos (`road/catalog.ts`):** `código → efecto` (`no-turn`, `no-overtaking`, `mandatory`, `no-stopping`…). El motor lee el *efecto*, nunca el código. Si la reforma renumera una señal, se edita la tabla, no el motor.
3. **«Carril propio» por vehículo:** el detector mantiene el último carril en el que el rumbo coincide con la marcha, aunque `locate` lo asigne al carril contrario. Es lo que permite distinguir un **adelantamiento** de **circular en sentido contrario**; el motor suprime `WRONG_WAY` mientras el vehículo invade el carril contrario siguiendo su rumbo.
4. **Frontera física como clave:** el pisado de línea se registra por par de carriles contiguos, no por lado de carril, de modo que un cambio de carril no reinicia el episodio.
5. **Intermitentes y clase de vehículo son opcionales en `VehicleState`:** `indicator === undefined` significa «no observado» y desactiva esas reglas (el laboratorio actual no los envía); `null` es «apagado».
6. **El ámbar se juzga con la cinemática del instante en que empieza**, no con la del cruce: se guarda distancia y velocidad al empezar el ámbar de cada grupo y se compara con `v·t_reacción + v²/(2a)`.
7. **Los detectores nuevos viven en `rules-ext.ts` (`LaneRules`)**, invocados por `RuleEngine`; los tipos compartidos, en `rules-types.ts`.

## Compromisos y límites (🟡 = hipótesis a contrastar)
- 🟡 **Numeración de señales** R-100/101/302/303/304/305/307/308/400a-c/500/501/502: es la del catálogo **anterior** a 2025, verificada en fuentes secundarias (RACE, Madrid, catálogo general, Wikipedia) que **discrepan entre sí** en algunos números (Wikipedia en inglés desplaza R-302…R-306 respecto al catálogo general; se ha seguido este último, que coincide con RACE y con el Ayuntamiento de Madrid para R-307/R-308). **No se ha contrastado con el anexo I consolidado del BOE-A-2025-12199.** Las señales derogadas debían retirarse antes del 01/07/2026: antes de usar datos reales hay que revisar la tabla.
- 🟡 **Ámbar:** criterio ITE (1,0 s, 3,05 m/s²), no la norma. El RGC obliga a detenerse salvo peligro; este criterio es una aproximación.
- 🟡 **Umbrales** (`LANE_RULE_CONSTANTS`): antelación del intermitente (1 s), hueco de cambio de carril (3 m / 1 s), tiempo de adelantamiento (8 s), distancia de seguridad (1 s / 0,5 s durante 3 s), separación a ciclistas (1,5 m), parada→estacionamiento (120 s), holgura al bordillo (0,5 m / 10°). Son heurísticos de nivel B (`dgt-evaluator.md` §4): hay que calibrarlos con criterio DGT y trazas reales.
- **Limitación conocida de la red:** un carril que acaba e incorpora a otro (movimientos que se tocan solo en el extremo) se etiqueta `cross` y no `merge`. No afecta al ceda (ambos obligan a ceder); solo a la etiqueta de la evidencia. Se intentó corregir y rompía una prueba de la Fase 3 sin ganancia funcional, así que se dejó.
- Las reglas se han probado **solo sobre redes sintéticas**; no hay datos reales de carriles ni marcas.

## Opciones descartadas
- *Leer el código de la señal en el motor*: acopla el motor a una numeración que acaba de cambiar.
- *Deducir vecinos y líneas por geometría al cargar*: frágil con datos reales ruidosos; es mejor que el pipeline los declare y el validador los compruebe (`NEIGHBOR_ASYMMETRIC`, `MARK_*`).
- *Subir `schemaVersion` a 2*: innecesario mientras los cambios sean aditivos y opcionales.

## Consecuencias
- Fase 4: ya hay carriles múltiples con adyacencia y permiso de cambio por marca, base para MOBIL y adelantamientos; el tráfico debe enviar `indicator`, `length` y `kind`.
- Fase 5: el evaluador consume estos eventos y les asigna categoría; los umbrales 🟡 se convierten en reglas versionadas (ADR-0008).
- El HUD del laboratorio muestra los eventos nuevos con el texto común (`describeRuleEvent`).

## Acciones
- [ ] Contrastar la numeración de `catalog.ts` con el anexo I consolidado (BOE-A-2025-12199).
- [ ] Contrastar cada umbral 🟡 con el criterio DGT al transcribir S-12.
- [ ] Datos reales de carriles contiguos y marcas (pipeline S2/S5).
