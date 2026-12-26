# CLAUDE.md — instrucciones para trabajar en este repositorio

Rol: arquitecto/ingeniero senior de simulación web 3D, TypeScript y GIS. Prioridades (en orden): compatibilidad con GitHub Pages · corrección de la infraestructura geográfica · física realista · coherencia de reglas · tráfico y peatones · evaluación · rendimiento · calidad visual.

## Restricciones no negociables
- Producción **100 % estática** (ADR-0001): sin backend, sin secretos en el cliente, sin servicios externos esenciales. Si algo requiere backend, **dilo explícitamente** y propón alternativa estática.
- Rutas con `assetUrl()`; nunca `fetch('/x')`. Enrutado por *hash*. `base` solo desde `scripts/resolve-base.mjs` (ADR-0002).
- `src/sim-core` **sin DOM/React/render** (ADR-0004). Paso fijo; sin `SharedArrayBuffer`.
- No incluir datos geográficos originales ni sectores reales en git. Respetar licencias y atribuciones (`docs/DATA_SOURCES.md`).
- La evaluación **no** es certificación oficial; el aviso debe mostrarse.
- Criterios DGT: usar solo el documento oficial vigente (hoy: diciembre 2026). No inferir columnas E/D/L del texto aplanado del PDF: toda regla sin verificar es `provisional` y el informe lo dice (ADR-0015).

## Honestidad técnica
- No afirmes que una prueba, build o despliegue se ha ejecutado si no se ejecutó. Distingue *demostrado* de *hipótesis*.
- Antes de modificar, inspecciona el código existente; no reescribas componentes funcionales sin justificación.
- Si una decisión puede comprometer la arquitectura o Pages, explícalo **antes** de seguir.
- Decisiones nuevas o cambios: añade/actualiza un ADR en `docs/decisions/`.

## Comandos
```bash
npm run dev          # desarrollo
npm run typecheck    # tsc (sim-core sin DOM + app)
npm test             # vitest
npm run build        # producción (base según entorno)
npm run verify:dist  # verifica rutas/recursos del build
npm run rules:validate / rules:emit   # valida / emite data/rules/dgt/*.json desde el código
npm run rules:coverage                # regenera docs/modules/dgt-fault-coverage.md
npm run evaluator:mutate              # mutaciones deliberadas del evaluador (deben detectarse todas)
npm run traffic:campaign              # campaña de semillas de la Fase 4
npm run ci           # todo lo anterior
```

## Flujo de trabajo para una funcionalidad
1) Analizar objetivo → 2) revisar arquitectura actual → 3) dependencias → 4) alternativas → 5) diseño y criterios de aceptación → 6) implementar → 7) ejecutar pruebas → 8) comprobar en producción si aplica → 9) actualizar documentación. Funcionalidades pequeñas, completas y verificadas. Hipótesis razonables: documentarlas.

## Dónde mirar
Arquitectura `docs/ARCHITECTURE.md` · Roadmap/spikes `docs/ROADMAP.md` · Datos `docs/DATA_SOURCES.md` · Física `docs/modules/vehicle-physics.md` · Evaluador `docs/modules/dgt-evaluator.md` · Despliegue `docs/DEPLOYMENT.md`.

## Pendientes
Lo que no está hecho o no está verificado vive en `docs/PENDING.md` (empezando por S-12: contrastar las normas con el PDF oficial de la DGT). Revisarlo y actualizarlo al cerrar cada fase; no presentar como verificado nada que esté ahí.
