# data/

En git solo van: `fixtures/` (datos sintéticos pequeños para pruebas), `overrides/` (YAML de correcciones manuales del pipeline) y `rules/` (reglas DGT versionadas, ADR-0008).
**Nunca** datos originales (`raw/`, `work/` están en `.gitignore`) ni sectores reales completos: se publican como *release assets* (ADR-0006).
