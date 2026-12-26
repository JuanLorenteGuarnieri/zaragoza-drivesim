# ADR-0016 · Catálogo completo de faltas desde la guía de terceros y cobertura medida

**Estado:** Aceptado · **Fecha:** 20/12/2026 · **Amplía:** ADR-0015 · **Relacionado:** ADR-0008 (S-12)

## Contexto
El evaluador de la Fase 5 solo tenía 14 clasificaciones confirmadas y 26 hipótesis propias (S-12). Se pidió completar los criterios con la guía https://misfaltasdeconducir.com/guia-fallos y hacerlos detectables.

## Decisión
1. **Fuente.** Se extrajeron de la guía las **82 claves y 322 faltas individuales** (cada clave tiene su página con la lista por gravedad). Extracción en `data/rules/dgt/guia-fallos-extraccion.txt` (textos resumidos; las aclaraciones de la guía van tras `@`). Los recuentos por clave y gravedad se contrastaron con el índice de la guía en una muestra de claves (`table.test.ts`) y el catálogo del código se comprueba contra la extracción (`rules-data.test.ts`). Solo se usan las **listas de faltas**; el texto divulgativo de la guía (FAQ, consejos) tiene incoherencias (p. ej. «tres deficientes suspenden», o decir que subir al bordillo es leve) y se ignora.
2. **No es el documento oficial.** La guía es de un tercero y dice basarse en el documento de la DGT de **septiembre de 2019**; el proyecto cita el de **diciembre de 2026**, que no se ha descargado ni comparado. Por eso cada falta lleva `status`: **`confirmed`** (13 filas que coinciden con las clasificaciones del documento oficial del proyecto, §3) o **`guide`** (las otras 309). El informe muestra dos veredictos (todas las faltas / solo las confirmadas), la etiqueta «guía 2019» en cada incidencia y el aviso de que no es un examen oficial. **S-12 sigue abierto**: falta contrastar contra el PDF, rellenar `sha256` y confirmar la versión.
3. **Cobertura medida, no declarada.** Cada falta tiene `coverage`: `detected` (existe un escenario golden que la produce), `event-driven` (la califica el evaluador; el evento llega del examinador virtual o de los agentes, Fase 6), `not-applicable` (moto, camión, autobús, conjuntos) o `unsupported` (con el motivo). `catalog-golden.test.ts` exige un golden por **cada** falta `detected`/`event-driven` (y ninguno de más), y casos negativos contra falsos positivos. `docs/modules/dgt-fault-coverage.md` se genera con `npm run rules:coverage`.
4. **Detectores** (`src/sim-core/evaluator/detect-*.ts`, contrato `Detector`): eventos del `RuleEngine` (los 29 tipos, ahora con las gravedades de la guía), mandos de la sección 13 (embrague, freno, acelerador, marchas, dirección, calado según su causa), contexto (observación, incorporación, intermitentes de giro, conducción lenta, paradas sin causa, espera ante el verde, marcha atrás, puerta, velocidad en giros), instalación (cinturón, espejos, puerta), entorno y accesorios (luces, antiniebla, emergencia, limpiaparabrisas, desempañado, claxon) y el canal del examinador. Todos los umbrales son 🟡 (ver `EVALUATOR_THRESHOLDS`).
5. **Entradas nuevas del evaluador**, todas opcionales (si faltan, esa familia de reglas no se evalúa y el informe lo dice): `throttle/steer/yawRate/longSpeed`, `installation`, `environment`, `equipment`, `shifts`, `examiner`. El laboratorio las alimenta (teclas U/G/V/Y/T/H/B/O/M, selector de entorno, rechazo de cambios por falta de embrague).

## Diferencias entre mis hipótesis anteriores y la guía (corregidas)
| Tema | Antes (hipótesis) | Ahora (guía) |
|---|---|---|
| Distancia de seguridad | L (< 1 s) y D (< 0,5 s) | solo **D** («notablemente próximo»); la L de la guía es de túneles |
| Observación (5.1, 7.1, 3.1, 8.1, 9.1) | D | **L** (la D de 5.1 es reducir la velocidad sin observar) |
| Ceda el paso / obligación / carril bus | D | **E** (11.4, 11.5.3) |
| Calado | 13.1.2 | no está en 13.1.2: 13.1.5 (marcha), 13.2.1 (frenar), 13.2.2 (arrancar), 13.1.6 (freno de mano; sucesivos = D). Misma gravedad (L). El documento oficial del proyecto (§3) dice 13.1.2: **discrepancia sin resolver** |
| Cambio de carril sin hueco | D | **E** (5.3) |
| Ámbar fijo, rojo, peatones, glorieta, STOP (primera detención L / segunda E) | — | coinciden con el documento oficial |

## Cobertura (20/12/2026)
**120 detectadas + 8 por eventos del examinador, de las 296 faltas que aplican al B (41 %); 168 sin soportar** (26 no aplican). Lo que falta necesita modelos que el simulador no tiene: adelantamiento completo y ser adelantado (6.x), estacionamiento en batería y cambio de sentido como maniobras (8.x, 9.x), carriles interurbanos, túneles y carriles reversibles (4.1), señalización variable y barreras (11.2), semáforos especiales (11.3), cebreados y cuadrículas (11.5.x), cesiones a vehículos, ciclistas y peatones con prioridad en cruces (7.5, 4.6), posición de manos (13.1.7), confusión de pedales, y vehículos prioritarios. Cada falta indica su motivo.

## Evidencia
- 634 pruebas (antes 484): 138 en `catalog-golden.test.ts` (un golden por falta + 7 negativos), 14 en `table.test.ts`, integración del laboratorio.
- **40 de 40 mutaciones deliberadas detectadas** (`npm run evaluator:mutate`); la primera pasada detectó 36: tres detectores devolvían el mismo resultado al invertir el umbral (frenada brusca, retroceso, marcha atrás) y se añadieron los casos negativos que faltaban.

## Límites
- Gravedades de la guía de terceros, **no verificadas**; versión 2019 frente a la oficial de 2026. «Detectada» = golden sintético, no validación con conducción real ni concordancia con examinadores (criterio de la Fase 5 sin medir).
- Faltas con matices «obstaculizando / sin obstaculizar» se aproximan con la presencia de otro vehículo detrás a < 12–15 m.
- El examinador virtual, los agentes y la cámara de cabeza reales no existen aún: sus faltas se prueban con eventos sintéticos.

## Acciones
[ ] S-12: contrastar con el PDF oficial y resolver la discrepancia del calado · [ ] Reducir las 168 faltas sin soportar (modelos de maniobra) · [ ] Revisión humana con trazas reales · [ ] Calibrar umbrales 🟡.
