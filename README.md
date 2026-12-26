# Zaragoza DriveSim

Simulador de conducción urbana y formación vial basado en Zaragoza. Aplicación web **estática** (sin backend) desplegada en **GitHub Pages**. Vehículo inicial: turismo compacto con cambio manual.

> **Estado (26/12/2026):** existe un visor urbano de Zaragoza con datos OSM publicados, streaming por sectores, modelos procedurales y simulación de tráfico propia. El núcleo `sim-core` también contiene física, tráfico y evaluación, pero su integración completa con el visor de ciudad sigue pendiente. Los datos publicados v5 han sido reparados geométricamente; incluyen 316 sectores, 19.976 huellas, 46.168 vías y 12.221 puntos (24 árboles protegidos municipales integrados). Todavía faltan áreas, farolas y la descarga de los inventarios municipales generales de arbolado y paradas para que pase la validación estricta completa. **No se ha verificado el comportamiento en navegadores ni hardware reales.** La evaluación usa un catálogo de 322 criterios, de los que 16 están contrastados con el PDF oficial DGT de diciembre de 2026; no es una certificación oficial. Estado detallado en [`docs/PENDING.md`](docs/PENDING.md) y procedencia en [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md).
> Simulación formativa, **no oficial**; sin afiliación con la DGT ni con el Ayuntamiento de Zaragoza.

## Empezar (menos de 5 minutos)
Requisitos: Node ≥ 22. Para regenerar los datos GIS: Python ≥ 3.11, `pyproj` y `shapely`.
```bash
npm ci
npm run ci        # typecheck + reglas + tests + build + verificación de dist
npm run dev       # servidor local
```
Para reconstruir el mapa completo (requiere acceso a Overpass, MDT/INSPIRE del IGN-Catastro y WFS municipales):
```bash
python -m pip install -r requirements-geo.txt
npm run test:geo       # regresiones del integrador municipal
npm run city:build:full
```
El workflow manual [`.github/workflows/city-data.yml`](.github/workflows/city-data.yml) ejecuta la misma cadena y solo publica si la validación estricta pasa. Detalles y subruta de Pages: `docs/DEPLOYMENT.md`.

## Estructura
```
.github/workflows/deploy.yml   CI + despliegue a Pages (acciones fijadas por SHA)
scripts/                       resolve-base.mjs (base de Vite), check-dist-base.mjs, s05/ (estudios y bancos de física)
public/probe/                  recursos del sondeo (Range, WebAssembly)
src/
  app/                         assetUrl, sondeo de capacidades
  sim-core/                    simulación SIN DOM (impuesto por tsconfig.sim-core.json)
  lab/                         banco de pruebas de conducción (#/lab: vehículo acoplado, circuito, vista cenital; S-06/Fase 2)
  bench/                       banco de latencia main↔worker (#/bench, S-05)
  sim-host/                    worker de la simulación y fábrica del host (ADR-0011; sin probar en navegador)
  (sim-core/road/              red viaria, semáforos, validación y RuleEngine: Fase 3, ADR-0012; reglas de carril, adelantamiento y señalización: Fase 3b, ADR-0013)
  (sim-core/traffic/           tráfico autónomo, peatones y gobernador de rendimiento: Fase 4, ADR-0014)
  (sim-core/evaluator/         evaluador de conducción DGT, baremo e incidencias: Fase 5, ADR-0015)
  report/                      informe imprimible (HTML) y descarga
data/rules/dgt/               criterios de calificación (JSON emitido de `dgt-2026-12.ts`; transcripción parcial)
  App.tsx, HomePage.tsx, main.tsx   enrutado por hash, portada con el sondeo M0
scripts/geo/                    pipeline OSM/WFS, reparación GIS y validador de sectores
public/city/                    snapshot sectorizado de la ciudad y manifest.json
data/sources/zaragoza/         snapshots GeoJSON municipales y metadata/hash de procedencia
data/                          fixtures, reglas, sobrescrituras y fuentes de datos registradas
docs/                          documentación (ver abajo)
```
Estructura prevista al crecer (no creada todavía): `src/render`, `src/sim-core/{vehicle,traffic,pedestrians,rules,evaluator,scenarios}`, `src/persistence`, `src/ui`, `tools/geo-pipeline`, `data/{fixtures,overrides,rules}`.

## Documentación
| Documento | Contenido |
|---|---|
| `docs/research/FEASIBILITY_REPORT.md` | **Informe de viabilidad**: límites de Pages, datos, motores, riesgos, estado de evidencia |
| `docs/PRD.md` · `docs/SRS.md` | Producto y requisitos |
| `docs/ARCHITECTURE.md` | Arquitectura, interfaces, qué corre dónde |
| `docs/ROADMAP.md` | Fases, hitos, spikes y tareas |
| `docs/DATA_SOURCES.md` | Inventario de fuentes, licencias y estado |
| `docs/DEPLOYMENT.md` | Despliegue en GitHub Pages |
| `docs/TEST_PLAN.md` · `docs/PERFORMANCE.md` | Pruebas y presupuestos |
| `docs/decisions/` | ADRs |
| `docs/research/` | Informe de viabilidad, resultados de spikes, evaluación de la física (S-05) y acoplamiento del tren motriz (S-14) |
| `docs/modules/` | Física, datos del vehículo, banco de pruebas, tráfico/peatones, evaluador DGT, datos/persistencia, pipeline |

## Licencias y atribución de datos
El código y los datos tendrán licencias separadas (por decidir). Los datos geográficos conservan las licencias de sus fuentes y se atribuyen en la aplicación y en cada `manifest.json`. Ver `docs/DATA_SOURCES.md`.
