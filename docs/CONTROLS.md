# Guía de controles

Válida para el banco de pruebas `#/lab` (Fase 2). Los controles son los mismos que usará el simulador; cuando haya mando o volante se añadirán como `InputFrame` normalizado sin cambiar el significado de estas acciones.

| Tecla | Acción | Detalle |
|---|---|---|
| ↑ / W | Acelerador | Sube con rampa (como un pedal); al soltar baja más deprisa |
| ↓ / S | Freno | Con rampa. **El ABS está activo por defecto** (se puede desactivar en Ajustes) |
| ← → / A D | Dirección | El volante sube hacia el tope y vuelve al centro al soltar. **Gira menos cuanto más deprisa vas** (a 100 km/h, menos de 4°) y se mueve más despacio |
| Shift izq. / C | Embrague | Pisa rápido; al soltar baja rápido hasta el punto de contacto, pasa **despacio** por él y termina rápido. Con Windows, pulsar Shift 5 veces abre «Teclas especiales»: usa C |
| 1–5 · N · R | Marchas | La marcha atrás solo con el coche casi parado. Con «Exigir embrague» activado hay que pisarlo para cambiar |
| E / Q | Subir / bajar marcha | Secuencial |
| Intro / I | Arranque | Mantener; solo en punto muerto o con el embrague pisado |
| Espacio | Freno de mano | Alterna. Actúa en las ruedas traseras |

**Con el ratón:** arrastra sobre las barras de acelerador, freno o embrague para usarlas como pedal analógico (la zona rayada del embrague es el punto de contacto), y sobre la barra de **Dirección** para girar; al soltar vuelve al centro.

## Ajustes que cambian lo que se siente
| Ajuste | Efecto |
|---|---|
| Suelta con tecla / Paso por la zona de contacto | Cuánto tarda el embrague en soltarse y en pasar por el contacto. Con el vehículo acoplado, sin ayuda de arranque **cala con 1,5 s y no con 2,0 s** de paso por el contacto |
| Ayuda de arranque | La centralita sube las rpm al despegar |
| Ayuda anticalado | Pisa el embrague si las rpm caen cerca del calado |
| ABS | Evita el bloqueo de ruedas al frenar a fondo. Sin ABS, frenar a fondo bloquea las delanteras y se pierde la dirección |
| Escenario | **Llano** (pendiente manual), **Circuito** o **Pueblo** (Fase 3: calles, semáforos, STOP, ceda, glorieta y cebra, con el motor de reglas: avisa de exceso de velocidad, semáforo en rojo, STOP sin detención y sentido contrario). Circuito: aparcamiento de 200 × 100 m con muros, un bordillo, dos edificios, cinco conos, una colina del 10 % (x 20–50 y 70–100) y una zona con pendiente lateral (y > 25). Al activarlo o desactivarlo el coche vuelve a la salida |
| Pendiente manual | Solo en llano; el circuito usa su propio terreno |

## Qué se ve
- **Vista cenital** (norte arriba) con el circuito, el rastro y las ruedas delanteras girando.
- **Círculo de fricción** (G-meter): la aceleración lateral y longitudinal; el aro es 1 g.
- Avisos: *ABS actuando*, *Coche retenido* (rozamiento estático: freno, freno de mano o marcha puesta con el motor calado), *Motor parado*, *Embrague deslizando*.
- El registro anota cada contacto con un muro, bordillo o edificio con la velocidad de impacto.

## Qué NO hay todavía
Cámara interior ni espejos (necesitan el render 3D de la Fase 1), tráfico, peatones ni daños al chocar. Los semáforos y las señales existen solo en el modo Pueblo, con datos sintéticos.
