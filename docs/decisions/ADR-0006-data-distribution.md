# ADR-0006: Distribución de datos — sectores + *release assets*

**Estado:** Propuesto (pendiente de S-01, S-03, S-07) · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Pages limita el sitio a 1 GB y el ancho de banda a 100 GB/mes (blando); un archivo de más de 100 MB bloquea el `push`. No se puede cargar toda la ciudad ni depender de archivos gigantes.

## Decisión provisional
1. **Rejilla de sectores de 500 m** en EPSG:25830, capas separadas, nombres con hash de contenido, `index.json` pequeño.
2. Datos procesados como **activos de una release** `data-vX.Y.Z` (no en git). El job de build los descarga por versión fijada, verifica SHA-256 y los copia a `dist/data/`.
3. Mallas en GLB (Meshopt/Draco, KTX2); grafo vial en binario propio versionado (JSON en desarrollo).
4. Caché del cliente en Cache API/IndexedDB; evicción LRU; carga con prioridad por proximidad y rumbo.
5. Cada capa incluye procedencia, licencia y atribución.

## Opciones
| Opción | Evaluación |
|---|---|
| Binarios en el repo | Infla el historial; solo fixtures. |
| Generar en CI desde fuentes | Dependencia de portales externos en cada build. |
| **Release assets → artefacto de Pages (elegida)** | Sin CORS ni redirecciones para el cliente; versionado; control de checksums. |
| Cliente descarga de la release | CORS/redirecciones sin verificar. |
| CDN externo | Último recurso; dependencia adicional. |
| PMTiles (rangos) para vectores 2D | Posible para capas planas; mantiene Range como requisito (S-03). |

## Consecuencias
Fácil: datos y app versionan por separado. Difícil: pipeline y CI más elaborados; el límite de 1 GB acota la cobertura.

## Acciones
[ ] S-01 licencias · [ ] S-03 Range/MIME · [ ] S-07 streaming · [ ] Job de CI (T1-07) · [ ] Pantalla de créditos.
