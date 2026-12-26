# Zaragoza DriveSim v5 — auditoría e implementación

**Revisión:** 26/12/2026  
**Base:** archivo `zaragoza-drivesim-v5.zip` aportado para esta iteración.  
**Alcance:** auditoría estática del repositorio y datos publicados, correcciones de alta prioridad que pueden implementarse sin descargar fuentes externas ni ejecutar un navegador real.

## Resultado ejecutivo

Esta entrega es una **primera iteración de saneamiento**, no la implementación completa de los 336 puntos del inventario de realismo. El proyecto ya contiene subsistemas que la lista describe como ausentes (motor físico `sim-core`, evaluador extenso, renderizado 3D de capas urbanas, audio Web Audio básico, ciclo horario/clima y streaming por sectores); el problema principal es que el visor de ciudad no los integra todos y que los datos publicados no alimentan varias capas.

Se corrigieron problemas que podían invalidar la geometría, los metadatos de publicación y las colisiones. Se añadieron validadores para que estos errores sean detectables en la regeneración. Se actualizaron los límites normativos del catálogo DGT para no confundir filas cotejadas oficialmente con datos heredados de una guía secundaria.

## Cambios realizados

### 1. Datos geográficos y pipeline

- Se añadió el cosido de segmentos de multipolígonos por ID OSM y extremos coincidentes antes de asignarlos a sectores. Se conservan anillos exteriores e interiores; no se conectan objetos distintos solo por compartir una coordenada.
- Se incorporó una migración sobre los datos v5 existentes. El resultado fue **3.262 anillos reconstruidos a partir de 15.919 fragmentos abiertos**, sin fragmentos abiertos restantes. La migración es idempotente: una segunda ejecución no vuelve a modificar la geometría.
- El snapshot actualizado contiene **19.976 huellas de edificio, 46.168 vías y 12.221 puntos** en 316 sectores; incluye 24 árboles protegidos del WFS municipal.
- La revisión de la Fase A (ver `docs/FASE_A_DATOS_GEOGRAFICOS_26-12-2026.md`) reprodujo desde el ZIP original la limpieza de los 103 contornos que el validador marcaba inicialmente. El problema dominante eran vértices consecutivos redundantes; los casos restantes se procesaron con GEOS `make_valid`. El modo `--strict-geometry` pasa y la segunda ejecución no modifica geometrías.
- Se limpiaron dos tramos viales y se eliminó un registro degenerado de un punto. Los sectores mantienen **0 áreas** y **0 farolas**: la regeneración OSM sigue pendiente.
- `footprints.ts` ahora preserva patios interiores, limpia duplicados adyacentes, reconstruye fragmentos compatibles y descarta contornos inválidos o duplicados.
- El generador OSM conserva más etiquetas útiles: anchuras, carriles y giros por carril, firme, aceras, aparcamiento, accesos, puentes/túneles/capas, arbolado, calmado de tráfico, mobiliario, agua y áreas verdes. También incorpora el cosido de miembros de relaciones.
- Se añadió `refresh-city-manifest.mjs`, que vuelve a calcular tamaños, SHA-256 y totales después de editar sectores. `enrich.py` lo hace al terminar el enriquecimiento catastral.
- Se añadió `validate-city-data.mjs`, con modo normal y modo estricto. Comprueba manifiesto, ficheros, bytes, hashes, arrays, coordenadas, anillos, carreteras y capas. El workflow `city-data.yml` lo ejecuta antes de publicar.

### 2. Tráfico y colisiones

- Los vehículos del tráfico ya no se representan como peatones circulares: se modelan como cajas orientadas (OBB) de 4,2 × 1,8 m.
- Se aplica detección SAT sobre los ejes de ambas cajas, con orientación y velocidad relativa. Se evita el falso impacto que podía producirse por el solapamiento de las cajas AABB.
- Los vehículos ajenos siguen siendo cinemáticos: la respuesta física modifica el coche del jugador, pero no resuelve todavía el impulso recíproco del vehículo NPC. No es una simulación dinámica de dos coches.
- Los agentes que alcanzan un extremo sin continuación legal se detienen en el extremo en lugar de desaparecer bruscamente.
- El generador de tráfico usa una semilla reproducible y expone densidad configurable (hasta 80 coches y 100 peatones en la API de la flota/escena).
- Se añadieron pruebas unitarias para la caja orientada, el caso de AABB solapadas sin impacto OBB, la semilla y el final de vía. No se pudieron ejecutar los tests Vitest completos en este entorno por la ausencia de dependencias instaladas.

### 3. Criterios DGT

- Se incorporó al repositorio el PDF oficial de criterios de diciembre de 2026 y su SHA-256.
- Se han cotejado visualmente 16 filas y se han marcado como confirmadas. Las tres filas de calado revisadas son `13.1.5-L4`, `13.2.1-L2` y `13.2.2-L1`, todas leves; la referencia anterior a 13.1.2 era incorrecta para esas faltas.
- El catálogo contiene 322 reglas: **16 confirmadas por el documento oficial y 306 heredadas provisionalmente de una guía de terceros**. La transcripción global sigue marcada como parcial.
- La generación y validación del JSON de reglas se ejecuta correctamente. La cobertura refleja 120 detectadas, 168 no soportadas, 8 event-driven y 26 no aplicables.

### 4. Documentación y fuentes

- Se actualizaron `PENDING.md`, `DATA_SOURCES.md`, `docs/modules/collision.md` y `docs/modules/dgt-evaluator.md`.
- En la Fase A posterior se incorporó el snapshot municipal de 24 árboles protegidos y se añadieron los descargadores WFS para arbolado general y paradas de autobús. Estos dos últimos inventarios siguen pendientes de descarga local por la limitación de acceso al dominio IDEZar.

## Verificaciones ejecutadas

| Verificación | Resultado | Alcance / límite |
|---|---|---|
| `node --check` en scripts geo modificados | OK | Sintaxis JS/MJS. |
| `python -m py_compile scripts/geo/enrich.py` | OK | Sintaxis Python. |
| `node scripts/geo/validate-city-data.mjs --strict-geometry` | OK | 316 sectores; manifiesto, tamaños, SHA-256 y geometrías válidas. Avisa de la ausencia de áreas y farolas. |
| `node --experimental-strip-types --no-warnings scripts/validate-rules.mjs` | OK | 322 reglas; 16 confirmadas oficialmente; transcripción parcial. |
| Prueba aislada de colisiones en Node | OK | Impacto OBB y velocidad relativa; también se comprobó un falso positivo AABB/OBB. No equivale a la suite completa. |
| Vitest / TypeScript completo / build Vite | **No ejecutado** | El `node_modules` del entorno está incompleto: faltan `vitest` y `three`, entre otras dependencias; la instalación completa no pudo obtenerse por falta de acceso de red desde el entorno. |
| Chrome / Firefox / Safari / WebGL | **No ejecutado** | Requiere navegador y prueba de ejecución real. |
| Regeneración con Overpass / datos municipales | **No ejecutada** | Requiere conectividad desde el runner y validación de los ficheros de origen/licencias. |

## Carencias importantes que siguen abiertas

1. **Datos de la ciudad:** 0 áreas, 0 árboles y 0 farolas en los sectores entregados. El código de renderizado no sustituye la descarga de esas capas.
2. **Geometría:** 103 huellas cerradas inválidas siguen presentes en bruto y se filtran al renderizar. Hay que corregirlas con una regla topológica revisable y comparar con la fuente, no solo cerrarlas artificialmente.
3. **Cruces y carriles:** todavía no hay un grafo de movimientos completo derivado de `lanes`, `turn:lanes`, restricciones de giro y prioridades. Las líneas de detención y los ciclos semafóricos siguen siendo aproximaciones; la señalización no debe generarse por simple proximidad.
4. **Integración de conducción:** el visor urbano usa un tráfico y un evaluador propios y simplificados. Falta integrar `sim-core` de forma coherente con la geometría de carriles, semáforos y reglas reales.
5. **Vehículos NPC:** aún no hay resolución dinámica recíproca, cambio de carril MOBIL completo, trayectorias curvas de intersección ni modelos robustos de glorietas e incorporación.
6. **Peatones y movilidad:** falta malla articulada, animaciones sin deslizamiento, aceras navegables derivadas de geometría real, ciclistas y patinetes.
7. **Física del vehículo:** embrague progresivo, sincronizadores, suspensión por rueda, contacto y deformación de neumáticos, ABS/ESP/TCS, fuerzas de viento y validación contra mediciones reales.
8. **Cabina y periféricos:** interior modelado, cuadro real, retrovisor derecho, puntos ciegos, pedales/palanca animados, Gamepad API, volante y pedales con calibración.
9. **Audio y assets:** audio actual básico no equivale a motor multicapa, audio espacial, rodadura por superficie ni librería de sonidos grabados; faltan modelos de vehículos, autobuses, edificios singulares y mobiliario con licencia verificada.
10. **Realismo urbano:** faltan puentes/túneles/cauces detallados, hitos de Zaragoza, fachadas/tejados, señalización contrastada con el RD 465/2025, marcas viales y planes semafóricos reales.
11. **Rendimiento:** faltan presupuestos medidos de FPS/memoria/draw calls, pruebas largas y validación en equipos modestos.
12. **Producto de aprendizaje:** falta completar rutas y exámenes en calles reales, navegación por voz, mapa de inicio, informes ligados a faltas y repetición de recorridos.

## Secuencia recomendada para la siguiente iteración

### Fase A — Datos urbanos publicables y geometría (parcialmente implementada)
1. **Hecho:** reparar multipolígonos y geometrías; la validación geométrica estricta pasa.
2. **Hecho parcialmente:** snapshot oficial de 24 árboles protegidos; pipeline WFS listo para arbolado general y paradas.
3. **Pendiente:** ejecutar el workflow desde GitHub Actions para descargar capas OSM completas, áreas, farolas y los dos datasets municipales restantes.
4. **Criterio de cierre:** `validate-city-data.mjs --strict` debe pasar en el runner; si falta un área, farola, fuente, entidad WFS o geometría, no se publica.

### Fase B — Modelo topológico de circulación
1. Generar el grafo de carriles y conectores de giro a partir de la cartografía enriquecida.
2. Construir polígonos de intersección, medianas, aceras, bordillos, isletas y pasos peatonales sobre geometría compartida.
3. Agrupar semáforos por aproximación y movimiento compatible; introducir fases peatonales y giros protegidos solo con datos o inventario contrastado.
4. Usar ese único grafo en tráfico, señalización, colisiones y evaluación.

### Fase C — Conducción y evaluación en ciudad
1. Integrar `sim-core` con la ciudad por adaptadores explícitos, sin mantener dos fuentes de verdad de velocidad/carril/semáforo.
2. Completar las reglas de observación, prioridades, distancias, rotondas, estacionamiento y maniobras.
3. Calibrar umbrales con recorridos repetibles y, más adelante, instructores; mantener los criterios no calibrados marcados como formativos.

### Fase D — Controles y percepción del coche
1. Terminar el modelo del vehículo (embrague, motor, suspensión y neumáticos) y definir una API de entrada abstracta.
2. Implementar teclado, mando y volante/pedales con calibración, luego cabina, espejos y ángulos muertos.
3. Validar audio, vibración y cámara en el mismo ciclo físico.

### Fase E — Mundo visual y validación
1. Árboles, farolas, vehículos aparcados, autobuses, señalización, hitos, fachadas y agua con fuentes/licencias registradas.
2. LOD, culling, compresión y budgets de rendimiento.
3. Capturas automáticas en ubicaciones de referencia y pruebas largas en Chrome/Firefox/Safari y hardware real.

## Comandos de validación añadidos

```bash
npm run city:validate
npm run city:validate:strict
npm run city:repair
npm run rules:validate
```

`city:validate` comprueba integridad estructural. `city:validate:geometry` añade geometría estricta y pasa sobre el snapshot actual. `city:validate:strict` también exige parques, agua, árboles, farolas y los tres inventarios municipales, por lo que **se espera que todavía falle** con los datos del snapshot local. `city:repair` reconstruye anillos, limpia geometrías y actualiza el manifiesto. El estado actualizado y los resultados de la Fase A están en `docs/FASE_A_DATOS_GEOGRAFICOS_26-12-2026.md`.
