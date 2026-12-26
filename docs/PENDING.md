# Pendientes y verificaciones abiertas

> Documento vivo. Lo que está aquí **no está hecho o no está verificado**, aunque el código y las pruebas automáticas estén en verde. Se actualiza en cada fase. Última revisión: 26/12/2026.

## P0 · Verificación normativa DGT (S-12) — PARCIALMENTE CERRADO

El PDF oficial de diciembre de 2026 está incluido en `docs/CRITERIOS_DE_CALIFICACION_DICIEMBRE_2026.pdf`. SHA-256: `d989b9824459c1975999edca5017a9948841c8c02d2ddc8bc04a7fc54ec60dba`. La tabla `src/sim-core/evaluator/dgt-2026-12.ts` registra la procedencia oficial y mantiene `transcription: 'partial'` deliberadamente: solo 16 filas están marcadas `confirmed`; las restantes conservan el origen provisional de la guía de terceros. Por tanto, las salidas siguen siendo formativas y no sustituyen el criterio de un examinador.

**Verificado en esta iteración:** las tres filas de calado cotejadas visualmente con el PDF son `13.1.5-L4` (marcha incorrecta), `13.2.1-L2` (frenado) y `13.2.2-L1` (arranque), todas leves. Se corrige así la referencia errónea a 13.1.2.

Pendiente:
1. Contrastar **las 322 filas** (clave, descripción, gravedad y aclaraciones), no solo las 16 confirmadas, con el PDF y corregir las diferencias en `fault-catalog.ts`.
2. Revisar el STOP (primera detención omitida = L por 11.5.2; segunda = E por 11.4) y el resto de anotaciones ya contrastadas en ADR-0016.
3. Marcar `transcription: 'complete'` solo cuando todas las filas hayan sido cotejadas; regenerar con `npm run rules:emit && npm run rules:coverage && npm test`.

No se debe inferir la gravedad de una columna a partir del texto plano del PDF: hay que comprobar la tabla visual, como se ha hecho para las tres filas de calado.

## P1 · Cobertura del evaluador
- **168 faltas sin soportar** (de 296 aplicables al B): faltan modelos de adelantamiento completo, estacionamiento y cambio de sentido como maniobras, vías interurbanas, túneles, señalización variable, semáforos especiales, cebreados y cuadrículas, cesiones con prioridad, vehículos prioritarios, manos en el volante y confusión de pedales. Lista con motivos: `docs/modules/dgt-fault-coverage.md`.
- **Concordancia ≥ 85 % con examinadores humanos**: no medida (criterio de la Fase 5). Requiere trazas reales y un revisor.
- **Umbrales 🟡** de los detectores heurísticos: sin calibrar con conducción real (`EVALUATOR_THRESHOLDS`).

## P1 · Verificación en navegadores reales (nada de esto se ha ejecutado en un navegador)
- `#/lab`, `#/exam`, `#/practice`, `#/history`: pintado del mapa SVG con tráfico, rendimiento, teclas, apertura del informe, descarga de copias.
- **S-10** (persistencia): comportamiento de IndexedDB, `navigator.storage.persist()` y cuota en Chrome, Firefox y Safari; ida y vuelta de una copia de seguridad real entre navegadores.
- **S-13** (voz del examinador): `speechSynthesis` en español en Chrome, Firefox y Safari; existencia de voz `es-*` en el sistema. La app funciona con el texto cuando no hay voz.

## P1 · Fase 6 (implementada en Node; lo que falta)
- **Probar en navegadores reales**: `#/exam`, `#/practice`, `#/history` (pintado, teclas, informe en pestaña nueva, descarga/subida de copias); **S-10** IndexedDB/persistencia/expulsión (Safari puede borrar datos de sitios sin uso); **S-13** voz en español en Chrome, Firefox y Safari.
- **Examen de 25 min con tráfico, peatones, física y un conductor humano**: el E2E de Node usa un robot cinemático sin tráfico. Pueden aparecer falsos positivos del evaluador (los 3 primeros los encontró el robot: ver ADR-0018) y hay que medir el rendimiento del SVG durante 25 min.
- **Migraciones reales**: ninguna existe aún (v1 es el primer esquema); la primera irá con el primer cambio de esquema. Pestañas simultáneas sin probar.
- **Preguntas previas**: son formativas y de cultura general; no son las oficiales.
- **Lección y examen de estacionamiento**: la red sintética no tiene plazas. **Agentes de tráfico (11.1)** y otros eventos del examinador sin fuente (solo existe el canal).
- El final del examen por falta eliminatoria es una simplificación; la intervención del examinador (15.1.6) usa una heurística (pérdida de dominio / evasiva).

## P2 · Resto del proyecto
- El visor `#/city` ya usa geometría real de OSM para Zaragoza, pero prácticas y exámenes siguen utilizando redes sintéticas; falta convertir recorridos reales de ciudad en escenarios evaluables.
- Fase 7: expansión progresiva de la cobertura y detalle de la ciudad.
- Datos de estacionamiento (no existen todavía como inventario completo) y agentes de tráfico (11.1).

## Visor urbano (#/city)
Estado revisado sobre el código y `public/city/` (26/12/2026): existen modelos procedurales, señales simplificadas, audio Web Audio básico, ciclo día/niebla/noche, lluvia, retrovisores, cabeceo/balanceo, streaming de sectores y construcción de geometría fuera del camino síncrono mediante tareas asíncronas. La simulación de tráfico del visor continúa siendo distinta del motor avanzado `sim-core`.

Implementado y comprobado en la fase de datos: reparación por ID OSM (15.919 fragmentos abiertos → 3.262 anillos); limpieza/reparación GEOS de geometrías (103 incidencias del validador inicial resueltas; 2 tramos viales limpiados; 1 tramo degenerado eliminado); segunda ejecución sin cambios adicionales; patios preservados; hashes/tamaños del manifiesto sincronizados; integración municipal idempotente; 24 árboles protegidos reales en el snapshot. Se añadieron `fetch-municipal-layers.mjs`, `integrate-municipal-layers.py`, `repair-geometries.py` y validación estricta de geometría, contenido y procedencia.
La suite `npm run test:geo` tiene 2 regresiones aprobadas: integración completa de las tres capas con fixtures geográficos y actualización parcial que verifica conservación de las fuentes no seleccionadas, contadores y repetición byte a byte.

Estado real del snapshot local: 316 sectores, 19.976 huellas, 46.168 vías, 12.221 puntos (24 árboles protegidos municipales) y **0 áreas / 0 farolas**. `validate-city-data.mjs --strict-geometry` pasa. Las áreas y farolas dependen de la próxima regeneración OSM; el arbolado general (ficha municipal 2022) y las paradas (ficha 2025) tienen descarga WFS automática lista, pero todavía no están descargados localmente porque el entorno no resolvió el host municipal. La publicación automatizada usa `--strict`, exige parques, agua, árboles, farolas y las tres capas municipales, y debe bloquearse hasta que estén presentes y contabilizadas todas las entidades. El relieve conserva una malla base IGN de aproximadamente 25 m; el MDT05 (5 m), MDT02 (2 m) y MDT50 cm (0,5 m) de PNOA-LiDAR/CNIG son opciones oficiales para una futura arquitectura de teselas multinivel, pero aún no se han descargado ni integrado.

Pendiente: carriles y movimientos reales completos, evaluación `sim-core` integrada en la ciudad, ciclos semafóricos reales, peatones articulados, coches y peatones dinámicos recíprocos, volante/pedales/periféricos, interior completo, assets libres detallados, hitos de Zaragoza, pruebas visuales y mediciones en navegador. La ejecución en navegador real no se ha realizado en este entorno.
Cruces y líneas de detención: `src/city/lanes.ts` es una primera aproximación; todavía faltan `turn:lanes`, prioridades y movimientos compatibles por aproximación, fases peatonales/flechas y glorietas por carril.
