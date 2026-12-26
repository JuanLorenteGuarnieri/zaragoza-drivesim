# Fase A — saneamiento y pipeline de datos urbanos

**Fecha:** 26/12/2026  
**Base:** `zaragoza-drivesim-v5.zip` y fuentes municipales oficiales identificadas.  
**Alcance:** reparación reproducible del snapshot, validación estricta y automatización de descarga/integración. No se afirma que la ciudad esté completa mientras falten capas.

## Resultado

La fase deja reparado el snapshot existente y configura el proceso que puede regenerar el conjunto completo en GitHub Actions. La comprobación geométrica es satisfactoria; la validación integral de publicación sigue bloqueada a propósito porque faltan capas reales en el snapshot.

### Reparación reproducida desde el ZIP original

Se extrajo `public/city/` de nuevo desde el ZIP original para medir el proceso desde un estado sin reparar. Resultados de la reparación:

| Operación | Resultado |
|---|---:|
| Sectores | 316 |
| Fragmentos abiertos cosidos por ID OSM | 15.919 → 3.262 anillos |
| Incidencias de edificios tratadas por normalización/GEOS | 103 |
| Tramos de vía con vértices repetidos limpiados | 2 |
| Tramos de vía degenerados eliminados | 1 |
| Fragmentos abiertos restantes | 0 |
| Anillos geométricos inválidos restantes | 0 |

La reparación se volvió a ejecutar sobre el resultado y produjo cero cambios geométricos. `node scripts/geo/validate-city-data.mjs --strict-geometry` pasó sobre esa copia limpia. La validación no acepta anillos abiertos, duplicados consecutivos, autointersecciones, áreas casi nulas, patios fuera del contorno ni carreteras con menos de dos puntos.

El snapshot de trabajo, después de añadir 24 árboles protegidos municipales, contiene. El relieve sigue siendo el MDT25 del IGN, con una rejilla de 720 × 630 celdas y paso aproximado de 25 m; conservarlo y comprobar sus hashes evita perder datos en la regeneración, pero no completa todavía el punto 245 de la lista original.

| Capa | Registros |
|---|---:|
| Edificios | 19.976 |
| Vías | 46.168 |
| Puntos | 12.221 |
| Áreas | 0 |
| Árboles protegidos municipales | 24 |
| Farolas | 0 |

Los 24 árboles se obtuvieron de la capa oficial `infraestructuraverde:arbol_protegido`, EPSG:25830. La ficha municipal señala actualización mensual y última actualización indicada de 01/10/2026. La respuesta WFS consultada contenía 24 entidades con atributos de especie, altura y diámetro de copa. Se conserva un snapshot GeoJSON normalizado con ID, especie, altura, diámetro de copa y fecha de actualización; el payload HTTP original completo no se archiva. El SHA-256 identifica exactamente el snapshot local y se referencia desde `public/city/manifest.json`.

## Cambios de código

- `scripts/geo/repair-geometries.py`: elimina vértices consecutivos redundantes; usa GEOS `make_valid` si un polígono sigue siendo inválido; conserva agujeros válidos; separa componentes cuando GEOS devuelve varios polígonos; retira líneas de vía degeneradas. No escribe ningún sector si encuentra una geometría que no puede reparar.
- `scripts/geo/enrich.py`: vuelve a descargar el MDT del IGN y los edificios INSPIRE del Catastro, reconstruye `terrain.json` y alturas. Es esencial tras `build-city.mjs`, que sustituye el directorio de sectores.
- `scripts/geo/refresh-city-manifest.mjs` y `validate-city-data.mjs`: guardan/verifican tamaño y SHA-256 del relieve y exigen `terrain.json` en modo estricto.
- `scripts/geo/fetch-municipal-layers.mjs`: obtiene por WFS 2.0 los inventarios municipales de arbolado general, árboles protegidos y paradas; pagina, reintenta, valida el conteo del servicio, crea SHA-256 y solo publica archivos si las tres descargas terminan.
- `scripts/geo/integrate-municipal-layers.py`: reproyecta EPSG:25830 a coordenadas locales, integra árboles/paradas y fusiona puntos próximos con OSM para evitar duplicados. Conserva los atributos de varias fuentes que describen el mismo ejemplar; `--only` reemplaza solo la capa seleccionada y conserva las restantes. Las entidades con geometría inesperada o coordenadas inválidas hacen fallar el proceso, no se descartan silenciosamente.
- `tests/geo/test_municipal_integration.py`: prueba de regresión para superposición OSM/municipal, preservación de otras capas, contadores, ejecución idempotente y conservación de árboles diferentes del mismo inventario aunque estén a menos de 2 m.
- `refresh-city-manifest.mjs`: evita reescribir `refreshedAt` si no ha cambiado ningún hash, tamaño, total o relieve; una regeneración sin cambios deja el manifiesto byte a byte idéntico.
- `src/city/world.ts`: representa árboles usando altura y diámetro de copa cuando están disponibles; los puntos `bus_stop` vuelven a renderizarse con señal y poste (se había detectado un filtro que los descartaba antes de llegar al dibujado). `src/city/drive.ts` escala el radio de colisión del árbol según su altura.
- `src/city/CityPage.tsx`: muestra atribuciones OSM/IGN/Catastro y lee las atribuciones municipales desde `manifest.json`, evitando que nuevas capas queden sin crédito visible.
- `scripts/geo/validate-city-data.mjs`: tiene validación geométrica, de contenido y de procedencia. Trata muros/vallas/cauces/raíles abiertos como líneas, pero exige anillos para polígonos. El modo estricto requiere parques, agua, árboles, farolas y las tres capas municipales completas y contabilizadas.
- `.github/workflows/city-data.yml`: reconstruye OSM, repara geometría, descarga los WFS, integra capas, actualiza hashes/totales y solo publica tras `--strict` satisfactorio.
- `package.json`: añade `city:validate:geometry`, `city:fetch:municipal`, `city:integrate:municipal`, `city:build:full` y `test:geo`.
- `README.md`, `docs/DATA_SOURCES.md` y `docs/PENDING.md`: se han actualizado con cantidades, estado y limitaciones.

## Fuentes municipales y estado de descarga

| Dataset | Fecha de actualización indicada por el catálogo | Estado en el snapshot |
|---|---|---|
| Árboles protegidos, ficha [6786](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6786) | 01/10/2026 | Descargado: 24 entidades, integradas |
| Arbolado en vía pública, ficha [6580](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6580) | 31/12/2022; sin actualización planificada | Endpoint registrado; descarga automática preparada, pero no descargado en este entorno |
| Paradas Bus, ficha [4008](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/4008) | 15/07/2025; actualización irregular | Endpoint registrado; descarga automática preparada, pero no descargado en este entorno |

El entorno de esta ejecución no resolvió el dominio IDEZar para los dos WFS restantes. Por esa razón no se han inventado registros ni se ha actualizado su metadata como si se hubieran descargado. GitHub Actions tiene el flujo para intentar la descarga real en el runner; si el servicio falla o devuelve datos incompletos, el job debe fallar y no publicar.

## Verificaciones ejecutadas

| Verificación | Resultado |
|---|---|
| Reparación de multipolígonos sobre ZIP original | 3.262 anillos cosidos; 0 cadenas abiertas |
| Reparación GEOS sobre copia limpia | 103 edificios normalizados/reparados; 2 vías limpiadas; 1 vía degenerada eliminada |
| Repetición de reparación | 0 modificaciones geométricas adicionales |
| Validador `--strict-geometry` sobre copia reparada | Correcto |
| Integración de árboles protegidos | 24 entidades; 0 fuera de cobertura; repetición idempotente |
| Integración municipal completa (3 capas sintéticas de prueba) | Correcto: árboles fusionados con OSM, árboles próximos del mismo inventario separados, parada bus añadida en su sector geográfico y contadores completos |
| Actualización parcial con solapamiento OSM/municipal | Correcto: sustituye solo la capa solicitada y preserva las restantes, sus contadores y atributos de ambas fuentes |
| Suite `npm run test:geo` | 2/2 pruebas de integración aprobadas; ambas prueban idempotencia byte a byte |
| Repetición integrador + refresco del manifiesto | Hash agregado de todos los JSON idéntico en ejecuciones consecutivas |
| `node --check` de scripts MJS | Correcto |
| `python -m py_compile scripts/geo/*.py` | Correcto |
| Validación de `package.json` como JSON | Correcto |
| Suite Vitest | Bloqueada: `vitest: not found` |
| Typecheck TypeScript | Bloqueado por los tipos de Vitest ausentes; `tsc -p tsconfig.app.json` también requiere `vite/client` |
| Build Vite | Bloqueado: `vite: not found`; `npm ci` agotó el tiempo de ejecución al intentar obtener dependencias |
| Navegadores, WebGL y rendimiento real | No ejecutados: requieren entorno gráfico/hardware |
| Validación de publicación `node scripts/geo/validate-city-data.mjs --strict` | Falla de forma esperada: 5 errores por ausencia de parques/agua/farolas y por los dos WFS aún no descargados; no se publica el snapshot incompleto |
| Descarga nueva Overpass y 2 WFS municipales restantes | No ejecutada en este entorno; automatizada en workflow, requiere runner con acceso de red |

## Estado de aceptación

- **Aceptado:** saneamiento geométrico del snapshot existente y validador geométrico estricto.
- **Aceptado parcialmente:** árboles protegidos municipales integrados con hash y procedencia; integrador idempotente.
- **Pendiente:** regenerar desde Overpass para obtener parques, agua y farolas; descargar inventario general de arbolado y paradas; conseguir que `--strict` pase en el runner de GitHub Actions.
- **Pendiente:** comprobación visual en el navegador de las nuevas capas y de las colisiones con árboles/postes.
- **Pendiente:** mejorar el MDT25 actual con teselas de mayor resolución. El IGN/CNIG publica MDT05 (5 m), MDT02 (2 m) y MDT50 cm (0,5 m), pero hay que confirmar cobertura por hoja y diseñar LOD/teselas antes de incorporar esos datos; no se ha descargado ningún producto de mayor resolución en esta fase.

## Ejecución reproducible

En un entorno con Node 22+, Python 3.11+ y acceso a Internet:

```bash
python -m pip install -r requirements-geo.txt
npm run city:build:full
```

O abrir manualmente el workflow `Regenerar y validar la ciudad de Zaragoza` en GitHub Actions. El proceso también vuelve a generar `terrain.json` con MDT IGN y alturas de Catastro; la fase no debe considerarse cerrada hasta que el paso `Validación estricta antes de publicar` termine correctamente.
