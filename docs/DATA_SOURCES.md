# Inventario de fuentes geográficas y normativas

**Última verificación:** 26/12/2026. Leyenda: 🟢 comprobado en fuente primaria · 🟡 fuente secundaria · 🔴 sin comprobar.
**Regla:** ningún dato se publica en GitHub Pages hasta que su fila tenga la columna *Redistribución* resuelta y la atribución en el manifiesto (ver `docs/research/FEASIBILITY_REPORT.md` R1). **No se contacta con terceros** (decisión del propietario, 04/12/2026): todo se resuelve con documentación pública.

## 1. Fuentes candidatas

| ID | Fuente | Contenido | Formato | Cobertura | Licencia / condiciones | Redistribución | Papel |
|---|---|---|---|---|---|---|---|
| G-01 | Ayto. Zaragoza — Edificaciones 3D **LOD1** | Bloques extruidos desde huellas y alturas de Catastro INSPIRE Buildings 🟢 | Sin confirmar 🔴 | Término municipal 🟢 | Remite al aviso legal del Ayuntamiento 🟢 | Con atribución (§1.1); comprobar la ficha 🟡 | Edificios de fondo/lejanía |
| G-02 | Ayto. Zaragoza — Edificaciones 3D **LOD2** | Cubiertas reales; Catastro INSPIRE + LiDAR PNOA 2023 🟢 | Catálogo indica "JSON" 🟢 (¿CityJSON?) 🔴 | Término municipal 🟢 | Ídem | Con atribución (§1.1); comprobar la ficha 🟡 | Edificios principales |
| G-03 | Ayto. Zaragoza — Edificios singulares **LOD3** | 7 edificios (plantas, fachadas, ventanas) desde BIM/CAD 🟢 | Sin confirmar 🔴 | 7 edificios | Ídem | Con atribución (§1.1); comprobar la ficha 🟡 | Hitos visuales (fase tardía) |
| G-04 | Ayto. Zaragoza — **BD CityGML** (PostGIS) | 39 045 edificios, 203 076 volúmenes 🟢 | Base de datos; ¿hay volcado descargable? 🔴 | Municipio | Ídem | Con atribución (§1.1); comprobar la ficha 🟡 | Fuente semántica; solo si hay descarga |
| G-05 | Ayto. Zaragoza — **Red viaria INSPIRE TN-RO "Vías"** | 3 318 vías del callejero, nombre oficial y código local 🟢 | GML, ATOM, WFS (`idezar-sig.zaragoza.es/servicios/geoserver/tn-ro/wfs`) 🟢 | Municipio (bbox 41.45–41.81 N, −1.19–−0.68 E) 🟢 | Titular: Ayuntamiento; condiciones por leer 🟢 | Con atribución (§1.1); comprobar la ficha 🟡 | Nombres y topología; ¿geometría de tramos? 🔴 |
| G-06 | IGN/CNIG — **Redes de Transporte** (INSPIRE) | Red lineal 3D nacional: viaria, ferrocarril… 🟢 | WFS/WMS (`servicios.idee.es`), descarga CNIG 🟢 | España | **CC BY 4.0** 🟢 | Permitida con atribución 🟢 | Red base alternativa/verificación |
| G-07 | **OpenStreetMap** | Carriles (`lanes`), `turn:lanes`, `maxspeed`, semáforos, pasos, STOP/ceda, aparcamiento… | PBF vía extractos (p. ej. Geofabrik) 🔴 | Global; completitud en Zaragoza 🔴 | **ODbL** 🟡 | **Share-alike sobre la base derivada** 🟡 → revisión jurídica | Atributos de carril y señalización |
| G-08 | **PNOA-LiDAR** 3.ª cobertura (Aragón, NPC02) | Nube de puntos clasificada | LAZ, hojas de 1×1 km 🟡 | Aragón 🟢 | CC BY 4.0 🟡 (confirmar en CNIG) | Con atribución 🟡 | Alturas, terreno, comprobación LOD2 |
| G-09 | CNIG — **MDT02/MDT05**, MDS02 (COG) | Modelos digitales de terreno/superficies 🟢 (MDS02 en COG) | GeoTIFF/COG | España | CC BY 4.0 🟡 | Con atribución 🟡 | Terreno y pendientes |
| G-10 | **PNOA ortofoto** | Imagen aérea | WMS/descarga CNIG | España | © IGN, CC BY 4.0 🟡 | Con atribución 🟡 | Digitalizar marcas viales (solo desarrollo) |
| G-11 | **Catastro INSPIRE** (edificios) | Huellas, plantas | GML | España | Uso libre citando a la DG del Catastro 🟡 | Con atribución 🟡 | Alternativa a G-01/G-02 |
| G-12 | Ayto. Zaragoza — indicadores de **gestión semafórica** | Nº de intersecciones semaforizadas, semáforos de vehículos/peatones/bicis 🟢 | Tablas | Municipio | Datos abiertos | Sí (indicadores) | **No** aporta ubicaciones ni fases |
| G-13 | Ayto. Zaragoza — inventario de **pasos de peatones** | 17 660 pasos catalogados (noticia, nov. 2026) 🟡 | ¿Publicado como dato abierto? 🔴 | Municipio | — | Sin comprobar 🔴 | No se solicitará; pasos desde OSM + ortofoto (si aparece como dato abierto, se incorpora) |

## 1.1 Condiciones de reutilización del Ayuntamiento de Zaragoza (leídas el 04/12/2026)

| Fuente | Qué establece |
|---|---|
| Aviso legal de zaragoza.es 🟢 | Reutilización permitida **para fines comerciales y no comerciales**. Condiciones: (1) no desnaturalizar el sentido de la información; (2) citar la fuente, p. ej. «Origen de los datos: Ayuntamiento de Zaragoza»; (3) mencionar la fecha de última actualización si consta en el original; (4) no indicar ni sugerir que el Ayuntamiento participa, patrocina o apoya la reutilización; (5) conservar los metadatos de fecha y condiciones. |
| Ordenanza de Gobierno del Dato 🟢 | Licencia por defecto de sus conjuntos de datos: **CC BY 4.0**; solo en casos justificados, condiciones adicionales. Reutilización de datos publicados: gratuita. |

**Implicaciones para el proyecto**
1. Publicar geometrías derivadas (edificios simplificados, grafo vial) con atribución es compatible con estas condiciones.
2. Lo que **no** proviene del Ayuntamiento (fases semafóricas sintéticas, carriles inferidos, señales de OSM) se etiqueta como dato propio/de otra fuente y **nunca** se atribuye al Ayuntamiento (condición 1 y 4).
3. La app muestra "Origen de los datos: Ayuntamiento de Zaragoza", la fecha de actualización de cada dataset y un aviso de que el Ayuntamiento no patrocina ni respalda el proyecto.
4. Simplificar o generalizar geometría es aceptable si no se altera su sentido; no se presenta como medición oficial.
5. Al descargar cada dataset se copia el **campo de licencia de su ficha** al `manifest.json`; si una ficha impusiera condiciones especiales, prevalecen.
6. Que el proyecto sea no comercial **no reduce** estas obligaciones, ni la atribución CC BY del CNIG, ni el *share-alike* de ODbL (OSM).

## 2. Fuentes descartadas o restringidas

| Fuente | Motivo |
|---|---|
| Teselas fotorrealistas 3D de Google (visor "Zaragoza 3D") | Prohíben almacenamiento/uso sin conexión, extracción y análisis automático; exigen clave y facturación 🟢. Solo fondo visual opcional, nunca fuente de datos. |
| "Modelado 3D de edificios" (dataset de 2012) | Solo 5 edificios en STL 🟢; sin utilidad para el conjunto. |
| Servicios en tiempo real del Ayuntamiento (semáforos/tráfico) | No necesarios; añadirían dependencia externa y CORS. |
| Cesium ion / Cesium World Terrain | Servicio externo con *token*; no se admite como dependencia esencial. |

## 3. Normativa y criterios

| ID | Documento | Uso | Estado |
|---|---|---|---|
| N-01 | **DGT — Criterios de calificación del examen práctico en vías abiertas, diciembre 2026** | Reglas del evaluador | 🟡 PDF oficial incluido en `docs/CRITERIOS_DE_CALIFICACION_DICIEMBRE_2026.pdf`; SHA-256 `d989b9824459c1975999edca5017a9948841c8c02d2ddc8bc04a7fc54ec60dba`; 16 filas confirmadas, transcripción global parcial (S-12) |
| N-02 | Reglamento General de Circulación (RD 1428/2003) y TRLTSV (RDL 6/2015) | Prioridades, señales, límites | 🟡 leer del BOE al implementar cada regla |
| N-03 | Reglamento General de Conductores (RD 818/2009) | Marco del examen | 🟡 |
| N-04 | Ordenanza municipal de circulación de Zaragoza | Zonas 30, carriles bici, estacionamiento | 🔴 localizar |
| N-05 | Límites urbanos genéricos (30 km/h en vías de un carril por sentido, 50 km/h con 2+ carriles por sentido) | Velocidad por defecto | 🟡 confirmar contra BOE antes de codificar |

## 4. Por fuente: sistemas de coordenadas y notas técnicas

- CRS de trabajo del pipeline: **ETRS89 / UTM 30N (EPSG:25830)** 🟡 (Zaragoza queda en la zona 30). El Ayuntamiento publica sus servicios en ETRS89 UTM30N 🟢.
- Alturas del LiDAR PNOA: ortométricas 🟡 → convertir a la referencia local del simulador (ENU) en el pipeline.
- Cada transformación de CRS debe quedar registrada en el manifiesto del dato (§5).

## 5. Manifiesto de procedencia (obligatorio por dato publicado)

Cada sector y capa publicada incluirá en `manifest.json`: ID de fuente (esta tabla), URL y fecha de descarga, hash SHA-256 del original, versión del pipeline, licencia, **texto de atribución exacto** y fecha de última actualización de la fuente. La aplicación mostrará las atribuciones agregadas en una pantalla "Créditos y datos".

## 6. Acciones pendientes (sin contacto con terceros)

1. Al descargar cada dataset municipal (S-01): copiar licencia y fecha de actualización de su ficha; comprobar si G-04 (CityGML) tiene volcado descargable (si no, se omite) y si G-01/G-02 tienen formato utilizable.
2. Plan B para edificios si alguna ficha restringe: Catastro INSPIRE + LiDAR PNOA (CC BY 4.0) generando LOD propios.
3. Revisión de ODbL (G-07) antes de publicar un grafo vial derivado de OSM: o se publica bajo ODbL con atribución, o se evita OSM como fuente de ese grafo. (Lectura de la licencia por el propietario; no requiere consulta externa.)
4. Confirmar en las fichas del CNIG las condiciones de G-08/G-09/G-10.

## Nota de la Fase 3 (06/12/2026): catálogo de señales y planes semafóricos
- **Catálogo de señales (verificado en fuentes web el 06/12/2026):** R-1 ceda el paso, R-2 stop, R-301 velocidad máxima, R-402 intersección de sentido giratorio obligatorio, S-13 situación de un paso para peatones. **Sin resolver:** S-30/S-31 (zona a 30 / fin) en el catálogo anterior frente a la reforma de 2025 (BOE-A-2025-12199), que parece reutilizar S-30 para «zona peatonal»; contrastar con el BOE.
- **G-12 (planes semafóricos de Zaragoza):** sigue sin localizarse; la Fase 3 usa planes de tiempo fijo **sintéticos**.

## Guía de faltas de terceros (ADR-0016)
- **Fuente:** https://misfaltasdeconducir.com/guia-fallos y una página por clave (`/fallo/<clave>-<slug>`), consultadas el 19–20/12/2026. Tercero, no oficial; dice basarse en el documento «Criterios de Calificación en Vías Abiertas» de la DGT de **septiembre de 2019**.
- **Uso:** origen provisional de las faltas no cotejadas; listas por gravedad (82 claves, 322 faltas), resumidas en `data/rules/dgt/guia-fallos-extraccion.txt`. El texto divulgativo no se usa. Las tres filas de calado indicadas en `docs/modules/dgt-evaluator.md` se han contrastado con el PDF oficial de diciembre de 2026.
- **Licencia/condiciones:** no se han revisado; se guardan descripciones resumidas, no el texto de la página.
- **Riesgos:** la guía puede divergir del PDF oficial vigente (versión de 2019 frente a la de dic-2026). S-12 sigue abierto hasta cotejar todas las filas; el informe identifica lo provisional.


## Capas municipales de Zaragoza integradas / preparadas (26/12/2026)

Los endpoints se descargan como GeoJSON en **ETRS89 / UTM 30N (EPSG:25830)**. El programa `scripts/geo/fetch-municipal-layers.mjs` pagina WFS 2.0, valida que la respuesta sea una `FeatureCollection`, comprueba el total anunciado por el servicio, calcula SHA-256 y solo escribe los archivos y `metadata.json` cuando las tres descargas terminan correctamente. `scripts/geo/integrate-municipal-layers.py` transforma los puntos a coordenadas locales del simulador, evita duplicados próximos con los puntos OSM y registra en `manifest.json` la procedencia y el resultado de integración.

| Capa | Catálogo / WFS | Última actualización indicada | Situación en este snapshot | Uso y cautelas |
|---|---|---:|---|---|
| Árboles protegidos | [Ficha 6786](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6786) · `infraestructuraverde:arbol_protegido` | 01/10/2026 · mensual | **Descargada e integrada: 24 entidades**. GeoJSON en `data/sources/zaragoza/arboles_protegidos.geojson`; hash y atribución en `metadata.json` y `public/city/manifest.json`. | Subconjunto protegido, no inventario completo. Los atributos disponibles incluyen especie, altura y diámetro de copa. |
| Arbolado en vía pública | [Ficha 6580](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6580) · `idezar_base:arboles_2022` | 31/12/2022 · no planificada | Endpoint WFS y descarga automática implementados; **no está descargada en este snapshot**. | Inventario general antiguo; no debe interpretarse como estado de arbolado actual sin contraste. |
| Paradas de autobús | [Ficha 4008](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/4008) · `movilidad:MU3_paradas_BUS` | 15/07/2025 · irregular | Endpoint WFS y descarga automática implementados; **no está descargada en este snapshot**. | Añade ubicación/nombre/código/sentido; no aporta por sí sola líneas, horarios ni posiciones en tiempo real. |

**Estado de acceso:** el WFS de árboles protegidos sí se pudo consultar y devolvió 24 entidades. Las otras dos capas están registradas con sus endpoints oficiales y el pipeline las descargará desde GitHub Actions; el entorno local de esta iteración no pudo resolver el host municipal para descargarlas directamente. No se fabrican entidades ni se simula una descarga satisfactoria.

**Atribución:** las capas municipales se publican con metadatos de fuente, fecha de actualización indicada en catálogo, CRS, URL WFS, número de entidades y SHA-256. Se conserva la fórmula de atribución exigida por el aviso legal municipal y se aclara que el Ayuntamiento no patrocina ni respalda el proyecto. Antes de redistribuir un snapshot actualizado, se debe conservar la ficha/licencia vigente de cada conjunto; no asumir que la licencia de un dataset es idéntica a la de otro.

## Mapa urbano (OSM) y regeneración

`scripts/geo/build-city.mjs` genera `public/city/` a partir de 64 consultas Overpass sectorizadas; incluye edificios, carreteras, puntos, vegetación, calmado de tráfico, agua, parques, aparcamientos, raíles y barreras. Los miembros exteriores e interiores de relaciones multipolígono se cosen antes de publicar; los patios se guardan como `holes`. El pipeline de reparación se ejecuta en este orden:

1. `repair-building-rings.mjs --apply`: cose fragmentos abiertos solo con el mismo ID OSM y extremos coincidentes.
2. `enrich.py`: descarga el MDT del IGN y datos de edificios del Catastro; genera `terrain.json` y aplica alturas catastrales.
3. `repair-geometries.py --apply`: limpia vértices repetidos, repara polígonos con GEOS `make_valid`, conserva patios válidos y elimina tramos de carretera con menos de dos puntos.
4. `fetch-municipal-layers.mjs`: obtiene y verifica los tres inventarios municipales.
5. `integrate-municipal-layers.py`: integra árboles y paradas evitando duplicados próximos.
6. `refresh-city-manifest.mjs` y `validate-city-data.mjs --strict`: recalculan hashes/totales, incluido el hash de `terrain.json`, y bloquean la publicación si falla la geometría, falta relieve, faltan parques/agua/árboles/farolas o no están registradas las tres capas municipales.

El snapshot local de esta fase contiene **316 sectores, 19.976 huellas de edificio, 46.168 vías y 12.221 puntos**, entre ellos 24 árboles protegidos municipales. La validación geométrica estricta pasa. Siguen ausentes **áreas y farolas**, y todavía no se han descargado los otros dos inventarios municipales en el snapshot local; por tanto, el modo `--strict` completo debe fallar hasta que se ejecute el workflow en un entorno con acceso a los servicios. El flujo no debe publicar un mapa incompleto.

## 3. Capas municipales adicionales detectadas (no integradas todavía)

| ID | Dataset | Estado de catálogo | Uso candidato |
|---|---|---|---|
| V-04 | [Palmeras de Zaragoza](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6781) | Público; última actualización indicada 01/10/2026; mensual; EPSG:25830 | Completar vegetación arbórea con tipo de especie y dimensiones si el WFS las expone |
| V-05 | [Arbustos topiaria de Zaragoza](https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6782) | Público; última actualización indicada 01/10/2026; mensual; EPSG:25830 | Setos y elementos ornamentales con geometría puntual; validar simbología y colisión por separado |

Ambas fichas anuncian distribución WFS en el workspace municipal de Infraestructura Verde. No se han descargado ni se contabilizan en el manifiesto de esta fase.

## 4. Modelos digitales del terreno (IGN/CNIG)

El `terrain.json` actual procede del WCS `Elevacion4258_25` y mantiene una malla de aproximadamente 25 m (720 × 630 celdas). Es suficiente como relieve base de la ciudad, pero **no resuelve la mejora de detalle del punto 245**.

El PNOA-LiDAR/CNIG publica productos de mayor resolución: MDT05 (5 m, primera cobertura), MDT02 (2 m, segunda cobertura 2015–2021) y MDT50 cm (0,5 m, tercera cobertura 2022–2025). La disponibilidad concreta por hoja debe comprobarse en el Centro de Descargas antes de seleccionar una cobertura para Zaragoza. No se debe reemplazar la malla actual por un único JSON de decenas de millones de celdas: la integración correcta debe recortar por hoja y crear teselas multinivel/LOD, conservar los CRS y datums verticales y diferenciar MDT (suelo) de MDS (edificios/vegetación).

Fuentes: [productos PNOA-LiDAR](https://pnoa.ign.es/pnoa-lidar/productos-a-descarga), [Centro de Descargas CNIG — modelos digitales de elevaciones](https://centrodedescargas.cnig.es/CentroDescargas/modelos-digitales-elevaciones).
