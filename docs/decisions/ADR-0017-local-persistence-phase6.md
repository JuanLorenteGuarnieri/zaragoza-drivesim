# ADR-0017 · Persistencia local, copias de seguridad y migraciones (Fase 6)

**Estado:** Aceptado · **Fecha:** 20/12/2026 · **Desarrolla:** ADR-0007 (persistencia local), `docs/modules/data-model.md` §B

## Decisión
1. **IndexedDB** (`zgz-drivesim`, versión de base = `SCHEMA_VERSION` = 1) con cinco almacenes: `sessions`, `incidents` (clave `sesión/incidencia`, índice `sessionId`), `exams` (con el informe completo, para reabrirlo e imprimirlo), `lessonProgress` (clave `lessonId`) y `profile`. Sin dependencias: envoltorio propio (`IdbStore`) detrás de la interfaz `Store`, con un `MemoryStore` de contrato idéntico (pruebas y plan B cuando IndexedDB no está disponible: la app avisa de que el historial no sobrevivirá a la recarga).
2. **LocalStorage** solo para preferencias pequeñas (`zgz:prefs`: voz, volumen, velocidad, última ruta), saneadas y tolerantes a modo privado / JSON corrupto.
3. **Copia de seguridad** (`zgz-drivesim-backup`): JSON con `schemaVersion`, `appVersion`, `exportedAt`, los datos y un **checksum SHA-256** del JSON canónico (claves ordenadas) de los datos. Al importar: formato → versión (**nunca** se abre una copia de un esquema más nuevo) → checksum → migración → validación de la forma de cada registro → fusión por clave (`newest` / `keep-existing` / `overwrite`). Los errores son explícitos (`not-json`, `wrong-format`, `newer-schema`, `checksum-mismatch`, `invalid-data`…).
4. **Migraciones**: mecanismo encadenado `n → n+1` (datos, `migrations.ts`) más `upgrade()` estructural de IndexedDB. **Hoy no existe ninguna migración real**: la v1 es el primer esquema. El mecanismo está probado con registros inyectados; la primera migración llegará con el primer cambio de esquema. Una base de versión más nueva se rechaza (`UnsupportedSchemaError`) sin tocarla.
5. **Cuota y persistencia** (S-10): `navigator.storage.persisted/estimate/persist` envueltos para que nunca lancen y devuelvan `null` cuando el navegador no informa.
6. **Dependencia de desarrollo nueva**: `fake-indexeddb` (solo pruebas) para ejercitar el código real de IndexedDB en Node.

## Evidencia (Node)
27 pruebas de almacenamiento: contrato común en memoria e IndexedDB, reapertura, base más nueva, ida y vuelta sin pérdida de una copia, manipulación detectada por el checksum, 500 sesiones con examen, fusión, migraciones inyectadas, preferencias y cuota.

## Límites (🟡, ver `docs/PENDING.md`)
- **S-10 sin verificar en navegadores reales**: comportamiento de IndexedDB, `persist()` y expulsión por falta de espacio en Chrome, Firefox y Safari (Safari puede borrar datos de sitios sin uso); ida y vuelta de una copia entre navegadores distintos.
- Sin sincronización entre dispositivos ni cuentas (por diseño: la app es estática). Las pestañas simultáneas no se han probado (último escritor gana por registro).
- Sin migraciones reales todavía.
