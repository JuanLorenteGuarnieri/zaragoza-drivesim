# Inventario de fuentes geográficas y normativas

**Última verificación:** 03/12/2026. Leyenda: 🟢 comprobado en fuente primaria · 🟡 fuente secundaria · 🔴 sin comprobar.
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
| N-01 | **DGT — Criterios de calificación del examen práctico en vías abiertas, diciembre 2026** | Reglas del evaluador | 🟢 localizado y leído; **transcripción parcial (S-12 abierto, ADR-0015)**: 14 reglas confirmadas, 26 provisionales. Página: `dgt.es/.../examen-practico/`; la versión de dic-2026 y el `sha256` del PDF no están verificados |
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
- **Uso:** solo las listas de faltas por gravedad (82 claves, 322 faltas), resumidas en `data/rules/dgt/guia-fallos-extraccion.txt`. El texto divulgativo no se usa.
- **Licencia/condiciones:** no se han revisado; se guardan descripciones resumidas, no el texto de la página.
- **Riesgos:** la guía puede divergir del PDF oficial vigente (versión de 2019 frente a la de dic-2026). S-12 sigue abierto.

## Mapa urbano (OSM)
`scripts/geo/build-city.mjs` genera `public/city/` (sectores de 1 km, ODbL, atribución obligatoria en la interfaz). Se ejecuta con el workflow manual `city-data.yml`; después hay que lanzar el despliegue a mano. Alturas sin dato: 9 m (`estimated`). Sin relieve ni fases semafóricas.
