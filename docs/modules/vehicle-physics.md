# Módulo: física del vehículo

**Estado:** diseño + prototipo longitudinal del tren motriz (S-06, `src/sim-core/vehicle/`). Parámetros = **valores de referencia de un compacto genérico**, a calibrar contra datos públicos de un modelo concreto. Resultados y límites del prototipo: `docs/research/SPIKE_RESULTS.md`.

## 1. Reparto de responsabilidades

| Aporta el motor físico (Rapier, provisional) | Lo desarrollamos nosotros |
|---|---|
| Integración de cuerpo rígido (chasis), gravedad, inercia | **Motor de combustión**: curva de par, ralentí, freno motor, **calado** |
| Colisiones y consultas espaciales (raycast de suspensión, contacto con bordillos y objetos) | **Embrague** con punto de fricción y estados bloqueado/deslizando |
| Controlador de vehículo por raycast como línea base 🟢 | **Caja de cambios** y relaciones, sincronizadores, marcha atrás |
| — | **Diferencial** y reparto de par a las ruedas |
| — | **Neumáticos**: fuerza longitudinal/lateral por deslizamiento y carga |
| — | Dirección, frenos, freno de estacionamiento, **arranque en pendiente** |

El controlador de raycast de Rapier modela un único cuerpo con ruedas por raycast y aplica fuerza motriz, freno y dirección por rueda 🟢, pero no incluye embrague, caja ni calado. Se usará como baseline en el spike S-05 y se comparará con Jolt, que sí trae motor, transmisión manual, embrague viscoso y diferenciales 🟢 (bindings JS sin verificar 🔴).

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

## 5. Preguntas abiertas
Modelo de coche de referencia; transmisión por defecto de la ciudad (manual de 5/6 marchas); necesidad de ABS/ESP simulados; nivel de detalle del retroceso en rampas.

## 6. Estado de implementación (S-06, 04/12/2026)
| Elemento | Estado |
|---|---|
| Motor: curva de par, arrastre, ralentí PI, limitador, calado, arranque con seguro | Implementado y probado (modelo longitudinal) |
| Embrague con punto de fricción; estados bloqueado/deslizando; acople inelástico | Implementado y probado; estable a 60–240 Hz |
| Caja de 5 marchas + marcha atrás; relación final; rendimiento | Implementado |
| Freno de servicio y de estacionamiento; rozamiento estático; pendiente; retroceso | Implementado y probado |
| Neumáticos (κ, α, elipse de fricción), suspensión, dirección, transferencia de masas | **Pendiente** (T2-02/T2-03, depende de S-05) |
| Sincronizadores y `GEAR_GRIND`; ABS | **Pendiente** |
| Calibración contra un coche concreto | **Pendiente** (hay que elegir el modelo de referencia) |

**Decisiones de modelado confirmadas por el prototipo:** (1) el embrague necesita máquina de estados explícita (bloqueado/deslizando) con acople inelástico; un modelo puramente viscoso con paso fijo sería rígido; (2) 4 subpasos internos sobre el paso base bastan para equivalencia entre 60 y 240 Hz; (3) la fricción estática a velocidad ~0 es imprescindible para que el coche se quede parado en pendiente.
