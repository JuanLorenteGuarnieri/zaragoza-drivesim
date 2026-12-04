# Inventario de fuentes geográficas y normativas

**Última verificación:** 03/12/2026. Leyenda: 🟢 comprobado en fuente primaria · 🟡 fuente secundaria · 🔴 sin comprobar.
**Regla:** ningún dato se publica en GitHub Pages hasta que su fila tenga la columna *Redistribución* resuelta (ver `docs/research/FEASIBILITY_REPORT.md` R1).

## 1. Fuentes candidatas

| ID | Fuente | Contenido | Formato | Cobertura | Licencia / condiciones | Redistribución | Papel |
|---|---|---|---|---|---|---|---|
| G-01 | Ayto. Zaragoza — Edificaciones 3D **LOD1** | Bloques extruidos desde huellas y alturas de Catastro INSPIRE Buildings 🟢 | Sin confirmar 🔴 | Término municipal 🟢 | Remite al aviso legal del Ayuntamiento 🟢 | **Pendiente** | Edificios de fondo/lejanía |
| G-02 | Ayto. Zaragoza — Edificaciones 3D **LOD2** | Cubiertas reales; Catastro INSPIRE + LiDAR PNOA 2023 🟢 | Catálogo indica "JSON" 🟢 (¿CityJSON?) 🔴 | Término municipal 🟢 | Ídem | **Pendiente** | Edificios principales |
| G-03 | Ayto. Zaragoza — Edificios singulares **LOD3** | 7 edificios (plantas, fachadas, ventanas) desde BIM/CAD 🟢 | Sin confirmar 🔴 | 7 edificios | Ídem | **Pendiente** | Hitos visuales (fase tardía) |
| G-04 | Ayto. Zaragoza — **BD CityGML** (PostGIS) | 39 045 edificios, 203 076 volúmenes 🟢 | Base de datos; ¿hay volcado descargable? 🔴 | Municipio | Ídem | **Pendiente** | Fuente semántica; solo si hay descarga |
| G-05 | Ayto. Zaragoza — **Red viaria INSPIRE TN-RO "Vías"** | 3 318 vías del callejero, nombre oficial y código local 🟢 | GML, ATOM, WFS (`idezar-sig.zaragoza.es/servicios/geoserver/tn-ro/wfs`) 🟢 | Municipio (bbox 41.45–41.81 N, −1.19–−0.68 E) 🟢 | Titular: Ayuntamiento; condiciones por leer 🟢 | **Pendiente** | Nombres y topología; ¿geometría de tramos? 🔴 |
| G-06 | IGN/CNIG — **Redes de Transporte** (INSPIRE) | Red lineal 3D nacional: viaria, ferrocarril… 🟢 | WFS/WMS (`servicios.idee.es`), descarga CNIG 🟢 | España | **CC BY 4.0** 🟢 | Permitida con atribución 🟢 | Red base alternativa/verificación |
| G-07 | **OpenStreetMap** | Carriles (`lanes`), `turn:lanes`, `maxspeed`, semáforos, pasos, STOP/ceda, aparcamiento… | PBF vía extractos (p. ej. Geofabrik) 🔴 | Global; completitud en Zaragoza 🔴 | **ODbL** 🟡 | **Share-alike sobre la base derivada** 🟡 → revisión jurídica | Atributos de carril y señalización |
| G-08 | **PNOA-LiDAR** 3.ª cobertura (Aragón, NPC02) | Nube de puntos clasificada | LAZ, hojas de 1×1 km 🟡 | Aragón 🟢 | CC BY 4.0 🟡 (confirmar en CNIG) | Con atribución 🟡 | Alturas, terreno, comprobación LOD2 |
| G-09 | CNIG — **MDT02/MDT05**, MDS02 (COG) | Modelos digitales de terreno/superficies 🟢 (MDS02 en COG) | GeoTIFF/COG | España | CC BY 4.0 🟡 | Con atribución 🟡 | Terreno y pendientes |
| G-10 | **PNOA ortofoto** | Imagen aérea | WMS/descarga CNIG | España | © IGN, CC BY 4.0 🟡 | Con atribución 🟡 | Digitalizar marcas viales (solo desarrollo) |
| G-11 | **Catastro INSPIRE** (edificios) | Huellas, plantas | GML | España | Uso libre citando a la DG del Catastro 🟡 | Con atribución 🟡 | Alternativa a G-01/G-02 |
| G-12 | Ayto. Zaragoza — indicadores de **gestión semafórica** | Nº de intersecciones semaforizadas, semáforos de vehículos/peatones/bicis 🟢 | Tablas | Municipio | Datos abiertos | Sí (indicadores) | **No** aporta ubicaciones ni fases |
| G-13 | Ayto. Zaragoza — inventario de **pasos de peatones** | 17 660 pasos catalogados (noticia, nov. 2026) 🟡 | ¿Publicado como dato abierto? 🔴 | Municipio | — | **Pendiente** | Solicitar a la Oficina Técnica de Gobierno del Dato |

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
| N-01 | **DGT — Criterios de calificación del examen práctico en vías abiertas, diciembre 2026** | Reglas del evaluador | 🟢 localizado y leído; transcripción pendiente (S-12) |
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

## 6. Acciones pendientes con terceros

1. Escribir a la Oficina Técnica de Gobierno del Dato (contacto en la ficha del dataset G-05) para: licencia exacta de LOD1/LOD2/CityGML y su redistribución en forma derivada; si existe volcado descargable de G-04; si hay inventario de semáforos/pasos de peatones/señalización vertical abierto o cedible; y si hay distribución en 3D Tiles.
2. Revisión jurídica de ODbL (G-07) respecto a publicar un grafo vial derivado.
3. Confirmar en el CNIG las condiciones de G-08/G-09/G-10.
