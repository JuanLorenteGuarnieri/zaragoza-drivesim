# ADR-0007: Persistencia local con IndexedDB y exportación

**Estado:** Propuesto (pendiente de S-10) · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Sin backend, los datos del usuario son locales. Pueden ser voluminosos (historial, incidencias, repeticiones) y el navegador puede expulsarlos.

## Decisión provisional
IndexedDB (`zgz-drivesim`) para datos estructurados con `schemaVersion` y migraciones; LocalStorage solo para preferencias pequeñas; exportación/importación JSON con checksum SHA-256 y fusión por `id`; solicitud de `navigator.storage.persist()` y recordatorio de copias de seguridad. Envoltorio tipado propio o la librería `idb` (decidir en S-10).

## Opciones
| Opción | Evaluación |
|---|---|
| IndexedDB directo/`idb` | Ligero, estándar. |
| Dexie | Más cómodo, dependencia mayor. |
| LocalStorage para todo | Límite de tamaño y síncrono; no apto para historial. |
| Cuentas en la nube | Incumple ADR-0001. |

## Consecuencias
Fácil: privacidad y simplicidad. Difícil: sin sincronización; riesgo de pérdida por expulsión → mitigado con exportación.

## Acciones
[ ] S-10 en Chrome/Firefox/Safari · [ ] Pruebas de migración.
