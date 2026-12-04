# ADR-0002: `base` de Vite única y *hash routing*

**Estado:** Aceptado · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
La app se sirve en `https://USUARIO.github.io/REPO/` y, en el futuro, quizá en un dominio propio. Pages no permite reglas de reescritura para SPA.

## Decisión
1. `scripts/resolve-base.mjs` calcula `base` (VITE_BASE > repo de Actions > `/`) y lo usan `vite.config.ts` y `check-dist-base.mjs`.
2. Todo recurso dinámico se resuelve con `assetUrl()`.
3. Enrutado por *hash* (`#/ruta`), sin dependencia de `404.html`.

## Opciones
| Opción | Evaluación |
|---|---|
| `base: './'` relativa | Funciona en cualquier subruta, pero complica workers/URLs construidas y la verificación. |
| `base` explícita por entorno (elegida) | Verificable y sin ambigüedad; requiere variable para dominio propio. |
| *History routing* + `404.html` | Hacks de redirección; frágil. |

## Consecuencias
Fácil: mismo build para ambos orígenes con una variable. Difícil: no se pueden usar rutas absolutas `/x` en ningún sitio (se vigila en revisión de código y en E2E bajo subruta).

## Acciones
[x] Resolver y verificador · [ ] E2E bajo subruta (Fase 1) · [ ] Regla de lint contra `fetch('/…')`.
