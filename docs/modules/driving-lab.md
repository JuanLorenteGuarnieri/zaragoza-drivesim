# Banco de pruebas de conducción (`#/lab`)

**Para qué sirve:** probar en un navegador real lo que no se puede probar en Node: ¿se puede aprender a salir sin calar, frenar, girar y esquivar con teclado y ratón? Es una herramienta de desarrollo, no el simulador. Desde la Fase 2 ejecuta el **vehículo acoplado** (motor, embrague, caja, neumáticos, **dirección, ABS, pendiente, colisiones**) sobre un **circuito de pruebas** opcional, con vista cenital y G-meter; sigue sin haber ciudad, tráfico, cámara 3D ni espejos. Guía de controles: `docs/CONTROLS.md`. El coche es un **SEAT Ibiza 1.0 MPI 80 CV estimado a partir de fichas técnicas** (`vehicle-reference-data.md`); varios parámetros son estimaciones.

**Cómo abrirlo:** `npm run dev` y `http://localhost:5173/#/lab` (o en Pages: `https://USUARIO.github.io/REPO/#/lab`). Desde la portada hay un enlace.

## Qué contiene
| Parte | Qué hace |
|---|---|
| Cuadro | Cuentarrevoluciones (zona de calado en ámbar, línea roja desde 6500), marcha, velocidad, avisos de estado |
| Pedales | Acelerador, freno y embrague. **Arrastra con el ratón** sobre una barra para usarla como pedal analógico (la zona rayada del embrague es el punto de contacto) |
| Ajustes | Suelta con tecla fuera del contacto (0,3–3 s) y **paso por la zona de contacto** (0,5–6 s; por defecto 2,5 s), **ayuda de arranque de la centralita** (sube las rpm al despegar), pendiente (−15 a +15 %), exigir embrague para cambiar, ayuda anticalado (pisa el embrague si caen las rpm) |
| Sesión y registro | Calados, arranques, retroceso acumulado, distancia, eventos recientes |
| Evaluación | Tres notas (1–5) y notas libres; **"Generar y copiar resumen"** crea un JSON con tus notas, métricas de la sesión y rendimiento |

## Controles
| Tecla | Acción |
|---|---|
| ↑ / W · ↓ / S | Acelerador · Freno (con rampa, como un pedal) |
| Shift izq. o C | Embrague: pisa rápido; al soltar baja rápido hasta el contacto, pasa despacio por él y termina rápido |
| 1–5 · N · R · E/Q | Marchas · punto muerto · marcha atrás (solo parado) · secuencial |
| Intro o I | Arranque (mantener; solo en punto muerto o con el embrague pisado) |
| Espacio | Freno de mano (alterna) |

Nota: en Windows, pulsar Shift cinco veces seguidas abre el aviso de "Teclas especiales"; si te molesta, usa **C** para el embrague.

## Protocolo de prueba (≈10 minutos)
1. **Arranque en frío:** "Reiniciar (motor parado)". Con marcha puesta y embrague suelto no debe arrancar; en N, mantén Intro: arranca y el ralentí se estabiliza cerca de 850 rpm.
2. **Salida en llano sin acelerar (tu caso real):** pisa embrague (Shift), pulsa 1 y suelta Shift **sin tocar ↑**. El coche debe avanzar y estabilizarse hacia 6 km/h cerca de 950–1000 rpm. Prueba con 1,5 / 2,5 / 4 s en «Paso por la zona de contacto»: ¿cuál se parece más a tu coche? Después desactiva la **ayuda de arranque** y repite (debe calar con más facilidad).
3. **Con el ratón:** arrastra la barra de embrague despacio por la zona rayada mientras aceleras con ↑.
4. **Calar a propósito:** suelta el embrague de golpe en 3.ª. Debe aparecer "¡Calado!" y el motor parado.
5. **Cambios:** 1→2→3 con embrague; intenta un cambio sin pisarlo (debe rechazarse y avisar).
6. **Arranque en pendiente:** pendiente +10 %, Espacio (freno de mano), 1.ª, lleva el embrague al contacto con algo de acelerador y quita el freno de mano cuando notes que el coche tira. Mira el **retroceso acumulado**. Repite sin freno de mano.
7. **Freno motor:** en 3.ª a velocidad media suelta el acelerador; compara con N.
8. **Ayuda anticalado:** actívala y repite el punto 2 con suelta de 0,8 s.
9. Rellena las tres notas y pulsa **"Generar y copiar resumen"**; pégalo en el chat.

## Qué voy a mirar en tu resumen
- `car`, `settings` y `session.stalls`, `rollbackM`, `clutchSlipSeconds`: ¿es aprendible o frustrante? (el resumen es ahora `version: 2` e incluye el coche)
- Del coche real: rpm de ralentí en caliente, a qué rpm y km/h despega sin acelerar. Con eso calibro los valores marcados como estimación.
- `perf.avgStepMicros` y `frameP95Ms`: coste real de la física en tu navegador (el presupuesto es ≤ 1,5 ms por paso a 120 Hz).
- Tus notas: ¿el rango de contacto es demasiado estrecho/ancho?, ¿la salida con tecla necesita otro ritmo?, ¿faltan ayudas?

## Qué NO prueba
No prueba la dirección, el agarre lateral, la suspensión ni la ciudad, ni el comportamiento con mando o volante. Tampoco valida el realismo cuantitativo (curvas y relaciones son genéricas).

## Estructura del código
`src/sim-core/clock.ts` (reloj de paso fijo) · `src/sim-core/input/driver.ts` (pedales, reglas de cambio, ayuda anticalado) · `src/lab/session.ts` (sesión y métricas, sin DOM) · `src/lab/keys.ts` · `src/lab/route.ts` · `src/lab/LabPage.tsx` (interfaz). Todo salvo `LabPage.tsx` tiene pruebas ejecutables en Node.

## Cambios de la Fase 2 (06/12/2026)
- **Vehículo acoplado** en lugar del tren motriz longitudinal (S-14): el coche tiene dirección, neumáticos, transferencia de carga, ABS, pendiente y colisiones.
- **Dirección** con ← → / A D (más despacio y con menos ángulo cuanto más deprisa) y barra analógica con el ratón.
- **Circuito de pruebas** (ajuste): muros, un bordillo, dos edificios, cinco conos, colina del 10 % y zona inclinada; las colisiones quedan en el registro con la velocidad de impacto.
- **Vista cenital** (norte arriba, con rastro), **círculo de fricción** y avisos de *ABS actuando* y *Coche retenido*.
- El resumen JSON pasa a **versión 3** (circuito, g lateral máximo, g de frenada máxima, segundos de ABS, choques y velocidad máxima de impacto).
- **Calibración:** sin ayuda de arranque el coche cala con 1,5 s de paso por el contacto y no con 2,0 s (antes, hasta 2,5 s): `CALIBRATION_REPORT.md` §3.
- Con el circuito activado la pendiente manual se ignora (el terreno manda). Por defecto el circuito está **desactivado**, como antes.
- **No usa `SimulationHost`**: ejecuta el vehículo inline con el modelo de conductor dentro del paso (ADR-0011).
- `LabPage.tsx` solo se ha comprobado con tipos contra un shim de React; **hace falta que lo pruebes en el navegador** (vista cenital, barra de dirección, ajustes).

## Fase 3: modo «Pueblo» (06/12/2026)
- Ajuste **Escenario → Pueblo**: aparece la red de pruebas (calles, cruce con semáforos y pasos de peatones, T con STOP, T con ceda, glorieta, paso de cebra) y el coche sale en la calle Mayor, extremo oeste. Tiene prioridad sobre el circuito.
- **Vista cenital:** calzadas, pasos, líneas de detención, señales (STOP, CEDA, límite, glorieta…) y **luces con su color en cada instante** (vehículos en la línea de detención; peatones junto al paso).
- **Panel «Vía y reglas»:** límite en vigor (zona 30 incluida), próximo control con distancia («Semáforo en rojo a 25 m», «STOP a 12 m»…) y contadores de faltas observadas por el `RuleEngine` v1; cada falta queda en el registro con su evidencia.
- **Qué no se evalúa en el Pueblo:** ceda y pasos de cebra, porque no hay otros vehículos ni peatones; en la **Malla** (Fase 4/5, abajo) sí.
- El resumen JSON pasa a **versión 4** (escenario `town` y contadores de faltas).
- La red es **sintética**: sirve para probar reglas, no es Zaragoza. `LabPage.tsx` solo se ha comprobado con tipos contra un shim de React: **hace falta que lo pruebes en el navegador**.

## Fases 4 y 5 en el laboratorio (18/12/2026)
- **Escenario «Malla»**: la malla sintética de 30 cruces con vehículos autónomos y peatones (`TrafficWorld`, semilla 7, densidad ajustable en caliente sin mover el coche). El mundo arranca con el **reloj de la sesión** (`WorldConfig.startTime`) para que los semáforos de la IA y los del jugador coincidan. El jugador es un vehículo externo; los vehículos a < 90 m se registran en su `RuleEngine` (ceda, distancia de seguridad) y los peatones con `setPedestrians`.
- **Contacto con la IA**: `vehicle-contact.ts` detecta el solapamiento (se anota en el registro y llega al evaluador como accidente); no hay respuesta física.
- **Intermitentes (Z/X) y mirada (J/L)**: alimentan al `RuleEngine` (`indicator`) y al evaluador (`lookYawDeg`). Antes de la Fase 5 el laboratorio no informaba del intermitente, así que las reglas de intermitentes no se evaluaban; ahora sí.
- **Panel «Evaluación de conducción»** (`ExamPanel.tsx`): E/D/L, estimación, últimas incidencias, informe imprimible (pestaña nueva con *Blob*), descarga JSON y «Nueva evaluación».
- La capa fija de la vía se pinta una sola vez (`React.memo`); solo se redibujan luces, vehículos y peatones cercanos (≤ 70 × 50 m).
- El resumen JSON pasa a **versión 5** (`session.grid` y `evaluation`).
- **No comprobado en un navegador**: el pintado de la malla, el rendimiento del SVG con densidad alta, las teclas J/L y la apertura del informe. Las pruebas ejecutan `LabSession` en Node, no `LabPage.tsx`.

## Mandos, entorno e instalación (20/12/2026, ADR-0016)
- El laboratorio informa al evaluador de acelerador, dirección, guiñada y velocidad con signo, de los cambios rechazados (rascadas), de las luces y accesorios (U/G/V/Y/T/H), del cinturón, la puerta y los espejos (B/O/M) y del **entorno** elegido (selector). Los valores por defecto no generan faltas.
- El panel de evaluación muestra el estado de luces e instalación.
- Sigue sin comprobarse en un navegador: pintado, rendimiento del SVG, teclas y apertura del informe.
