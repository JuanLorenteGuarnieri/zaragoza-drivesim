# ADR-0015 · Evaluador de conducción (Fase 5)

**Estado:** Aceptado · **Fecha:** 18/12/2026 · **Ampliado por ADR-0016 (20/12/2026): la tabla pasó de 40 a 322 faltas; las cifras de 14 confirmadas / 26 provisionales de este ADR son las del primer corte** · **Relacionado:** ADR-0008 (reglas DGT como datos), ADR-0012/0013 (RuleEngine), ADR-0014 (tráfico), `docs/modules/dgt-evaluator.md`

## Contexto
El `RuleEngine` emite observaciones con evidencia pero no decide gravedad. La Fase 5 debe convertirlas en incidencias DGT (E/D/L), aplicar el baremo y producir un informe local, sin presentarlo como certificación. El PDF oficial pierde las columnas E/D/L al extraer el texto, y el proyecto prohíbe inferirlas (CLAUDE.md).

## Decisión
1. **`Evaluator` puro** (`src/sim-core/evaluator/`): consume una `EvaluationFrame` por fotograma (estado del coche, vía, mirada, eventos del `RuleEngine`, del tren motriz y de colisiones, otros vehículos cercanos). Sin reloj propio, sin DOM, determinista; reproducible con trazas.
2. **Tabla de reglas con dos estados de confianza**: `confirmed` (clasificación del documento oficial, `dgt-evaluator.md` §3: 14 reglas) y `provisional` (hipótesis del proyecto; 26 reglas). Las provisionales **no se ocultan**: el informe marca cada incidencia, cuenta cuántas son y calcula **dos veredictos** (todas las incidencias = estimación; solo las confirmadas). Las provisionales usan la clave de **grupo** cuando la subclave no consta en el documento (`keyLevel: 'group'`).
3. **Fuente de la tabla = código** (`dgt-2026-12.ts`), JSON emitido (`npm run rules:emit`) y una prueba que exige que coincidan (mismo patrón que los datos viales). Se aparta de ADR-0008 solo en esto: la «fuente» editable es el `.ts` tipado, no el JSON; la auditoría sigue pudiendo leer el JSON.
4. **Una incidencia por conducta, no por fotograma**: las repeticiones de la misma familia (y discriminador: paso, movimiento, otro vehículo) dentro de `mergeSeconds` se **fusionan** y la gravedad **escala** a la máxima. Excepción confirmada en el documento: el calado cuenta **una L por cada calado** (`mergeSeconds: 0`).
5. **Niveles de observabilidad A/B/C**: A por estado; B heurísticos (evasiva ajena 15.1.2, pérdida de dominio 15.1.4); C instrumentada: **observación** con la mirada (`lookYawDeg`). Sin mirada o sin dato del intermitente la regla **no se evalúa** y el informe lo dice (`notEvaluated`).
6. **Exhaustividad comprobada por el compilador**: el `switch` sobre `RuleEventType` termina en `never`; un evento nuevo del motor no compila sin regla. Una regla ausente de la tabla **lanza** (no falla en silencio).
7. **Informe**: `ExamReport` (JSON, versión de criterios, fuente parcial, E/D/L, disparador del baremo, incidencias con evidencias, resumen por clave, trayectoria, recomendaciones, qué no se evalúa, aviso) y HTML imprimible autocontenido (`src/report/`), con todo el texto variable escapado. Aviso no oficial en UI e informe.
8. **Contacto jugador–vehículo** (`world/vehicle-contact.ts`): solapamiento de cajas orientadas, solo detección (sin respuesta física) para poder calificar el accidente 15.1.1 con la IA.

## Opciones descartadas
- Extraer E/D/L del PDF automáticamente: clasificaciones erróneas por columnas aplanadas.
- Ocultar las reglas provisionales o no puntuarlas: el informe sería inútil; se prefiere puntuar y avisar con doble veredicto.
- Una incidencia por evento del motor: un exceso sostenido sumaría decenas de faltas.

## Evidencia
- 75 pruebas del evaluador (baremo, tabla, trazas sobre el `RuleEngine` real, 29/29 tipos de evento, heurísticos, observación, informe) + 8 del informe + 14 de integración en el laboratorio.
- **25 de 25 mutaciones deliberadas detectadas** (`npm run evaluator:mutate`; la primera pasada detectó 22 de 25 y se añadieron pruebas de los límites estrictos 20/30 km/h y se corrigió el fragmento del bordillo).

## Compromisos y límites (🟡 = hipótesis)
- **S-12 abierto**: la transcripción de la tabla es **parcial**. `source.sha256` y `retrievedAt` son `null`: el PDF no se ha descargado. `source.url` es la página de la DGT (existe); una búsqueda del 18/12/2026 devolvió una copia con fecha 10/02/2022, así que **la versión «diciembre de 2026» no está verificada por mí**.
- STOP: el documento da «primera detención omitida → L (11.5.2)»; se aplica a «no se detuvo en la línea». La «segunda detención» (E, 11.4) no tiene detector; revisar con el PDF.
- Bordillo: sin resolución por rueda real (se decide por la posición del contacto respecto al centro de gravedad) ni distinción de bordillo rebajado.
- Todos los umbrales de heurísticos y de observación son 🟡. La cámara de cabeza del laboratorio son las teclas J/L (50°); el ángulo real de espejos llega con el render 3D.
- No se evalúa: comprobaciones previas, intervención del profesor, indicaciones del examinador, agentes, luces, velocidad adaptada (4.4), conducción eficiente, cambio de sentido y maniobras de marcha atrás.
- La **concordancia ≥ 85 % en revisión humana** (criterio de la Fase 5) **no está medida**: requiere trazas reales grabadas y un revisor.
- No hay persistencia en IndexedDB todavía (Fase 6): el informe se abre/descarga.

## Acciones
[ ] S-12: contrastar cada fila `provisional` con el PDF, fijar subclave y gravedad, calcular `sha256`/`retrievedAt` · [ ] Revisión humana de incidencias A con trazas reales · [ ] Calibrar umbrales 🟡 con conducción real · [ ] Persistir informes (Fase 6).
