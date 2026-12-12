# Módulo: física del vehículo

**Estado:** diseño + prototipo longitudinal del tren motriz (S-06, `src/sim-core/vehicle/`). Parámetros del **SEAT Ibiza 1.0 MPI 80 CV** a partir de fichas técnicas (`vehicle-reference-data.md`, con el origen y la confianza de cada valor); el modelo genérico antiguo solo se conserva para pruebas de robustez. Resultados y límites del prototipo: `docs/research/SPIKE_RESULTS.md`.

## 1. Reparto de responsabilidades

| Aporta el motor físico (Rapier, provisional) | Lo desarrollamos nosotros |
|---|---|
| Integración de cuerpo rígido (chasis), gravedad, inercia | **Motor de combustión**: curva de par, ralentí, freno motor, **calado** |
| Colisiones y consultas espaciales (raycast de suspensión, contacto con bordillos y objetos) | **Embrague** con punto de fricción y estados bloqueado/deslizando |
| Controlador de vehículo por raycast como línea base 🟢 | **Caja de cambios** y relaciones, sincronizadores, marcha atrás |
| — | **Diferencial** y reparto de par a las ruedas |
| — | **Neumáticos**: fuerza longitudinal/lateral por deslizamiento y carga |
| — | Dirección, frenos, freno de estacionamiento, **arranque en pendiente** |

El controlador de raycast de Rapier modela un único cuerpo con ruedas por raycast y aplica fuerza motriz, freno y dirección por rueda 🟢, pero no incluye embrague, caja ni calado. Se evaluó en el spike S-05 (Rapier medido por el propietario, Jolt solo documental) y **se aprobó la dinámica propia (ADR-0005, 06/12/2026)**. Jolt trae motor, transmisión manual, embrague viscoso y diferenciales 🟢 (bindings JS sin verificar 🔴).

## 2. Modelo

### 2.1 Motor
`T_motor(ω, a) = a · T_max(ω) − (1 − a) · T_arrastre(ω)` con `a` = apertura del acelerador (0–1) y curvas por tabla (par y potencia coherentes: `P = T·ω`). Inercia del volante `J_e`; controlador PI de ralentí (~850 rpm de referencia). **Calado**: si `ω_motor < ω_calado` (~500 rpm de referencia) sin ayuda del arranque, el motor se para y se emite `ENGINE_STALL`.

### 2.2 Embrague
Par máximo transmisible `T_c = μ · F_n(pedal) · R_ef · n`. Posición del pedal → fuerza normal con **punto de fricción** (curva con zona de agarre, p. ej. 30–50 % del recorrido, parametrizable).
- *Deslizando:* `T = clamp(k · (ω_motor − ω_caja), −T_c, T_c)`, suavizado en torno a deslizamiento cero.
- *Bloqueado:* si `|Δω| < ε` y el par requerido `≤ T_c`, motor y caja comparten velocidad.
La transición (stick/slip) es la parte numéricamente delicada → submuestreo local (p. ej. 4×) y pruebas en Node antes de integrar (S-06).

### 2.3 Caja y diferencial
Relaciones por marcha `i_g`, reducción final `i_f`; `ω_caja = ω_ruedas · i_g · i_f`. Neutro y marcha atrás. Cambio sin embrague: penalización de par y evento `GEAR_GRIND`. Diferencial abierto (par repartido), con extensión posible a autoblocante.

### 2.4 Neumáticos
Deslizamiento longitudinal `κ` y ángulo de deriva `α`. Curva tipo *Magic Formula* simplificada o modelo de cepillo, **elipse de fricción** para combinación, sensibilidad a la carga vertical y coeficiente por superficie (`μ_seco ≈ 0.9–1.0`, `μ_mojado ≈ 0.5–0.7`, valores de referencia). Fuerzas aplicadas al chasis en el punto de contacto.

### 2.5 Suspensión y transferencia de masas
Muelle-amortiguador a lo largo del raycast de cada rueda + barra estabilizadora. La **transferencia de masas** emerge de las fuerzas de suspensión sobre el cuerpo rígido; no se simula por separado.

### 2.6 Resistencias, pendiente y retroceso
Resistencia a la rodadura y aerodinámica; la pendiente actúa por gravedad sobre el cuerpo. **Arranque en pendiente:** freno de estacionamiento + embrague en el punto de fricción. Se detecta retroceso (distancia recorrida en sentido contrario, relevante para el criterio DGT "dejar caer el vehículo más de 50 cm" 🟢).

### 2.7 Entradas
Teclado: rampas de subida/bajada por pedal y dirección suavizada dependiente de la velocidad. **Aviso de diseño:** el realismo del embrague depende del periférico; con teclado se ofrecen asistentes configurables (embrague analógico por rampa, ayuda anticalado), y el diseño debe admitir mando/volante/pedalera como `InputFrame` normalizado (ADR-0004).

## 3. Integración temporal
Paso fijo base 120 Hz (provisional); submuestreo del subsistema motor-embrague-ruedas. Estado interpolable para render. Todo determinista con la misma semilla y entradas.

## 4. Validación (criterios medibles, `docs/TEST_PLAN.md`)

| Prueba | Criterio analítico/referencia |
|---|---|
| Frenada en seco desde 50 km/h | `d ≈ v²/(2·μ·g)` dentro de ±10 % del valor del modelo de neumático |
| Aceleración 0–100 km/h | Dentro de ±10 % de los datos públicos del modelo de referencia (a elegir) |
| Calado | Soltar embrague en 3.ª a ~1 000 rpm con acelerador 0 produce calado en < 1 s |
| Arranque en pendiente | Con freno de estacionamiento y punto de fricción: retroceso < 0,1 m; sin freno: retroceso medible |
| Estabilidad numérica | 10 min de simulación sin NaN ni energía divergente a 60/120/240 Hz |
| Determinismo | Misma semilla + entradas ⇒ misma traza (hash) |

### 4.1 Trazabilidad de los criterios (estado al 06/12/2026)
| Criterio de §4 | Prueba que lo comprueba | Estado |
|---|---|---|
| Frenada en seco desde 50 km/h | `coupled.test.ts` «criterio §4 de frenada»: con ABS, distancia a ±10 % de `v²/(2·a_lím)`, con `a_lím` = límite analítico del modelo de neumático para el reparto de frenos real (0,814 g; **reformulado**: el original usaba `μ·g`, ver `CALIBRATION_REPORT.md` §2) | ✔ (0,80 g, −1,7 %) |
| 0–100 km/h | `coupled.test.ts` «0–100 km/h con un piloto de pruebas…»: ±10 % de 15,3 s; y «un conductor lento tarda más» | ✔ con piloto (15,59 s, +1,9 %); con conductor lento +12,8 % (**depende del conductor**) |
| Calado en 3.ª a ~1 000 rpm | `ibiza.test.ts` (S-06) y `coupled.test.ts` «soltar el embrague de golpe cala en 1.ª, 2.ª y 3.ª» (0,20 s) | ✔ |
| Arranque en pendiente | `coupled.test.ts` «arranque en pendiente del 10 % con freno de mano» (0,000 m) y «sin freno de mano retrocede… como S-06» | ✔ |
| Estabilidad numérica | `coupled.test.ts` 10 min × 60/120/240 Hz; `host.test.ts` 10 min en el circuito (colisiones, ABS, dirección, terreno) × 60/240 Hz | ✔ |
| Determinismo | `coupled.test.ts` hash de la traza; `collision.test.ts` y `host.test.ts` (estado idéntico a 30 y 60 fps) | ✔ |

Criterios añadidos en la Fase 2 (con su prueba): retención estática por freno, freno de mano y transmisión (`coupled.test.ts`, `chassis.test.ts`); ABS que no bloquea y mantiene la dirección (`chassis.test.ts`); pendiente transversal y terreno (`chassis.test.ts`, `terrain.test.ts`); colisión (`collision.test.ts`); instantáneas, contrapresión y worker (`host.test.ts`).

## 5. Preguntas abiertas
Modelo de coche de referencia; transmisión por defecto de la ciudad (manual de 5/6 marchas); necesidad de ABS/ESP simulados; nivel de detalle del retroceso en rampas.

## 6. Estado de implementación (S-06, 04/12/2026)
| Elemento | Estado |
|---|---|
| Motor: curva de par, arrastre, ralentí PI, limitador, calado, arranque con seguro | Implementado y probado (modelo longitudinal) |
| Embrague con punto de fricción; estados bloqueado/deslizando; acople inelástico | Implementado y probado; estable a 60–240 Hz |
| Caja de 5 marchas + marcha atrás; relación final; rendimiento | Implementado |
| Freno de servicio y de estacionamiento; rozamiento estático; pendiente; retroceso | Implementado y probado |
| Neumáticos (κ, α, elipse de fricción), dirección, transferencia de masas | **Prototipo ejecutado** (`chassis.ts`, S-05) y **acoplado al tren motriz** (`coupled.ts`, S-14). Suspensión vertical y terreno 3D: pendientes (T2-02, T2-08) |
| ABS | **Implementado** (por rueda: libera con deslizamiento > 15 %, reaplica por debajo del 9 %; inactivo < 1,5 m/s); frena a 0,80–0,83 g sin bloquear y mantiene la dirección |
| Sincronizadores y `GEAR_GRIND` | **Pendiente** |
| Rozamiento estático (freno, freno de mano, **transmisión con el motor calado**) y pendiente transversal | **Implementado** (enganche en `chassis.ts`; 0,000 m en 60 s en cuesta del 10 %) |
| Cabeceo y balanceo de la carrocería | **Solo visual** (oscilador de segundo orden; no realimenta). **No hay suspensión vertical con curso de rueda**: la transferencia de masas es cuasi-estática filtrada, no emerge de fuerzas de suspensión como describía §2.5 |
| Terreno (pendiente longitudinal y transversal bajo las ruedas) | **Implementado** (`world/terrain.ts`); el terreno 3D real llegará de la Fase 1 |
| Colisión con edificios, muros, bordillos y peatones | **Implementada** (`world/collision.ts`, ADR-0010; `docs/modules/collision.md`) |
| `SimulationHost` (inline/worker) | **Implementado y probado en Node**; worker real sin construir con Vite (ADR-0011) |
| Calibración contra un coche concreto | **Parcial** (T2-09, `docs/research/CALIBRATION_REPORT.md`): 0–100 km/h y velocidad máxima dentro del ±10 %; el umbral de calado sin ayuda y los parámetros de neumático siguen siendo estimaciones (faltan datos del propietario) |

**Decisiones de modelado confirmadas por el prototipo:** (1) el embrague necesita máquina de estados explícita (bloqueado/deslizando) con acople inelástico; un modelo puramente viscoso con paso fijo sería rígido; (2) 4 subpasos internos sobre el paso base bastan para equivalencia entre 60 y 240 Hz; (3) la fricción estática a velocidad ~0 es imprescindible para que el coche se quede parado en pendiente.

**Actualización (04/12/2026, tras la primera prueba con teclado):** el motor incorpora control de ralentí con aire base, PI, derivada y ayuda de arranque (retirada al acoplar); la suelta del embrague con tecla es consciente de la zona de contacto. Ver `docs/research/SPIKE_RESULTS.md` (S-06) y `docs/modules/driving-lab.md`.

**Actualización S-05/S-14 (06/12/2026):** el chasis plano propio (`chassis.ts`: 4 neumáticos con deslizamiento combinado y sensibilidad a la carga, transferencia de cargas, Ackermann, pendiente, freno de mano, rozamiento estático con freno, rueda con Euler implícito **no lineal** y freno de Coulomb dentro de la ecuación) está **acoplado al tren motriz** en `coupled.ts` (S-14): diferencial abierto en el eje delantero, sistema motor–embrague–ruedas resuelto como rígido. Estable de 60 a 240 Hz; reproduce los criterios de S-06 salvo la frenada seca máxima (0,68–0,70 g frente a los 0,9 g de `v²/2μg`), el umbral de calado sin ayuda y el reptado con el motor calado en marcha. **Corregido el 06/12:** tres defectos del chasis de la primera entrega (freno tras el paso implícito, un solo paso de Newton, fuerza en ω vieja). Aún **no** modela suspensión vertical, terreno 3D, colisiones, ABS ni tracción trasera/total. Dinámica propia aprobada (ADR-0005); Rapier solo sería opcional para colisiones. Evidencia: `docs/research/S05_PHYSICS_EVALUATION.md` y `docs/research/S14_DRIVETRAIN_COUPLING.md`.
