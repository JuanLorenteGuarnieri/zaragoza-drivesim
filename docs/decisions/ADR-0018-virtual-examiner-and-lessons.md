# ADR-0018 · Examinador virtual, rutas de examen y lecciones (Fase 6)

**Estado:** Aceptado · **Fecha:** 20/12/2026 · **Usa:** ADR-0015/0016 (evaluador), ADR-0017 (persistencia)

## Decisión
1. **Examinador virtual** (`src/exam/`): máquina de estados pura (`briefing → driving → finishing → done`) sin DOM ni voz. Da las indicaciones del recorrido (anuncio a ≤ 90 m, «ahora» a ≤ 30 m en los giros), detecta la desobediencia (el coche toma un movimiento distinto del indicado → evento `instruction-ignored`; el tercero es la eliminatoria 15.3 del evaluador y la ruta se rehace desde el carril nuevo), pide los mandos que faltan (luces, limpiaparabrisas, cinturón… a partir de las faltas leves, con 30 s de espera), **interviene** (evento 15.1.6) ante pérdida de dominio o maniobra evasiva ajena, y decide el final y su motivo: recorrido completado (solo con ≥ 25 min cumplidos; si el recorrido acaba antes, se **alarga**), falta eliminatoria (suspensión a los 3 s), abandono o tiempo máximo.
2. **Rutas** (`exam-route.ts`): generadas con semilla sobre la malla (sin cambios de sentido, sin tramos sin salida); tres oficiales de ≥ 25 min (`grid-a/b/c`) y una corta de 5 min que **no** cumple los 25 min y se marca así. Un detalle que costó un fallo: `Route.startOf(id)` devuelve la PRIMERA aparición; una ruta larga pasa varias veces por el mismo movimiento, así que los puntos de decisión usan el índice.
3. **Comprobaciones previas** (1.1): 8 preguntas formativas de cultura general del vehículo (no son las oficiales); fallar cualquiera anota UNA falta leve.
4. **Voz** (`speech.ts`): `speechSynthesis` detrás de una interfaz; elige voz `es-ES` → `es-*` → `es`; si no hay, no habla y la interfaz lo dice. **El texto se muestra siempre** (RN-06). Volumen y velocidad en las preferencias.
5. **Anfitrión común** (`ExamHost`): `LabSession` y el arnés de pruebas lo implementan, así que el mismo controlador se prueba en Node con el `RuleEngine` y el `Evaluator` reales y se usa en la UI. En el examen **no se ven las faltas en tiempo real** (solo al terminar); en las prácticas sí.
6. **Lecciones** (`src/practice/`): 8 lecciones con criterios MEDIBLES (arranques sin calar, cambios sin rascadas, paradas completas, arranque en pendiente del 8 %, STOP, semáforos en verde, glorieta, 60 s sin exceso de velocidad). El corredor mide métricas sobre fotogramas y vigila faltas del catálogo (una prueba comprueba que todas existen). La puntuación resta 3/10/25 por leve/deficiente/eliminatoria (máx. 3 repeticiones por falta).
7. **Evaluador fuera de la vía**: ahora existe siempre (sin `RuleEngine` en el llano) para que las lecciones de mandos tengan faltas medibles.
8. **Historial** (`src/history/`): estadísticas puras (tasa de aprobados sin contar abandonos, racha, faltas más frecuentes, evolución, lecciones). Puntuación orientativa de examen 100 − 40·E − 15·D − 5·L (no oficial).

## Evidencia (Node)
- Examen completo de **≥ 25 min con el `RuleEngine` y el `Evaluator` reales**: las tres rutas oficiales terminan por recorrido completado, APTO y sin incidencias; saltarse un rojo suspende la prueba (NO APTO); abandonar a los 2 min; alargar una ruta corta hasta el tiempo mínimo; guardar en IndexedDB, recuperar y volver a imprimir el informe.
- Controlador y lecciones sobre la **sesión real con física** (`LabSession`): preguntas falladas → 1.1 en el evaluador, abandono con informe, 6 cambios correctos superan «Cambios de marcha», un cambio rechazado rompe el criterio.
- Falsos positivos reales encontrados y corregidos por el examen completo: «no reanudar ante el verde» contaba el tiempo parado en rojo; «intermitente con excesiva antelación» contaba la espera en un semáforo; señalización dentro de glorietas.

## Límites (🟡, ver `docs/PENDING.md`)
- El conductor de las pruebas es un **robot cinemático sin tráfico ni peatones ni física**: demuestra que la tubería funciona y que un conductor prudente no recibe faltas, no que un humano lo consiga. Con tráfico real los resultados pueden diferir (no probado un examen de 25 min con IA y peatones).
- **No se ha probado en ningún navegador**: pintado, voz (S-13), teclas, apertura del informe, rendimiento del SVG con tráfico durante 25 min.
- Sin lección de estacionamiento ni estacionamiento en el examen: la red sintética no tiene plazas. Sin agentes de tráfico (11.1). El «final por falta eliminatoria» es una simplificación del examinador real.
- Las gravedades siguen siendo las de la guía de terceros (S-12).
