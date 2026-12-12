# Informe de calibración (T2-09)

**Fecha:** 06/12/2026 · **Estado:** calibración **parcial**: el modelo es coherente con los datos publicados que hay, **sin ajustar ningún parámetro para forzarlo**; lo que falta necesita datos tuyos (§4).

## 1. Qué se compara y con qué
Los datos del coche de referencia (SEAT Ibiza 1.0 MPI 80 CV) están en `docs/modules/vehicle-reference-data.md`, con el estado de cada parámetro (publicado / estimado). Aquí solo se contrasta lo que tiene un dato público en ese archivo; **no se ha podido consultar la web** en esta sesión, así que no se añaden datos nuevos.

| Magnitud | Publicado | Modelo | Diferencia | Criterio | Estado |
|---|---|---|---|---|---|
| 0–100 km/h, piloto de pruebas (cambios de 0,25 s a 6 400 rpm) | 15,3 s | **15,59 s** | +1,9 % | ±10 % | ✔ |
| 0–100 km/h, conductor ágil (0,3 s, 6 300 rpm) | 15,3 s | 16,11 s | +5,3 % | ±10 % | ✔ |
| 0–100 km/h, conductor ágil (0,3 s, 6 000 rpm) | 15,3 s | 16,76 s | +9,5 % | ±10 % | ✔ (límite) |
| 0–100 km/h, conductor lento (0,5 s, 6 000 rpm) | 15,3 s | 17,26 s | +12,8 % | ±10 % | ✘ (depende del conductor, no del coche) |
| Velocidad máxima en 5.ª | 169–170 km/h | 164,9 km/h a 5 333 rpm | −2,7 % | ±10 % | ✔ |
| Marcha atrás | 6,7 km/h a 1 000 rpm | 6,69 | −0,1 % | ±3 % | ✔ |
| Frenada con ABS desde 50 km/h | límite analítico del modelo de neumático con el reparto 80/20: 0,814 g | 0,80 g (12,3 m) | −1,7 % | ±10 % | ✔ |

**Conclusión del 0–100:** el criterio de `vehicle-physics.md` §4 (±10 %) **se cumple con un conductor competente** y no con uno lento. La diferencia entre 15,6 y 17,3 s es solo la forma de cambiar de marcha. Se mantiene el modelo sin tocar; el conductor de la prueba de aceptación es el piloto.

## 2. Frenada: criterio reformulado
El criterio original era `d ≈ v²/(2·μ·g)` ±10 % «del valor del modelo de neumático». Con transferencia de carga, sensibilidad a la carga y reparto de frenos 80/20 el límite del modelo no es μ·g sino:

| Límite analítico del modelo (Ibiza) | g | Distancia desde 50 km/h |
|---|---|---|
| μ·g plano (el del criterio original de S-06) | 0,90 | 10,9 m |
| Reparto de frenos **ideal** (cada eje a su pico) | 0,865 | 11,4 m |
| Reparto real **80/20** (el eje delantero satura primero) | **0,814** | 12,1 m |

Con **ABS** el modelo logra 0,80–0,83 g (50 y 100 km/h, 60/120/240 Hz, sin bloquear ninguna rueda): dentro del ±10 % del límite con el reparto real. **Sin ABS** a fondo se bloquean las delanteras: 0,68–0,69 g (56,6 m desde 100 km/h). El criterio se comprueba en `coupled.test.ts` («criterio §4 de frenada»), calculando el límite analítico dentro de la prueba.

Mediciones del modelo (informativas, **sin contrastar con datos públicos del modelo**): 100→0 km/h con ABS 48,0 m en 3,47 s; elasticidad a fondo 80→120 km/h: 17,0 s en 4.ª y 23,3 s en 5.ª; límite lateral estacionario 0,79–0,80 g.

## 3. Lo que cambió respecto a S-14
- **Reptado con el motor calado en marcha: resuelto.** La transmisión retiene al coche con el motor parado como un trinquete (rozamiento estático): 0,000 m en 60 s a 60 y 120 Hz (antes 0,7–1,4 cm/s dependiente de Hz). Cuesta abajo el motor se arrastra (freno motor) como antes.
- **Frenada máxima:** de 0,68–0,70 g a **0,80–0,83 g con ABS**. El ABS no es un lujo: con teclado el pedal es digital, y en un coche real lo lleva.
- **Umbral de calado sin ayuda:** se mantiene la diferencia con S-06 (cala con 1,5 s de paso por el contacto, no con 2,0 s; S-06: hasta 2,5 s). Las rpm mínimas en esa zona rozan el umbral (452 frente a 450): es un **borde muy fino**, no un defecto. El laboratorio lo refleja con 1,5 s en la prueba «reproduce el intento del usuario».

## 4. Qué necesito de ti para cerrar la calibración
1. **Calado sin ayuda:** en tu coche real, soltando el embrague despacio en 1.ª sin tocar el acelerador, ¿cala o sale? Si sale casi siempre, el modelo actual (más tolerante que S-06) va bien; si cala casi siempre, hay que subir la carga de arranque.
2. **Frenada real (opcional):** una distancia de 100→0 km/h o de 50→0 km/h del coche, aunque sea de una prueba de prensa. Hoy el modelo da 48 m desde 100 km/h con ABS.
3. **Notas del laboratorio:** el JSON de «Generar y copiar resumen» ahora incluye g de frenada, segundos de ABS, g lateral máximo y choques.

## 5. Dónde están los parámetros
| Qué | Dónde |
|---|---|
| Motor, embrague, caja, rendimiento | `src/sim-core/vehicle/params.ts` (`IBIZA_1_0_MPI`) |
| Neumático (μ, rigideces, sensibilidad a la carga, forma de la curva), masas, frenos, reparto, geometría | `src/sim-core/vehicle/chassis.ts` (`IBIZA_CHASSIS`) |
| ABS (umbrales y velocidades de liberación/reaplicación) | `chassis.ts` (`ABS_*`) |
| Cabeceo/balanceo visuales | `IBIZA_CHASSIS` (`pitchPerG`, `rollPerG`, `bodyNaturalHz`, `bodyDamping`) |
| Dirección (ángulo máximo y caída con la velocidad) | `src/sim-core/input/driver.ts` (`STEER_MAX_ANGLE`, `STEER_SPEED_SCALE`) |
