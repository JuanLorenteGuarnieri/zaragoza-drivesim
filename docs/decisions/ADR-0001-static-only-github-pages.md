# ADR-0001: Aplicación 100 % estática en GitHub Pages

**Estado:** Aceptado · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Requisito de despliegue: GitHub Pages, sin backend propio. Límites verificados: sitio ≤ 1 GB, despliegue ≤ 10 min, 100 GB/mes de ancho de banda (blando), uso no comercial (`docs/research/FEASIBILITY_REPORT.md` §2).

## Decisión
Todo lo que se ejecuta en producción son recursos estáticos y lógica en el navegador. Procesamiento pesado (datos geográficos, transcripción de reglas) solo en desarrollo/CI. Sin secretos, sin cuentas, sin base de datos remota, sin telemetría por defecto.

## Opciones consideradas
| Opción | Evaluación |
|---|---|
| A. Estático en Pages (elegida) | Cumple el requisito; coste cero; límites de ancho de banda y de cabeceras. |
| B. Pages + backend ligero (API) | **Incumple el requisito**; solo como ampliación futura explícita. |
| C. Hosting estático con CDN (Cloudflare/Netlify) | Funcionalmente válido, pero **fuera del requisito**; opción de escape si se agota el ancho de banda. |

## Compromisos
Más trabajo de empaquetado de datos; sin `SharedArrayBuffer` garantizado; sin sincronización entre dispositivos.

## Consecuencias
Fácil: despliegue y reversión simples, sin operaciones. Difícil: presupuestos de tamaño estrictos; control de caché limitado. El proyecto es no comercial (decisión del 04/12/2026) y encaja en las condiciones de Pages; revisar si eso cambia o supera el ancho de banda.

## Acciones
1. [x] Workflow de Actions. 2. [ ] Ejecutar S-03 en Pages real. 3. [ ] Definir umbral para activar plan C.
