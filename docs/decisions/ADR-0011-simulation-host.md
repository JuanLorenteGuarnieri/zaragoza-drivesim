# ADR-0011: `SimulationHost` con servicio puro, `InlineHost`/`WorkerHost` intercambiables e instantánea doble por fotograma

**Estado:** **Aceptado el 06/12/2026** (concreta la enmienda aprobada de ADR-0004) · **Fecha:** 2026-12-06 · **Decisores:** propietario del proyecto

## Contexto
`#/bench` (S-05) midió que un worker añade 4–16 ms de latencia (p99 hasta 16,5 ms con 1 000 agentes), que el paso de simulación cuesta 15–104 µs y que, con 1 000 agentes, llegaban solo 86 instantáneas/s de 120 pasos/s (causa sin determinar, hipótesis: temporizador del worker). El hilo principal no tuvo ni un fotograma largo.

## Decisión
1. **Servicio puro** `SimulationService` (sin DOM ni Worker): reloj de paso fijo + vehículo acoplado + mundo. La misma lógica corre en el hilo principal y en el worker y se prueba en Node.
2. **Dos hosts intercambiables** tras la interfaz `SimulationHost`: `InlineHost` (latencia 0; el coche del jugador mientras el mundo sea barato) y `WorkerHost` (el mundo, cuando su coste se acerque al presupuesto de fotograma). El worker real es solo transporte.
3. **Una instantánea doble por fotograma de pantalla** (estado anterior y posterior al último paso, con `alpha` para interpolar), no una por paso: a 120 Hz de física y 60 fps, la mitad de mensajes.
4. **El worker se despierta por mensaje** (`tick`), no por temporizador, con **contrapresión**: un solo tick en vuelo; el tiempo de los fotogramas intermedios se acumula (máx. 0,25 s) y se envía junto.
5. Instantánea de **diseño fijo** en `Float64Array` y transferida (sin copia, sin `SharedArrayBuffer`: ADR-0004).

## Opciones
| Opción | Evaluación |
|---|---|
| Worker siempre | Latencia 4–16 ms sin ventaja a estas cargas |
| Hilo principal siempre | No escala cuando haya tráfico, peatones y evaluador |
| **Servicio puro + dos hosts (elegida)** | Se elige por carga sin reescribir; todo testeable en Node |
| Worker por temporizador, una instantánea por paso | Es lo que midió el banco y mostró la anomalía de cadencia |

## Compromisos
El laboratorio **no** usa el host (corre inline con el modelo de conductor dentro del paso para conservar la realimentación por rpm a 120 Hz). El worker real y `createSimulationHost` están escritos pero **no construidos por Vite ni probados en navegador**: riesgo asumido hasta integrarlos.

## Consecuencias
Fácil: mover el mundo al worker es cambiar el host. Difícil: el modelo de conductor, que hoy vive en el hilo principal, tendría que ir al servicio si el vehículo del jugador pasara al worker.

## Acciones
[x] Servicio, protocolo, hosts y pruebas (worker falso) · [ ] Construir y probar el worker real en Chrome y Firefox · [ ] Repetir `#/bench` con instantáneas por fotograma y despertar por mensaje · [ ] Integrar el host en el simulador (Fase 2/4)
