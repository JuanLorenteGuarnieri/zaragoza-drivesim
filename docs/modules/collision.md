# Colisión propia 2D (`src/sim-core/world/collision.ts`)

**Decisión:** ADR-0010 (colisión propia en lugar de Rapier, derivada de ADR-0005). **Estado:** implementada y probada en Node (17 pruebas, 12 mutaciones detectadas de 12). No integrada todavía con geometría real de Zaragoza (Fase 1).

## Modelo
El coche es un **rectángulo orientado** (huella `VehicleFootprint`: 1,85 m por delante del CG, 2,21 m por detrás, semiancho 0,89 m, el Ibiza). El mundo son **polígonos estáticos** (edificios, muros y bordillos con grosor, `ObstacleKind`) **círculos** (peatones) y **cajas orientadas cinemáticas** para coches del tráfico.

- **Detección.** Puntos de muestreo del contorno del coche (cada ≤ 0,6 m) dentro de cada polígono, más los vértices del polígono dentro del coche. Los polígonos candidatos salen de una **rejilla uniforme** (celda de 10 m). Para un punto dentro de un polígono, la cara de entrada es **la más cercana de las que miran al centro del coche**: sin estado y válida tras un rebote (una heurística por velocidad empujaba al coche a través de los muros finos; ver ADR-0010).
- **Respuesta.** Impulsos secuenciales con acumulación, 16 iteraciones (con 6 un choque frontal simétrico giraba el coche hasta 6° a 150 km/h): normal con **restitución** (muro/edificio 0,15, bordillo 0,05; objetivo de rebote fijado una sola vez) y **rozamiento de Coulomb** (0,5; bordillo 0,7); corrección de posición con holgura de 5 mm.
- **Peatones.** Un único intercambio de momento inelástico con una masa de 75 kg (el coche pierde ≈ 6,3 % de la velocidad normal) y ese peatón deja de colisionar 2 s; el sistema de peatones decide el resto. El evento `PEDESTRIAN_HIT` se emite con cualquier velocidad de aproximación ≥ 0,05 m/s.
- **Vehículos de tráfico.** `setVehicleBox` crea un OBB (por defecto 4,2 × 1,8 m), la detección usa SAT sobre los cuatro ejes y el impacto incluye la velocidad relativa y un punto de contacto. El coche del tráfico es cinemático: la respuesta física solo integra el coche del jugador; aún no existe intercambio recíproco de impulso, deformación ni daños.
- **Eventos** `ContactEvent` (`COLLISION` | `PEDESTRIAN_HIT`, tipo de obstáculo, velocidad de aproximación en la normal, posición, tiempo): uno por obstáculo y episodio (re-armado a los 0,5 s sin contacto) si la velocidad de aproximación ≥ 0,3 m/s. El evaluador DGT los consumirá.

## Uso
```ts
const world = new CollisionWorld();
world.addWall(20, -20, 20, 20, 0.3, 'wall');           // muro de 0,3 m
world.addPolygon([[60,22],[90,22],[90,45],[60,45]], 'building');
world.setCircle(7, 15, 0, 0.3);                        // peatón (id del llamante)
vehicle.world = world;                                  // CoupledVehicle resuelve en cada subpaso
const hits = vehicle.drainCollisions();
```

## Límites (honestos)
- **Sin detección continua.** Un muro de 0,3 m se atraviesa por encima de ~250 km/h a 60 Hz (el avance por subpaso supera el grosor). Probado sin atravesarlo a 150 km/h con 60 Hz.
- **Los bordillos son muros bajos con más rozamiento:** no se pueden subir. Subir a la acera no es físicamente posible aquí.
- Solo plano: el coche no cabecea ni balancea al chocar, no hay daños ni deformación.
- Los vehículos de tráfico ya colisionan como OBB, pero son cinemáticos: no reciben el impulso recíproco ni ceden ante el jugador/otros coches. No equivale aún a una simulación dinámica de ambos cuerpos.
- Las ruedas conservan su giro al chocar (el neumático las frena después): comportamiento plausible, sin validar.
- Rapier sigue siendo la **opción B** solo para colisiones si aparece geometría 3D compleja (ADR-0005).

## Pruebas (`collision.test.ts`)
Choque frontal a 30/100/150 km/h (penetración < 8 cm, sin atravesar, rebote 0,15·v, recto, un evento) e idéntico a 60/120/240 Hz; restitución por material; oblicuo; roce paralelo; penetración inicial; bordillo; esquina de edificio; peatón (momento ≈ m/(m+75), no repite 2 s); **energía nunca aumenta (400 colisiones aleatorias)**; rejilla = celda única (60 polígonos); determinismo; muros finos por la cara de entrada; rozamiento; poste pequeño detectado por sus vértices.
