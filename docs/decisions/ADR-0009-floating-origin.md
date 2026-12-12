# ADR-0009: Origen flotante con re-basado a ≤ 500 m

**Estado:** **Aceptado el 06/12/2026** (evidencia calculada y medida con Rapier; aprobado por el propietario) · **Fecha:** 2026-12-05 · **Decisores:** propietario del proyecto

## Contexto
Zaragoza mide ~20 km. Todo cálculo en float32 (GPU, y cualquier motor de física en WASM de 32 bits) pierde resolución lejos del origen. `scripts/s05/float32-study.mjs` (ejecutado): a 2 km la resolución es 0,12 mm y la velocidad mínima que mueve una posición a 120 Hz es 7,3 mm/s; a 20 km, 1,95 mm y **117 mm/s** (el coche a 0,1 m/s se queda congelado). A ≥ 1 m/s el error sigue < 0,4 % a 2 km, pero aparcar, retroceder en una cuesta o arrastrar a baja velocidad sí se degradan.

**Medida real (banco de Rapier, 06/12/2026, 60 s a 0,1 m/s, esperado 6,000 m):** 6,001 m a 0 m · 6,152 (+2,5 %) a 500 m · **7,031 (+17 %) a 2 km** · **0 (congelado) a 20 km**. A 14 m/s el error es ≤ 0,45 % en todos los casos. La emulación de float32 subestimaba el error a 2 km (2,5 %): el ruido de redondeo se amplifica en el solver de contactos. Con la física propia en f64 (ADR-0005) el problema queda en el **render en GPU** (y en un eventual motor de colisión de 32 bits).

## Decisión
Marco local ENU con **origen flotante**: se re-basa (se resta un desplazamiento a todas las posiciones de render y de cualquier motor de 32 bits) cuando el vehículo se aleja **más de 500 m** del origen activo. La simulación propia en f64 conserva la coordenada local sin pérdida; el re-basado se aplica al render y a los motores de 32 bits.

## Opciones
| Opción | Evaluación |
|---|---|
| Sin re-basado (±20 km) | Descartada: congela el movimiento lento y degrada el render. |
| Re-basar a ≤ 2 km | A 2 km la velocidad mínima es 7,3 mm/s; aceptable para conducir, justo para aparcar. |
| **Re-basar a ≤ 500 m (elegida)** | Velocidad mínima 1,8 mm/s a 120 Hz; el re-basado ocurre cada ~1 km de recorrido. |
| Motor de física en f64 | Evita el problema en física, no en render; `rapier3d-f64` no verificado. |

## Consecuencias
Fácil: precisión uniforme en toda la ciudad. Difícil: hay que re-basar de forma atómica (render, agentes, colisión, cámara) sin saltos visibles, y los sectores se componen en el marco activo.

## Acciones
[ ] Implementar el re-basado en el `SectorStreamer` (Fase 1) · [ ] Prueba: recorrido de 20 km sin saltos ni pérdida de posición · [x] Confirmar con el banco de Rapier (precisión real, 06/12/2026) · [ ] Medir si ≤ 500 m basta para el render a baja velocidad (a 500 m el error medido con 0,1 m/s es +2,5 %).
