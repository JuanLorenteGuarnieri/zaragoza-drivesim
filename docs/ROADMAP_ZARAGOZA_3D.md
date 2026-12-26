# Zaragoza 3D: análisis y hoja de ruta (diciembre 2026)

## Estado medido (`public/city`)
| Dato (calzadas: 16.254 tramos) | Cobertura |
|---|---|
| Límite de velocidad etiquetado | 48 % |
| Número de carriles | 61 % |
| Nombre | 60 % |
| Señales/semáforos con orientación (de 3.732) | 22 % |
| Edificios con altura de Catastro (de 32.633) | 51 % |
| Puentes / túneles | 376 / 156 |

## Problemas, por impacto
1. **Puentes** sobre el Ebro y pasos elevados siguen el terreno (MDT): la calzada se hunde.
2. **Túneles** no se dibujan ni se pueden conducir.
3. **Cruces:** sin conectores de carril, prohibiciones de giro ni flechas; las marcas se solapan.
4. **Semáforos:** ciclo único inventado, sin fases de peatones ni flechas.
5. **Dos sistemas paralelos:** `src/city` no usa `sim-core/road`, el motor de reglas ni el evaluador DGT ya probados.
6. **Normativa:** revisar el RD 518/2026 (reforma del RGC de junio de 2026) antes de dar por bueno el evaluador.
7. Bordillos sin colisión; cambios de carril del tráfico solo en giros; sin luces, intermitentes ni claxon visibles en la ciudad.

## Hecho en esta iteración
- Búsqueda de calles con rejilla espacial (antes 3,9 ms por consulta, varias por fotograma).
- Límite genérico del art. 50 RGC donde falta (20/30/50), marcado como inferido (línea discontinua en la señal).
- Minimapa con sentidos únicos, nombre de calle y límite.
- Líneas de detención en semáforos, STOP y ceda el paso.
- Soporte de ríos, parques, árboles, farolas y reductores (requiere regenerar datos).

## Hoja de ruta
| Fase | Contenido | Criterio de aceptación |
|---|---|---|
| A. Geometría | Tableros de puente por cadena de tramos y nivel (`layer`); túneles | Cruzar el puente de Santiago sin desnivel |
| B. Cruces | Descargar `turn:lanes` y relaciones `restriction`; conectores y flechas; recorte de marcas | Ningún giro prohibido en el área piloto (Centro) |
| C. Semáforos | Grupos y fases por cruce, peatonales; pedir planes de regulación al Ayuntamiento | Sin verdes en conflicto |
| D. Unificación | Exportar OSM a `sim-core/road`; usar su tráfico, reglas y evaluador | `roads:validate` limpio en el Centro |
| E. Vehículo en ciudad | Intermitentes, luces, bordillos, observación por espejos | Faltas de señalización detectadas |
| F. Aprendizaje | Lecciones, recorridos de examen, navegación por voz, historial | Un examen de 25 min guardado |
| G. Entorno | Noche y lluvia, mobiliario, paradas, carril bus y bici, aparcamiento | 60 fps en el equipo objetivo |
| H. Verificación | Revisión calle a calle contra ortofoto PNOA; pruebas en navegador | Lista de discrepancias por distrito |

## Datos que no dan las fuentes actuales
Fases semafóricas, señales verticales completas y obras: requieren datos municipales o toma en campo.
