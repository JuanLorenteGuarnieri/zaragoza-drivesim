# Módulo: tráfico autónomo y peatones

**Estado:** diseño. Los presupuestos de agentes son **hipótesis** hasta los spikes S-08 y S-09.

## 1. Principios
- IA **desacoplada** de los modelos gráficos: el render solo recibe poses por instantánea (`WorldSnapshot.agents`).
- Estructuras de datos planas (*structure of arrays*, `Float32Array`) y rejilla espacial; sin objetos por agente en el camino caliente.
- Las reglas de circulación se consultan al **mismo motor** que usa el evaluador (`RuleEngine`), de modo que la IA obedece y el evaluador juzga con idénticas reglas.
- Niveles de detalle (LOD) para controlar el coste.

## 2. Vehículos

### 2.1 Seguimiento — IDM
`a = a_max · [1 − (v/v₀)^δ − (s*/s)²]`, con `s* = s₀ + v·T + v·Δv / (2·√(a_max·b))`.
Valores de partida (a calibrar): `δ = 4`, `s₀ ≈ 2 m`, `T ≈ 1,2–1,6 s`, `a_max ≈ 1,0–1,5 m/s²`, `b ≈ 1,5–2,0 m/s²`, `v₀` = límite de la vía × factor (0,9–1,05) por agente para heterogeneidad. Se añade límite de aceleración/deceleración físicamente razonable y frenada de emergencia.

### 2.2 Cambio de carril — MOBIL
Criterio de seguridad (deceleración del nuevo seguidor ≥ −`b_safe`) y de incentivo con cortesía `p ≈ 0,2` y sesgo de mantenerse a la derecha. Maniobra con trayectoria suave entre carriles y señalización previa. Restricciones de la red (marcas continuas, carriles BUS) desde la capa de infraestructura.

### 2.3 Rutas
Grafo de carriles precomputado por sector; A* sobre aristas con coste por longitud/limitación; **rutas aleatorias de vagabundeo** para tráfico de fondo y rutas fijas para escenarios/examen. La ruta se comunica como secuencia de aristas; el agente elige carril con antelación.

### 2.4 Intersecciones, prioridades y semáforos
- El pipeline precalcula **conflictos entre movimientos** (cruces, confluencias, divergencias).
- Cada movimiento tiene un control: semáforo, STOP, ceda, prioridad, glorieta (ceder a la circulación en el anillo).
- El agente solicita paso a una **zona de conflicto**; la concede el motor de reglas según prioridad y estado de los demás. Se evita el bloqueo de cruces ("no entrar si no se puede salir").
- Semáforos: controladores de **tiempo fijo** con fases definidas en datos. *Los planes reales no se han localizado* (ver `DATA_SOURCES.md` G-12): se sintetizan con parámetros típicos y se documenta la limitación.

### 2.5 LOD de agentes (cifras = hipótesis)
| Nivel | Distancia | Simulación | Objetivo orientativo |
|---|---|---|---|
| L0 | ≲ 150 m del jugador | IDM/MOBIL + cuerpo cinemático con colisión en Rapier | ≤ 40 vehículos |
| L1 | 150–400 m | Solo posición 1-D en el carril (IDM), sin física | ≤ 200 vehículos |
| L2 | > 400 m | Sin simulación; aparición/desaparición en el borde del anillo según densidad objetivo | — |

La aparición se hace fuera del campo visual u ocluida. La **densidad es configurable** (modo libre) y se reduce automáticamente si el presupuesto de CPU se excede (`PERFORMANCE.md`).

## 3. Peatones
- **Grafo peatonal** (aceras, esquinas, pasos) generado por el pipeline; los pasos se vinculan a las fases semafóricas y a las marcas.
- **Máquina de estados:** caminar → esperar → cruzar → ceder. Cruzan por pasos habilitados; respetan semáforo; en pasos sin semáforo evalúan el tráfico (hueco/aproximación).
- **Reacción ante vehículos:** detenerse si el vehículo no cede o supera un umbral de velocidad de aproximación; evitación local simple (dirección de repulsión), sin multitudes densas en la v1.
- **Peatones de escenario:** agentes guionizados para pruebas de prioridad (p. ej. aparece alguien en un paso a distancia X), con el instante controlado por la semilla; imprescindibles para evaluar `11.5.2` (ver `dgt-evaluator.md`).
- Objetivo orientativo: ≤ 150 peatones activos, la mayoría simulados con baja frecuencia.

## 4. Rendimiento
Presupuesto de CPU en worker (orientativo): tráfico ≤ 3 ms a 20 Hz; peatones ≤ 1 ms a 10 Hz. Instanciado en render. Medición y degradación en `PERFORMANCE.md`.

## 5. Pruebas
- Unitarias: IDM (aproximación a vehículo parado converge sin colisión), MOBIL (no corta cuando el hueco es inseguro).
- Integración: 10 min de simulación en red sintética con 200 agentes sin colisiones ni bloqueo.
- Escenarios: STOP, ceda, semáforo, glorieta: ningún agente comete infracciones detectadas por el evaluador en ejecución limpia.
