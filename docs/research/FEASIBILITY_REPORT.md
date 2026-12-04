# Informe de viabilidad técnica — Zaragoza DriveSim

**Fecha de la investigación:** 03/12/2026 · **Estado:** para revisión del propietario del proyecto.

## 0. Cómo leer este informe

Cada afirmación lleva un nivel de evidencia:

| Marca | Significado |
|---|---|
| 🟢 | Comprobado en una fuente primaria consultada el 03/12/2026 (enlaces en §9). |
| 🟡 | Fuente secundaria o conocimiento general **no** recomprobado aquí. Verificar antes de depender de ello. |
| 🔴 | Hipótesis. Solo una prueba de integración (spike, `docs/ROADMAP.md` Fase 0) puede confirmarla. |

**Estado de ejecución (04/12/2026):** el propietario informa —sin que yo pueda reproducirlo— de que `npm run ci` pasa en su equipo y de que el sondeo M0 funciona con `npm run dev` (ver `docs/research/SPIKE_RESULTS.md`). **Todavía no se ha desplegado en Pages, ni medido rendimiento, ni descargado datos de Zaragoza.** Ejecutado por mí en el entorno de trabajo (sin red): validación del workflow YAML, `resolveBase` y `check-dist-base.mjs` con tres casos sintéticos.

## 1. Veredicto

**Viable con condiciones.** El requisito de "100 % estático en GitHub Pages" es compatible con el producto, pero obliga a decisiones concretas: datos pre-procesados y troceados, simulación en el cliente, sin `SharedArrayBuffer` garantizado y con un presupuesto de ancho de banda ajustado.

| Capacidad | Veredicto | Condición clave |
|---|---|---|
| Aplicación estática en GitHub Pages con Actions | Viable 🟢 | Ninguna relevante. |
| Ciudad en 3D cargada por sectores | Viable con riesgo 🟡 | Licencia de redistribución de los datos y tamaño por sector. |
| **Red viaria a nivel de carril** | **Riesgo alto 🔴** | Ninguna fuente abierta localizada publica carriles; hay que derivarlos y curarlos. |
| **Semáforos con fases reales** | **Riesgo alto 🔴** | No se localizó inventario georreferenciado ni planes semafóricos abiertos. |
| Coche manual con embrague, calado y arranque en pendiente | Viable 🟡 | Modelo de transmisión propio; el motor físico aporta cuerpo rígido y colisiones. |
| Tráfico autónomo (IDM + cambio de carril) | Viable 🟡 | Presupuesto de agentes medido y niveles de detalle (LOD). |
| Peatones | Viable, alcance acotado 🟡 | Comportamiento sencillo; no multitudes densas. |
| Evaluador basado en criterios DGT | Parcialmente viable 🟢 | Criterios oficiales localizados; parte exige instrumentación virtual o heurísticos. |
| Instrucciones de examinador por voz | Incierto 🔴 | Calidad/disponibilidad de voces en español varía por navegador. |
| Conducción fiel a la ciudad entera | Fuera del primer hito | Se amplía por sectores tras validar la zona piloto. |

## 2. GitHub Pages

### 2.1 Límites 🟢

| Límite | Valor |
|---|---|
| Tamaño del sitio publicado | 1 GB como máximo |
| Repositorio fuente | 1 GB recomendado |
| Tiempo de despliegue | Expira a los 10 minutos |
| Ancho de banda | Límite **blando** de 100 GB/mes |
| Compilaciones | Límite blando de 10/hora; **no** aplica con workflow propio de Actions |
| Uso comercial | No permitido como alojamiento de negocio/SaaS comercial. **El proyecto es no comercial (decisión del propietario, 04/12/2026): no afecta** |
| Archivo individual en `git push` | Bloqueo a 100 MB (aviso a 50 MB) 🟡 (documentación de GitHub sobre ficheros grandes) |

### 2.2 Consecuencias de diseño

1. **Ancho de banda.** 100 GB/mes ÷ 50 MB por sesión ≈ **2 000 sesiones/mes**. Hay que fijar un presupuesto por sesión (propuesta: ≤ 15 MB hasta poder conducir, ≤ 60 MB por sesión típica), cachear de forma agresiva y planificar una CDN delante si el uso crece (GitHub la sugiere en su propia documentación 🟢).
2. **Sin cabeceras propias** 🟡. No se pueden fijar `COOP/COEP`, por lo que `SharedArrayBuffer` y la medición precisa de memoria no están garantizados. La arquitectura usa `postMessage` con `ArrayBuffer` transferibles (ADR-0004). Un service worker que inyecte cabeceras es una vía posible pero frágil; no se adopta.
3. **Caché no configurable** 🟡. Se asume la caché HTTP por defecto de Pages; los sectores se cachean en Cache API/IndexedDB con nombres por hash de contenido (ADR-0006).
4. **HTTP Range.** Pages sirve rangos y el ecosistema PMTiles lo usa en Pages 🟢. Hubo un fallo con Firefox y `Content-Encoding` en 2025 que el responsable de PMTiles daba por corregido en marzo de 2026 🟢 → se incluye en el spike S-03 en Chrome, Firefox y Safari.
5. **Condiciones de uso.** El proyecto es gratuito y no comercial (decisión del propietario, 04/12/2026), por lo que encaja en las condiciones de Pages. Si cambiara ese carácter habría que reconsiderar el alojamiento.
6. **Despliegue.** Vite + GitHub Actions con `base` explícita. El workflow del repositorio fija las acciones por *commit SHA* tal como figuran en la guía oficial de Vite (checkout, setup-node, configure-pages, upload-pages-artifact, deploy-pages) 🟢.

### 2.3 Cómo servir datos 3D voluminosos

| Opción | Evaluación |
|---|---|
| A. Binarios en el repositorio | Infla el historial; límite de 100 MB/archivo. Solo para fixtures pequeños. |
| B. Generar en CI desde las fuentes | Reproducible, pero depende de la disponibilidad de portales externos en cada build. Útil como verificación puntual. |
| C. Git LFS | Cuotas propias; no es un caso de uso cómodo para Pages 🟡. No recomendada. |
| **D. *Release assets* + CI que los incorpora al artefacto de Pages** | **Recomendada.** Los datos procesados viven como activos de una *release* versionada (`data-vX.Y.Z`); el job de build los descarga por etiqueta fija, verifica checksums y los copia a `dist/data/`. El cliente solo habla con Pages (sin CORS ni redirecciones). Límite por activo de una release: 2 GiB 🟡. |
| E. Cliente descarga directo de la release | CORS y redirecciones no verificados 🔴. No recomendada. |
| F. CDN/almacenamiento externo | Último recurso y opcional; añade dependencia (requisito: justificar). |

**Presupuesto propuesto:** sitio publicado ≤ 600 MB (60 % del límite); primer hito ≤ 60 MB 🔴 (a medir).

## 3. Datos geográficos de Zaragoza

Detalle completo en `docs/DATA_SOURCES.md`. Conclusiones:

- **"Gemelo Digital":** el catálogo de datos abiertos del Ayuntamiento (vía datos.gob.es) lista modelos 3D de edificios en LOD1 (a partir de Catastro INSPIRE), LOD2 (cubiertas reales a partir de Catastro y LiDAR PNOA 2023), LOD3 (7 edificios singulares) y una base de datos CityGML en PostGIS con 39 045 edificios y 203 076 volúmenes 🟢. **No localicé una distribución pública en 3D Tiles** 🟢 (ausencia en la búsqueda; no prueba que no exista). El visor "Zaragoza 3D" del Ayuntamiento es el visor fotorrealista de Google 🟢, **no utilizable** como base (§3.1).
- **Red viaria INSPIRE TN-RO:** el Ayuntamiento publica "Vías" (3 318 vías del callejero) en GML, ATOM y WFS, creado el 15/06/2026 con actualización "no planificada" 🟢. La ficha habla de denominación oficial y código de vía; **si incluye geometría de tramos, carriles o sentidos hay que comprobarlo** (S-02). La Red de Transporte del IGN (INSPIRE, CC BY 4.0) aporta una red lineal 3D nacional 🟢.
- **Carriles, marcas y señales:** ninguna fuente localizada los publica a nivel de carril. Se derivarán de OpenStreetMap, ortofoto PNOA y curación manual en la zona piloto 🔴.
- **Semáforos:** el Ayuntamiento publica indicadores agregados (nº de intersecciones y semáforos) 🟢, no ubicaciones ni fases. Posiciones desde OSM; fases sintéticas documentadas como limitación. Por decisión del propietario **no se contactará con el Ayuntamiento**: ubicaciones desde OSM y ortofoto, fases sintéticas.
- **Terreno y LiDAR:** la 3.ª cobertura PNOA-LiDAR de Aragón (nivel NPC02) figura como publicada en el CNIG 🟢; licencia CC BY 4.0 según fuente secundaria 🟡 (confirmar en el CNIG).
- **Licencias (resuelto por lectura de las condiciones publicadas, 04/12/2026):** el aviso legal del Ayuntamiento permite reutilizar sus documentos **con fines comerciales y no comerciales** bajo cuatro condiciones: no desnaturalizar el sentido, citar la fuente, mencionar la fecha de última actualización y no sugerir que el Ayuntamiento participa o patrocina 🟢. Su ordenanza de Gobierno del Dato fija **CC BY 4.0** como licencia por defecto de sus conjuntos de datos, con excepciones justificadas 🟢. Redistribuir geometrías derivadas con atribución es, por tanto, compatible; falta solo copiar el campo de licencia de la ficha de cada dataset al descargarlo (S-01, sin contacto con terceros). Detalle en `docs/DATA_SOURCES.md` §1.1.

### 3.1 Por qué se descartan las teselas fotorrealistas de Google como base

Las políticas de Map Tiles API prohíben el uso sin conexión y el almacenamiento no autorizado, restringen su uso a visualización (sin análisis automático ni extracción de objetos) y exigen atribución 🟢; además requieren clave de API y facturación 🟢. Chocan con "sin secretos en el frontend", con la derivación de geometría vial y con la independencia de servicios externos. Quedan como **posible fondo visual opcional** (decisión futura), nunca como fuente de datos.

## 4. Motores gráficos y físicos

### 4.1 Renderizado y geoespacial

| Criterio | Three.js | Babylon.js | CesiumJS |
|---|---|---|---|
| Marco de referencia | Local; tú decides (ENU) | Local | Globo/ECEF de doble precisión 🟡 |
| 3D Tiles | Vía `3d-tiles-renderer` (NASA-AMMOS, Apache-2.0) 🟢 | Misma librería, soporte Babylon 🟢 | Nativo 🟡 |
| Utilidades de marco ENU | Incluidas en `3d-tiles-renderer` 🟢 | — | Nativas 🟡 |
| WebGPU | Renderer WebGPU disponible 🟡 | Soporte propio 🟡 | Solo WebGL 🟡 |
| Física integrada | No | Plugin Havok 🟢 | No |
| Peso / control del bucle | Bajo, control total | Medio | Alto, bucle propio 🟡 |
| Adecuación a "conducir a nivel de calle" | Alta 🔴 | Alta 🔴 | Media-baja 🔴 |

**Selección provisional (ADR-0003):** Three.js + cargador propio de sectores; `3d-tiles-renderer` solo si se publica un tileset. **Finalista alternativo:** Babylon.js. **CesiumJS**, descartado salvo que el spike S-04 demuestre lo contrario: sus fortalezas (globo, terreno mundial, georreferenciación) aportan poco a una ciudad en coordenadas locales, y su marco ECEF complica la integración con física en coordenadas locales. Es una decisión de *ajuste*, no de calidad. **No se descarta por popularidad; se decide por prueba.**

### 4.2 Física

| Motor | Aporta | Límites / dudas |
|---|---|---|
| **Rapier** (Rust/WASM, bindings JS oficiales) | Cuerpo rígido, colisiones, consultas espaciales, controlador de vehículo por raycast portado de `btRaycastVehicle` 🟢 | El controlador modela el vehículo como un solo cuerpo con ruedas por raycast; **no** modela embrague, caja ni calado 🟢. Precisión de 32 bits en la build estándar 🟡. |
| **Havok** (MIT, WASM, plugin Babylon) | Motor de nivel profesional, gratuito incluso comercial 🟢 | Controlador de vehículo de alto nivel no verificado 🔴. Atado a Babylon en la práctica. |
| **Jolt** (MIT) | `WheeledVehicleController` con motor, transmisión **manual/automática**, fricción de embrague y diferenciales 🟢 | Existencia y madurez de los *bindings* WASM/JS para vehículos no verificadas 🔴. Embrague modelado de forma viscosa; el calado habría que añadirlo. |
| Ammo.js / cannon-es | Alternativas conocidas | Mayor peso o menor rendimiento 🟡. Sin ventaja clara. |

**Selección provisional (ADR-0005):** Rapier como motor de cuerpo rígido/colisión + **modelo propio** de motor, embrague, caja, diferencial y neumáticos (`docs/modules/vehicle-physics.md`). Spike S-05 compara contra Jolt y contra el controlador de raycast de Rapier.

### 4.3 WebGL2 frente a WebGPU

WebGPU se entrega por defecto en Chrome, Edge, Firefox y Safari desde noviembre de 2025, **pero** en Linux y Android hay cobertura parcial, y en Firefox/Linux sigue en versiones preliminares 🟢. Un estudio de terceros sitúa el uso efectivo muy por debajo de la compatibilidad teórica 🟡. **Decisión:** WebGL2 es la ruta base y obligatoria; WebGPU solo como mejora opcional detrás de detección de capacidades. Ningún requisito funcional puede depender de WebGPU.

## 5. Tráfico y peatones (resumen)

IDM para seguimiento, MOBIL para cambio de carril, reglas de prioridad por áreas de conflicto, semáforos de tiempo fijo, simulación por niveles (física cercana / carril 1-D intermedia / oculta). Presupuesto de agentes **por medir** (S-08, S-09). Detalle en `docs/modules/traffic-pedestrians.md`.

## 6. Evaluador DGT (resumen)

Los criterios oficiales vigentes están publicados por la DGT (**documento de diciembre de 2026**, enlazado desde la página del examen práctico, actualizada el 01/12/2026) 🟢. Varias webs de autoescuelas aún citan la versión de marzo de 2026; **no deben usarse como fuente**. El baremo es: 1 eliminatoria, o 2 deficientes, o 1 deficiente + 5 leves, o 10 leves → *No apto*; tiempo mínimo de circulación 25 min para el permiso B 🟢. El extractor de texto del PDF pierde la alineación de columnas (E/D/L), así que la tabla de reglas debe transcribirse con verificación visual (S-12). Detalle en `docs/modules/dgt-evaluator.md`.

## 7. Riesgos principales

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R1 | Alguna ficha de dataset impone condiciones especiales que impidan redistribuir geometrías derivadas | Baja | Medio | Leer la ficha de cada dataset (S-01); plan B con Catastro INSPIRE + LiDAR PNOA (CC BY 4.0) para edificios, sin depender de los LOD municipales. |
| R2 | No existen datos a nivel de carril; coste de curación manual | Alta | Alto | Zona piloto pequeña; herramienta de curación asistida; sobrescrituras YAML versionadas. |
| R3 | OSM (ODbL) obliga a publicar la base derivada bajo ODbL | Media | Medio | Revisión jurídica; publicar el grafo vial derivado bajo ODbL con atribución, o evitar OSM como fuente. |
| R4 | Ancho de banda de Pages agotado | Media | Medio | Presupuesto por sesión, caché por hash, CDN opcional. |
| R5 | Modelo de embrague inestable o poco "sensible" con teclado | Media | Alto | Prototipo en Node (S-06); asistentes de entrada; soporte futuro de mando/volante. |
| R6 | Rendimiento insuficiente en GPU integrada | Media | Alto | Presupuestos y escalera de degradación (`docs/PERFORMANCE.md`). |
| R7 | Evaluación con criterios subjetivos ("obstaculizando", "inseguridad") | Alta | Medio | Operacionalizar con umbrales calibrables; marcar como heurístico; no presentar como oficial. |
| R8 | Almacenamiento local expulsado por el navegador | Media | Medio | `navigator.storage.persist()`, exportación periódica sugerida. |
| R9 | Fallo de Range/gzip en Firefox sobre Pages | Baja | Medio | S-03; evitar compresión implícita de binarios. |
| R10 | Voz española insuficiente | Media | Bajo | Texto + audio pregrabado como alternativa. |

## 8. Estado de evidencia

**Demostrado en fuentes:** límites de Pages; guía oficial de Vite/Actions; existencia de los datasets LOD1/LOD2/LOD3/CityGML y TN-RO municipales; criterios DGT de diciembre de 2026; controlador de vehículo de Rapier; soporte de Babylon en `3d-tiles-renderer`; licencia MIT de Havok y Jolt; estado de WebGPU.
**Ejecutado aquí:** solo las tres comprobaciones de scripts descritas en §0.
**Hipótesis (todo lo demás):** rendimiento, realismo físico, calidad de los datos, tamaños por sector, comportamiento de Pages en la práctica (Range, MIME de `.wasm`, cabeceras), licencias de redistribución.

## 9. Fuentes consultadas (03/12/2026)

- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- Vite, despliegue estático: https://vite.dev/guide/static-deploy
- PMTiles y Firefox/Pages: https://github.com/protomaps/PMTiles/issues/584
- Ayuntamiento de Zaragoza, TN-RO Vías: https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6061
- Catálogo datos.gob.es (LOD1/LOD2/LOD3/CityGML Zaragoza): https://datos.gob.es/en/catalogo/conjuntos-datos?theme_en=Town+planning+and+infrastructures
- Visor genérico y Zaragoza 3D: https://www.zaragoza.es/sede/portal/espacio-de-datos/herramientas/visor-generico
- Aviso legal de zaragoza.es: https://zaragoza.es/sede/portal/aviso-legal
- Redes de Transporte (IGN): https://centrodedescargas.cnig.es/CentroDescargas/redes-transporte
- Novedades CNIG (LiDAR 3.ª cobertura Aragón): https://centrodedescargas.cnig.es/CentroDescargas/novedades
- Google Map Tiles API Policies: https://developers.google.com/maps/documentation/tile/policies
- Rapier, controlador de vehículo: https://rapier.rs/docs/user_guides/templates/vehicle_controller
- Jolt, transmisión: https://jrouwe.github.io/JoltPhysics/class_vehicle_transmission_settings.html
- Havok en Babylon.js: https://documentation-epx38z8s4-babylonjs.vercel.app/features/featuresDeepDive/physics/havokPlugin
- 3d-tiles-renderer: https://github.com/NASA-AMMOS/3DTilesRendererJS
- Estado de WebGPU: https://github.com/gpuweb/gpuweb/wiki/Implementation-Status
- DGT, examen práctico en vías abiertas y criterios (dic. 2026): https://www.dgt.es/nuestros-servicios/permisos-de-conducir/obtener-un-nuevo-permiso-de-conducir/examen-practico/index.html
