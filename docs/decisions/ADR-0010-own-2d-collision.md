# ADR-0010: Colisión propia 2D (rectángulo orientado contra polígonos y círculos)

**Estado:** **Aceptado el 06/12/2026** · **Fecha:** 2026-12-06 · **Decisores:** propietario del proyecto (delegado)

## Contexto
ADR-0005 eligió la dinámica propia y dejó pendiente la colisión (T2-07): edificios, bordillos y peatones. El mundo de Zaragoza es esencialmente plano para la conducción (la pendiente entra como terreno, ADR-0005/T2-08), así que la colisión es un problema 2D de un rectángulo orientado contra geometría de planta.

## Decisión
Colisión propia en `src/sim-core/world/collision.ts`: el coche es un **OBB**; los obstáculos son **polígonos estáticos** (con grosor para muros y bordillos) en una **rejilla uniforme**, y los peatones **círculos**. Detección por puntos del contorno del coche dentro del polígono y vértices del polígono dentro del coche; respuesta por **impulsos secuenciales** (16 iteraciones, restitución por material, rozamiento de Coulomb) y corrección de posición con holgura. Sin dependencias, f64, determinista, probable en Node.

## Opciones
| Opción | Evaluación |
|---|---|
| **Colisión propia 2D (elegida)** | 17 pruebas y 12 de 12 mutaciones detectadas; coste despreciable; mismo resultado a 60/120/240 Hz; el evaluador DGT se prueba sin navegador |
| Rapier solo para colisiones (opción B de ADR-0005) | Viable, pero añade WASM de 32 bits con el problema de precisión (+17 % a 2 km) y la dependencia por una geometría que es plana |
| Colisión contra la malla 3D de edificios | Innecesaria y cara: la huella en planta basta |

## Hallazgos de la implementación (por qué importan)
- **Muros finos:** elegir la cara por la arista más cercana, o filtrada por velocidad, empujaba al coche a través del muro (tras un rebote el coche se aleja de la cara de entrada, que parecía «de salida»; con más de medio grosor de penetración la más cercana era la de atrás). Criterio adoptado, sin estado: **la más cercana de las caras que miran al centro del coche**.
- **Iteraciones:** con 6, un choque frontal simétrico giraba el coche 6,4° a 150 km/h (sesgo del orden secuencial); con 16, 0,1°.
- **Restitución:** hay que fijar el objetivo de rebote una vez; recalcularlo en cada iteración lo cancela.
- **Peatones:** con varias iteraciones recibían 16 impulsos (frenaban al coche un 65 % en vez de un 6 %). Ahora: un solo intercambio inelástico y el peatón deja de colisionar 2 s.

## Compromisos y límites
Sin detección continua (un muro de 0,3 m se atraviesa por encima de ~250 km/h a 60 Hz; probado a 150 km/h); los bordillos son muros bajos que no se pueden subir; solo plano; sin daños; sin colisión coche–coche. Detalle en `docs/modules/collision.md`.

## Consecuencias
Fácil: la Fase 1 solo tiene que entregar polígonos de planta (huellas de edificios, bordillos) a `addPolygon`/`addWall`. Difícil: puentes, rampas y pasos inferiores necesitarán capas o la opción B.

## Acciones
[x] Implementación y pruebas · [ ] Cargar huellas reales de edificios y bordillos desde los sectores (Fase 1) · [ ] Colisión coche–coche con el tráfico (Fase 4) · [ ] Decidir si hace falta detección continua para velocidades altas
