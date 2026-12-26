# Pendientes y verificaciones abiertas

> Documento vivo. Lo que está aquí **no está hecho o no está verificado**, aunque el código y las pruebas automáticas estén en verde. Se actualiza en cada fase. Última revisión: 20/12/2026.

## P0 · Verificar las normas con el documento oficial de la DGT (S-12) — ABIERTO

El catálogo de faltas (`src/sim-core/evaluator/fault-catalog.ts`, 322 faltas / 82 claves) **procede de una guía de terceros** (https://misfaltasdeconducir.com/guia-fallos) que dice basarse en el documento de la DGT de **septiembre de 2019**. **No se ha contrastado con el PDF oficial** ni se ha confirmado la versión «diciembre de 2026» que cita el proyecto. Hasta entonces el informe es una **estimación formativa**.

Qué hay que hacer:
1. Descargar el PDF oficial vigente de «Criterios de calificación en vías abiertas» (página de la DGT: `https://www.dgt.es/nuestros-servicios/permisos-de-conducir/obtener-un-nuevo-permiso-de-conducir/examen-practico/`), calcular su `sha256` y anotarlo con la fecha en `source.sha256` / `source.retrievedAt` de `dgt-2026-12.ts`.
2. Contrastar **cada una de las 322 filas** (clave, texto, gravedad E/D/L y aclaraciones) con la extracción `data/rules/dgt/guia-fallos-extraccion.txt` y corregir las diferencias en `fault-catalog.ts`. Pasar a `confirmed` (en `OFFICIAL` de `dgt-2026-12.ts`) las verificadas.
3. Resolver la **discrepancia del calado**: el documento del proyecto (`docs/modules/dgt-evaluator.md` §3) lo sitúa en 13.1.2; la guía en 13.1.5 / 13.2.1 / 13.2.2 / 13.1.6 (siempre leve).
4. Revisar la regla del STOP (primera detención omitida = L por 11.5.2; segunda = E por 11.4) y las diferencias ya corregidas respecto a mis hipótesis (ADR-0016).
5. Marcar `transcription: 'complete'` solo cuando no quede ninguna fila `guide`; regenerar con `npm run rules:emit && npm run rules:coverage && npm test`.

Quién lo hace: una persona con el PDF delante. No lo puede hacer una herramienta que no lo tenga (el texto plano del PDF pierde las columnas E/D/L: no inferirlas).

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
- Fase 1: entorno geográfico real de Zaragoza (hoy todo es sintético), render 3D, cámara interior y espejos.
- Fase 7: expansión progresiva de la ciudad.
- Datos de estacionamiento (no existen en la red sintética) y agentes de tráfico (11.1).
