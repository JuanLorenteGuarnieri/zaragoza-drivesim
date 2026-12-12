# scripts/s05 — estudios y bancos de la física del vehículo (S-05)

| Script | Qué hace | Estado |
|---|---|---|
| `float32-study.mjs` | Precisión de una posición en float32 a 10–20 000 m del origen | Ejecutado (Node) |
| `worker-latency.mjs` + `echo-worker.mjs` | Latencia ida y vuelta main↔worker con `worker_threads` de Node | Ejecutado (indicativo; no es un Web Worker) |
| `rapier-harness.mjs` | Estabilidad, curva, precisión lejos del origen y coste de Rapier | **Ejecutado por el propietario el 06/12/2026.** La prueba de curva tenía *windup* (acabó a 30,5 m/s en lugar de 20): corregido (anti-windup, referencia con la velocidad real, línea `AVISO` si no mantiene 20 m/s); **no reejecutado**. Las demás pruebas (reposo, aleatoria, precisión, coste) no se ven afectadas |

Atajos opcionales: añade a los `scripts` de TU `package.json` (no lo sobrescribas con otro):

```json
"s05:float32": "node scripts/s05/float32-study.mjs",
"s05:latency": "node scripts/s05/worker-latency.mjs",
"s05:rapier": "node scripts/s05/rapier-harness.mjs"
```
Para el banco de Rapier: `npm install --save-dev @dimforge/rapier3d-compat` y `npm run s05:rapier` (o `-- --quick`). Rapier es **solo dependencia de desarrollo de este banco**: ADR-0005 (aceptado) no lo incluye en el bundle y `src/` no lo importa.
La página de latencia en el navegador es `#/bench` (`src/bench/`). Informe: `docs/research/S05_PHYSICS_EVALUATION.md`.
