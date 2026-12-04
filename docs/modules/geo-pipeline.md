# Módulo: pipeline de procesamiento geográfico

**Ejecuta solo en desarrollo o CI.** El navegador **nunca** procesa LiDAR, CityGML ni GeoJSON grandes.

## 1. Entradas y salidas
- **Entradas:** fuentes de `docs/DATA_SOURCES.md` descargadas a `data/raw/` (**fuera de git**).
- **Intermedios:** `data/work/` (fuera de git), preferentemente GeoParquet/GeoPackage en EPSG:25830.
- **Sobrescrituras manuales:** `data/overrides/*.yaml` (en git, pequeñas): carriles corregidos, señales faltantes, fases semafóricas sintéticas, exclusiones.
- **Salida:** `dist-data/` con sectores + `index.json` + `manifest.json`, publicado como **activos de una release** `data-vX.Y.Z` (ADR-0006).

## 2. Etapas
| Etapa | Qué hace | Herramientas | Comprobación |
|---|---|---|---|
| S0 `fetch` | Descarga con registro de URL, fecha y SHA-256 | Python, GDAL/OGR | Hash y tamaño registrados |
| S1 `normalize` | Reproyecta a EPSG:25830, limpia geometrías | GeoPandas, Shapely, PyProj | Geometrías válidas, CRS único |
| S2 `roads` | Fusiona G-05/G-06/G-07 → **grafo de carriles**: carriles, conexiones, conflictos, controles | Python (+ PostGIS opcional) | Conectividad, continuidad de carriles, sin carriles huérfanos |
| S3 `buildings` | LOD2 si existe, si no LOD1; simplifica y exporta GLB con compresión | Python, Blender/`gltf-transform`, Meshopt/Draco | Triángulos y bytes por sector dentro de presupuesto |
| S4 `terrain` | MDT → *heightfield* y malla de suelo; carretera drapeada | GDAL, Python | Error vertical máximo frente al MDT |
| S5 `furniture` | Señales, marcas, pasos, semáforos desde OSM + sobrescrituras + ortofoto | Python, QGIS (digitalización asistida) | Cada señal asignada a un carril válido |
| S6 `collision` | Mallas de colisión simplificadas (calzada, bordillos, edificios) | Python | Sin huecos en la calzada; tamaño |
| S7 `package` | Particiona por rejilla de 500 m, nombra por hash, genera `index.json` y `manifest.json` con procedencia | Python | Esquema JSON válido; tamaños; todas las atribuciones presentes |
| S8 `validate` | Informe de calidad y presupuestos | Python | Falla el pipeline si se excede un umbral |

## 3. Reproducibilidad
Versiones fijadas (`uv`/`pip-tools` con *lockfile*), semilla en cualquier paso aleatorio, mismo resultado binario para la misma entrada (hash estable) siempre que sea posible. Cada ejecución produce `manifest.json` con versión del pipeline y hashes de entrada.

## 4. Zona piloto
Primer objetivo: **~1 km² con 2–6 sectores**. La elección se hace con un *script de puntuación* de candidatos, no a ojo. Debe contener como mínimo: ≥ 3 intersecciones semaforizadas, ≥ 1 glorieta, ≥ 1 STOP o ceda, pasos de peatones, estacionamiento en línea y (si es posible) en batería, una parada de autobús y algún carril bici. Zaragoza es mayoritariamente llana 🟡: las pendientes para "arranque en pendiente" se buscarán en la zona o se ofrecerán como **escenario paramétrico** de entrenamiento.
**La zona la confirma el propietario del proyecto** tras revisar los candidatos (Fase 0, tarea T0-07).

## 5. Curación manual
La verdad de carriles/marcas en la zona piloto se contrasta con la ortofoto PNOA y, cuando se pueda, con visita *in situ* (el usuario vive en Zaragoza). Se evita extraer datos de imágenes con condiciones restrictivas (p. ej. teselas de Google, `DATA_SOURCES.md` §2).

## 6. Licencias en el pipeline
`manifest.json` incluye ID de fuente, licencia y **texto de atribución exacto** por capa. Un paso del CI comprueba que toda capa publicada tiene su atribución antes de empaquetar.
