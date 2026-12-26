# Plan: conducción en la ciudad
1. **Hecho:** física del coche, colisión con fachadas, arranque en calle, HUD (nombre, límite, sentido). Aceptación: `src/city/drive.test.ts`.
2. Conversor OSM → red de carriles e intersecciones (`sim-core/road`), por sectores. Aceptación: `roads:validate` sin errores en el centro.
3. Semáforos, STOP y ceda asociados a cada acceso; fases sintéticas etiquetadas. Aceptación: cada señal del área piloto tiene carril.
4. Tráfico y peatones alrededor del jugador sobre esa red.
5. Evaluador DGT, prácticas y recorridos de examen en la ciudad.
6. Relieve (MDT del IGN) y alturas de Catastro.

## Estado
Fases 2–5: versión básica en `src/city/traffic.ts` (grafo sin carriles ni conectores, fases sintéticas, faltas propias; no usa `sim-core/road` ni el evaluador oficial del proyecto). Fase 6: pendiente, requiere datos del IGN y Catastro.
