# Plan de rendimiento

**Todas las cifras son presupuestos propuestos (hipótesis), no resultados.** Se medirán en la Fase 0/1 y se actualizará este documento con datos reales.

## 1. Equipos de referencia (a definir con el propietario)
| Perfil | Ejemplo | Objetivo |
|---|---|---|
| Alto | Portátil/PC con GPU dedicada | 60 fps, calidad alta |
| Base | Portátil con GPU integrada reciente, 1080p | ≥ 30 fps, calidad baja/media |

## 2. Presupuestos
| Recurso | Presupuesto propuesto |
|---|---|
| Fotograma (60 fps) | 16,6 ms: JS hilo principal ≤ 6 ms, render ≤ 8 ms |
| Física del vehículo (worker, 120 Hz) | ≤ 1,5 ms por paso |
| Tráfico (20 Hz) / peatones (10 Hz) | ≤ 3 ms / ≤ 1 ms por tick |
| Transferencia hasta poder conducir | ≤ 15 MB |
| Transferencia por sesión típica | ≤ 60 MB (≈ 1 600 sesiones/mes dentro del límite blando de 100 GB de Pages) |
| Sector (comprimido) | ≤ 1,5 MB (todas las capas) |
| Sitio publicado | ≤ 600 MB (límite duro de Pages: 1 GB) |
| Memoria de la pestaña | Tope por perfil (p. ej. ≤ 1 GB alto / ≤ 600 MB base) |
| Llamadas de dibujo / triángulos visibles | ≤ 1 500 / ≤ 3 M (alto); ≤ 800 / ≤ 1 M (base) |
| Parada del hilo principal por carga de sector | ≤ 50 ms |

## 3. Técnicas planificadas
Física y simulación en **worker** con paso fijo; render interpolado; **instanciado** para agentes y mobiliario; Meshopt/Draco y KTX2; sectores con hash de contenido y caché; evicción LRU; LOD de agentes (`traffic-pedestrians.md`); rejilla espacial; buffers transferibles; sin asignaciones por fotograma en el camino caliente.

## 4. Escalera de degradación automática
1. Reducir densidad de tráfico/peatones. 2. Reducir distancia de carga y sombras. 3. Bajar resolución de render (escala de píxel). 4. Desactivar efectos opcionales/WebGPU. 5. Aviso al usuario con ajustes manuales.

## 5. Medición
`performance.mark/measure` en el bucle (física, tráfico, render, decodificación); contador de fps y percentiles p95/p99 de tiempo de fotograma; trazas de Chrome vía Playwright; escenarios de benchmark reproducibles (ruta grabada a 50/90 km/h; densidades 0/50/100 %). **Nota:** `measureUserAgentSpecificMemory` exige aislamiento cross-origin y no está disponible en Pages; se usará `performance.memory` (solo Chromium, no estándar) y estimaciones propias.

## 6. Registro de resultados
Tabla fechada por commit y equipo en este documento (pendiente de la primera medición).

## Mediciones de la Fase 4 (tráfico y peatones) — Node, malla sintética
⚠ Medidas en **Node** (no en un navegador ni en un worker), sobre la malla sintética de 30 cruces, con la máquina de desarrollo. Son una cota inferior del coste real en un worker de navegador; **S-08 y S-09 siguen pendientes** de ejecutarse allí.

| Escenario | Coste medio por paso (20 Hz) | Presupuesto 🟡 |
|---|---|---|
| 200 vehículos, sin peatones | ≈ 0,3–0,4 ms | ≤ 3 ms |
| 200 vehículos + 100 peatones | ≈ 0,75–0,85 ms | ≤ 3 ms tráfico + ≤ 1 ms peatones |
| 200 vehículos + 150 peatones | se imprime en `acceptance.test.ts` (`[rendimiento] …`) y se exige < 3 ms de media y < 6 ms en el percentil 95 | — |

El **gobernador** (`traffic/governor.ts`) reduce el objetivo de vehículos y peatones, apaga los cambios de carril y reduce el radio de detalle cuando la media móvil del coste supera el presupuesto de forma sostenida (5 niveles; ver ADR-0014). Probado con un reloj de coste falso; no se ha observado en ejecución real porque en Node el coste nunca se acerca al presupuesto.
