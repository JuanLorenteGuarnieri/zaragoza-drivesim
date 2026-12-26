# ADR-0008: Reglas DGT como datos versionados

**Estado:** Aceptado parcialmente (18/12/2026; S-12 abierto, ver ADR-0015) · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Los criterios oficiales de calificación (versión de diciembre de 2026) cambian con el tiempo. El PDF oficial es una tabla cuyas columnas E/D/L se pierden al extraer texto, y varias webs de terceros citan versiones antiguas.

## Decisión provisional
Reglas en `data/rules/dgt/criterios-2026-12.json` (clave, clasificación E/D/L, nivel de observabilidad, detector, parámetros, fuente con URL y SHA-256), transcritas **con verificación visual contra el PDF oficial**. Cada informe guarda su `rulesVersion`. El texto se parafrasea; no se copia íntegro.

## Opciones
| Opción | Evaluación |
|---|---|
| Reglas codificadas en TypeScript | Rápidas, pero difíciles de auditar y versionar. |
| Datos JSON + detectores parametrizados (elegida) | Auditable, versionable, comparable con la fuente. |
| Extracción automática del PDF | Descartada: columnas aplanadas → clasificaciones erróneas. |

## Consecuencias
Fácil: actualizar criterios sin reescribir lógica. Difícil: transcripción manual inicial y mantenimiento ante cada nueva versión de la DGT.

## Acciones
[ ] S-12 (parcial: 14 reglas confirmadas, 26 provisionales) · [x] Detectores A/B de las reglas confirmadas (ADR-0015) · [ ] Comprobar la versión vigente antes de cada release.
