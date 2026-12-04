# ADR-0005: Física — Rapier + transmisión y neumáticos propios

**Estado:** Propuesto (pendiente de S-05 y S-06) · **Fecha:** 2026-12-03 · **Decisores:** propietario del proyecto

## Contexto
Para practicar un coche manual hacen falta embrague con punto de fricción, calado, caja y arranque en pendiente. El controlador de vehículo de Rapier (portado de `btRaycastVehicle`) modela ruedas por raycast con fuerza motriz, freno y dirección, pero no embrague, caja ni calado. Jolt trae motor, transmisión manual, embrague (viscoso) y diferenciales; Havok queda ligado a Babylon y sin controlador de vehículo verificado.

## Decisión provisional
**Rapier** para cuerpo rígido, colisiones y consultas espaciales; **modelo propio** de motor, embrague, caja, diferencial y neumáticos (`docs/modules/vehicle-physics.md`). El controlador de raycast de Rapier y Jolt se usan como **baseline** en S-05.

## Opciones
| Dimensión | Rapier + propio | Rapier raycast tal cual | Jolt vehicle | Havok |
|---|---|---|---|---|
| Realismo de embrague/calado | Alto (a construir) | Bajo | Medio (calado a añadir) | Por verificar |
| Esfuerzo | Alto | Bajo | Medio | Medio |
| Riesgo | Estabilidad numérica | No cumple el objetivo | Bindings JS sin verificar | Atado a Babylon |
| Licencia | Por confirmar (Apache-2.0 probable) | — | MIT | MIT |

## Compromisos
Mayor esfuerzo de modelado y calibración a cambio de control total y valor educativo.

## Criterios de paso (S-05/S-06)
Sin divergencia a 60/120/240 Hz en 10 min; precisión adecuada a ±2 km (si no, origen flotante/f64); latencia worker ≤ 1 fotograma extra; calado/arranque/pendiente conformes a `vehicle-physics.md` §4.

## Evidencia parcial (04/12/2026)
El prototipo longitudinal propio (S-06) es estable de 60 a 240 Hz y reproduce calado, punto de fricción, freno motor y arranque en pendiente (`docs/research/SPIKE_RESULTS.md`). Esto respalda la viabilidad de la **transmisión propia**, pero **no** valida el acoplamiento con Rapier ni la comparación con Jolt (S-05), ni la sensación con teclado.

## Acciones
[x] Prototipo en Node (longitudinal) · [ ] Comparar con Jolt (bindings) · [ ] Confirmar licencia de Rapier · [ ] Actualizar ADR.
