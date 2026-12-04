# ADR-0003: Motor de render y geoespacial

**Estado:** Propuesto (pendiente de S-04) · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Hay que representar edificios, calzadas, señales y agentes en coordenadas locales de ciudad, con física independiente y presupuesto de peso/ancho de banda estricto.

## Decisión provisional
**Three.js** con cargador propio de sectores (GLB con Meshopt/KTX2); `3d-tiles-renderer` (NASA-AMMOS, Apache-2.0, soporta Three.js y Babylon.js; incluye utilidades de marco ENU) solo si se publica un tileset. WebGL2 como base; WebGPU opcional.

## Opciones
| Dimensión | Three.js | Babylon.js | CesiumJS |
|---|---|---|---|
| Complejidad de integración con física local | Baja | Baja | Alta (marco ECEF/globo) |
| Peso y control del bucle | Bajo/total | Medio | Alto |
| Física incluida | No | Havok (MIT) | No |
| 3D Tiles | Plugin | Plugin | Nativo |
| Familiaridad del equipo | Por confirmar | Por confirmar | Por confirmar |

**Pros Three.js:** ligero, control total, gran ecosistema. **Contras:** hay que construir streaming, instanciado y utilidades propias.
**Babylon:** finalista; si S-04 muestra mejor rendimiento/productividad o se elige Havok, cambia la decisión. **Cesium:** valioso para globo y terreno mundial, poco para conducir a nivel de calle.

## Compromisos
Más código propio frente a Cesium; riesgo de reinventar herramientas.

## Criterios del spike S-04
Misma escena (1 km² + coche): fps (alto/base), tiempo hasta primer fotograma, peso del bundle, horas de integración del marco ENU. Decide con cifras.

## Acciones
[ ] S-04 · [ ] Actualizar este ADR a Aceptado o Sustituido.
