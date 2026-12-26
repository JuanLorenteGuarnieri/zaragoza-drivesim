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
| 0008 | Reglas DGT como datos versionados | Aceptado parcialmente (S-12 abierto) |
| 0009 | Origen flotante con re-basado a ≤ 500 m | **Aceptado (06/12/2026)** |
| 0010 | Colisión propia 2D (OBB contra polígonos y círculos) | **Aceptado (06/12/2026)** |
| 0011 | `SimulationHost`: servicio puro, `InlineHost`/`WorkerHost`, instantánea doble por fotograma | **Aceptado (06/12/2026)** |
| 0012 | Red viaria con conexiones y conflictos, semáforos de tiempo fijo y `RuleEngine` que emite observaciones | **Aceptado (06/12/2026)** |
| 0013 | Reglas de carril, adelantamiento y señalización como datos (catálogo `código → efecto`, carril propio) | **Aceptado (12/12/2026)** |
| 0014 | Tráfico autónomo y peatones (agentes 1-D, IDM/MOBIL, reservas de conflicto, gobernador de rendimiento) | **Aceptado (13/12/2026)** |
| 0015 | Evaluador de conducción: reglas confirmadas/provisionales, fusión de repeticiones, observación con cámara de cabeza, informe local | **Aceptado (18/12/2026)** |
| 0016 | Catálogo completo de 322 faltas desde la guía de terceros; cobertura medida (detectada / por eventos / no aplica / sin soportar) | **Aceptado (20/12/2026)** |
| 0017 | Persistencia local: IndexedDB, copia con checksum, migraciones, preferencias y cuota | **Aceptado (20/12/2026)** |
| 0018 | Examinador virtual, rutas de examen y lecciones | **Aceptado (20/12/2026)** |
