# Registros de decisiones arquitectónicas (ADR)

Formato: Estado · Fecha · Decisores · Contexto · Decisión · Opciones · Compromisos · Consecuencias · Acciones.
Estados: **Propuesto** (pendiente de spike o revisión) · **Aceptado** · Sustituido · Obsoleto.

| ADR | Título | Estado |
|---|---|---|
| 0001 | Aplicación 100 % estática en GitHub Pages | Aceptado (requisito del proyecto) |
| 0002 | `base` de Vite única y *hash routing* | Aceptado |
| 0003 | Motor de render y geoespacial | Propuesto (S-04) |
| 0004 | `sim-core` sin DOM, paso fijo y sin `SharedArrayBuffer` | Aceptado |
| 0005 | Física: dinámica propia; Rapier solo si hace falta para colisiones | **Aceptado (06/12/2026)** |
| 0006 | Distribución de datos: sectores + *release assets* | Propuesto (S-01, S-03, S-07) |
| 0007 | Persistencia local con IndexedDB y exportación | Propuesto (S-10) |
| 0008 | Reglas DGT como datos versionados | Propuesto (S-12) |
| 0009 | Origen flotante con re-basado a ≤ 500 m | **Aceptado (06/12/2026)** |
| 0010 | Colisión propia 2D (OBB contra polígonos y círculos) | **Aceptado (06/12/2026)** |
| 0011 | `SimulationHost`: servicio puro, `InlineHost`/`WorkerHost`, instantánea doble por fotograma | **Aceptado (06/12/2026)** |
| 0012 | Red viaria con conexiones y conflictos, semáforos de tiempo fijo y `RuleEngine` que emite observaciones | **Aceptado (06/12/2026)** |
