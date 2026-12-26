# Auditoría de la Fase 3 — reglas de circulación (12/12/2026) y cierre con la Fase 3b

**Alcance:** contrastar `src/sim-core/road/` con la lista de reglas del §9 de la especificación y con la observabilidad del evaluador (`dgt-evaluator.md`).

## Resultado de la auditoría (antes de la 3b)
Lo implementado funcionaba y estaba bien probado (typecheck limpio, 269 pruebas en verde), pero **no estaban implementadas todas las reglas**, como ya declaraban `rules.ts`, `rule-engine.md` y el ADR-0012. Todo se había verificado solo sobre la red sintética (30 carriles, uno por sentido, solo marcas de línea de detención y pasos de peatones, 7 códigos de señal). El motor no leía líneas continuas/discontinuas, flechas, carriles bus/bici/aparcamiento ni sentido único.

### Corrección de un ejemplo de la auditoría
La primera versión de este informe afirmaba que cruzar la línea en ámbar a 15 km/h «con espacio de sobra para parar» no generaba evento. **El ejemplo estaba mal elegido:** la sonda cruzaba la línea 0,3 s después de empezar el ámbar, a ~1,2 m de ella, y a esa velocidad y distancia no se podía parar, así que no era una falta. El hueco real (el motor no tenía **ninguna** lógica de ámbar: nunca era falta cruzar en ámbar) era cierto, pero el ejemplo no lo demostraba. Hoy ese caso está como prueba negativa (`rules-3b.test.ts`) y el caso positivo (30 km/h, 22 m al empezar el ámbar, se necesitaban 19,7 m) emite `AMBER_RUN`.

## Estado tras la Fase 3b (ADR-0013)
| Regla (§9) | Antes | Ahora |
|---|---|---|
| Límites de velocidad | Parcial | + fin de limitación (R-500/R-501). Reinicio del límite al cambiar de arista sigue siendo 🟡 |
| Semáforos | Parcial (sin ámbar) | **Ámbar con distancia de frenado** 🟡 y **ámbar intermitente** con control de respaldo. Siguen sin hacerse: semáforos actuados y de ciclistas |
| Señales | 7 códigos | + prohibición de entrada, giros prohibidos, adelantamiento, parada/estacionamiento, direcciones obligatorias, fines. **Numeración anterior a la reforma de 2025 🟡** |
| Intersecciones y prioridades | Implementado (sintético) | + intersección bloqueada, intermitentes en giros, flechas de carril |
| Rotondas | Parcial | + intermitente al salir. Siguen sin hacerse las glorietas multicarril |
| Incorporaciones | Mínimo | Probada con un carril que acaba (ceda); etiquetada `cross` en vez de `merge` (limitación conocida) |
| Prioridad peatonal | Parcial | + peatón que espera, ciclista en el paso |
| Adelantamientos | ✘ | ✔ señal, línea continua, intersección, paso de peatones, tráfico de frente |
| Cambios de carril | ✘ | ✔ intermitente con antelación, hueco, línea continua |
| Paradas / estacionamiento | ✘ | ✔ paso, R-307/R-308, parada de bus, carril de circulación, posición en el aparcamiento |
| Posición en el carril / línea central | ✘ | ✔ |
| Distancia de seguridad | ✘ | ✔ solo mismo carril |
| Carriles reservados | ✘ | ✔ bus y bici |

## Qué NO se puede afirmar
- **No están «absolutamente todas» las reglas de circulación.** Esa meta no es verificable: el Reglamento General de Circulación y su catálogo de señales son mucho más amplios que el §9 de la especificación. La lista de lo que sigue sin hacerse está en `docs/modules/rule-engine.md` («Qué NO hace todavía»).
- **Los umbrales y la numeración de señales son hipótesis 🟡**, no transcripción del reglamento ni de los criterios DGT. Ninguno se ha contrastado con el BOE consolidado ni con S-12.
- **Todo se ha probado sobre redes sintéticas.** Con datos reales de Zaragoza (inexistentes todavía) habrá que recalibrar.
- La comprobación por mutación (20 de 20 detectadas) demuestra que las pruebas detectan roturas de los detectores, no que los detectores reflejen fielmente la norma.
