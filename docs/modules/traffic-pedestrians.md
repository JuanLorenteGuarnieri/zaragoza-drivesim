# Módulo: tráfico autónomo y peatones

## Estado de la implementación (Fase 4, 13/12/2026) — ADR-0014
**Implementado y probado en Node sobre una malla SINTÉTICA** (`road/synthetic-grid.ts`: 30 cruces con semáforos, STOP, ceda, prioridad y una glorieta; 87 pasos de peatones). No hay render, no se ha medido en navegador y no hay datos de Zaragoza.

| Pieza | Fichero | Estado |
|---|---|---|
| IDM con conductores heterogéneos | `traffic/idm.ts` | ✔ |
| MOBIL (seguridad, incentivo, cortesía, sesgo a la derecha) | `traffic/mobil.ts` | ✔ probado en la avenida (carril doble) |
| Agentes 1-D, planificación, controles (semáforo con criterio de `AMBER_RUN`, STOP, ceda, prioridad, glorieta), reservas de conflicto, cola en pasos, cambios de carril | `traffic/traffic.ts` | ✔ |
| Peatones (grafo, esperas, cruce en verde, reclamación del paso, escenarios, nivel de detalle) | `traffic/pedestrians.ts` | ✔ |
| Gobernador de rendimiento (5 niveles, histéresis) | `traffic/governor.ts` | ✔ |
| Mundo con pasos fijos y salida en `Float32Array` | `traffic/world.ts` | ✔ |
| Aparición/eliminación por extremos y por anillo alrededor del jugador | `traffic/traffic.ts` | ✔ |
| El jugador como vehículo externo | `TrafficSystem.setExternal` | ✔ (solo se observa su pose) |

**Diferencias respecto al diseño de este documento**
- Los agentes son **objetos con campos numéricos**, no SoA; los datos salen en arrays planos. Se pasará a SoA solo si el perfilado en navegador lo exige.
- **No hay nivel L0 con cuerpo físico (Rapier)**: no existe aún render ni colisión con el jugador. Los niveles de detalle implementados son «completo (con MOBIL)», «reducido» y «eliminado».
- Solo turismos: sin autobuses, ciclistas, motos ni emergencias; los agentes no adelantan por el carril contrario.
- Los peatones no tienen ciclistas, grupos ni cruces indebidos.
- **Pendiente**: instanciar agentes y peatones en el render y en `#/lab`; medir S-08/S-09 en un worker del navegador; datos reales.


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

## Actualización (18/12/2026)
- Campaña de semillas de la versión final: 13 semillas × 600 s, 0 choques, 0 atropellos, 0 infracciones del evaluador; 12 limpias y la semilla 9 con un vehículo eliminado tras 180 s en una cola de STOP (ADR-0014).
- Instanciado en `#/lab` (escenario «Malla») y con contacto jugador–vehículo detectado (sin respuesta física). `WorldConfig.startTime` permite alinear el reloj del mundo con el de otra sesión.
