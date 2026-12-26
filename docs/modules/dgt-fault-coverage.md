# Cobertura del catálogo de faltas (permiso B)

> Generado por `npm run rules:coverage` a partir de `src/sim-core/evaluator/dgt-2026-12.ts`. No editar a mano. ADR-0016.

Origen del catálogo: Dirección General de Tráfico (transcripción de terceros: misfaltasdeconducir.com/guia-fallos); guía basada en el documento de septiembre de 2019; la versión oficial de diciembre de 2026 no está verificada. **Las gravedades no están verificadas contra el PDF oficial (S-12).**

| Estado | Faltas |
|---|---|
| ✔ detectada | 120 |
| ◐ por eventos del examinador (Fase 6) | 8 |
| ✘ sin soportar | 168 |
| — no aplica al B | 26 |
| **Total** | **322** |

Sobre las 296 faltas que aplican al permiso B: **120 detectadas (41 %)**, 8 dependen del examinador virtual y 168 aún no se pueden detectar. «Detectada» significa que hay un escenario *golden* que la produce (`catalog-golden.test.ts`); no significa que se haya validado con conducción real ni con examinadores.


## 1.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 1.1-L1 | L | No comprobar correctamente el estado general del vehículo | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) · una sola falta leve; el examinador pide solo comprobaciones descritas |

## 1.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 1.2-L1 | L | No comprobar correctamente otros sistemas de frenado (retarder, freno eléctrico...) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo C1/C/D/+E |
| 1.2-L2 | L | No comprobar correctamente puertas | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · D1/D/D+E (autobús) |
| 1.2-L3 | L | No comprobar correctamente otros elementos de seguridad (extintor, calderines, ventanilla de socorro, martillo) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · C1/C/D/+E |

## 2.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.1-L1 | L | No adoptar la postura correcta | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · en A1/A2: piernas y pies en estriberas |

## 2.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.2-L1 | L | No regular correctamente los espejos retrovisores | ✔ detectada |  |

## 2.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.3-E1 | E | No utilizar el cinturón de seguridad | ✔ detectada |  |
| 2.3-L1 | L | No ajustarse correctamente el cinturón de seguridad | ✔ detectada | tras calificarlo se indica que se ajuste |

## 2.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.4-E1 | E | No utilizar el casco | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo motocicleta A1/A2 (no aplica al permiso B) |
| 2.4-L1 | L | No ajustar correctamente la cinta de sujeción del casco | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo motocicleta |

## 2.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.5-L1 | L | Identificar tacógrafo | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · a requerimiento del examinador; solo C/D (no aplica al B) |

## 2.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 2.6-L1 | L | No utilizar correctamente el equipo de protección | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo A1/A2 |
| 2.6-L2 | L | No recoger el soporte de la motocicleta al iniciar la marcha | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo motocicleta |

## 3.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 3.1-L1 | L | No observar el tráfico delante, detrás y/o lateralmente al incorporarse | ✔ detectada | en moto, mirar directamente |

## 3.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 3.2-L1 | L | Omitir señal reglamentaria al incorporarse | ✔ detectada |  |
| 3.2-L2 | L | Señalizar al contrario | ✔ detectada |  |
| 3.2-L3 | L | Señalizar sin la suficiente antelación | ✔ detectada |  |
| 3.2-L4 | L | No extinguir la señal finalizada la maniobra | ✔ detectada | no se califica el aviso sonoro/visual del sistema |

## 3.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 3.3-E1 | E | Incorporarse obstaculizando a los demás usuarios | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-E2 | E | Recorrer marcha atrás más de 15 m o invadir un cruce de vías para incorporarse, obstaculizando | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-E3 | E | Utilización inadecuada de carriles de aceleración, obstaculizando | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D1 | D | Incorporarse invadiendo sin necesidad el arcén, el sentido contrario o carriles contiguos del mismo sentido | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D2 | D | Demorar la incorporación evidenciando inseguridad cuando las circunstancias son idóneas | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda · por detenciones incorrectas o selección del lugar de detención |
| 3.3-D3 | D | Realizar más movimientos de los necesarios según el espacio disponible | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D4 | D | Incorporarse con velocidad inadecuada | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D5 | D | Forzar o golpear fuertemente el bordillo sin llegar a subirlo | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D6 | D | Recorrer marcha atrás más de 15 m o invadir un cruce de vías para incorporarse (sin obstaculizar) | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-D7 | D | Utilización inadecuada de carriles de aceleración (sin obstaculizar) | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |
| 3.3-L1 | L | Realizar la incorporación de forma no gradual | ✘ sin soportar | no hay modelo de la maniobra de incorporación (carriles de aceleración, número de movimientos) ni de bordillo por rueda |

## 4.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.1-E1 | E | No circular por el carril derecho cuando sea reglamentario, obstaculizando | ✘ sin soportar | no hay vías interurbanas con varios carriles ni carriles reversibles por fluidez |
| 4.1-E2 | E | En vía fuera de poblado con 3+ carriles del mismo sentido, circular por carril no autorizado para el vehículo, obstaculizando | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · conjuntos >7 m (C1/C) |
| 4.1-E3 | E | Circular por carril habilitado por fluidez en sentido contrario con vehículo no autorizado, obstaculizando | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · C1/C/D1/D/B+E... |
| 4.1-D1 | D | No circular por el carril derecho cuando sea reglamentario (sin obstaculizar) | ✘ sin soportar | no hay vías interurbanas con varios carriles ni carriles reversibles por fluidez |
| 4.1-D2 | D | En vía fuera de poblado con 3+ carriles, carril no autorizado para el vehículo (sin obstaculizar) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · C1/C |
| 4.1-D3 | D | Circular por carril habilitado por fluidez en sentido contrario con vehículo no autorizado (sin obstaculizar) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · C1/C/D1/D/B+E... |
| 4.1-D4 | D | Mantenerse circulando junto al eje de la calzada en vías con un carril por sentido | ✔ detectada |  |
| 4.1-D5 | D | No circular lo más cerca posible del borde derecho en curvas y cambios de rasante de reducida visibilidad (un carril por sentido) | ✘ sin soportar | no hay vías interurbanas con varios carriles ni carriles reversibles por fluidez |
| 4.1-L1 | L | Circular por el arcén, parcial o totalmente | ✘ sin soportar | no hay vías interurbanas con varios carriles ni carriles reversibles por fluidez · salvo rebasar/adelantar por seguridad y fluidez a un vehículo que indica giro a la izquierda |

## 4.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.2-D1 | D | Mantenerse circulando notablemente próximo a otros vehículos | ✔ detectada | D cuando se reduce en menos de la mitad la distancia de seguridad |
| 4.2-L1 | L | No detenerse en un túnel o paso inferior, por necesidades de circulación, lo más lejos posible del vehículo que le precede | ✘ sin soportar | no hay túneles |

## 4.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.3-E1 | E | Reducir peligrosamente la separación lateral con peatones o ciclistas | ✔ detectada | E o D según separación/velocidad y actitud del peatón/ciclista |
| 4.3-D1 | D | Reducir notablemente la separación lateral con peatones, ciclistas o animales | ✔ detectada |  |
| 4.3-D2 | D | Reducir notablemente la separación lateral con otros vehículos u obstáculos | ✘ sin soportar | sin carriles de borde ni arcén modelados · según velocidad, separación y espacio libre |
| 4.3-L1 | L | Salirse de la calzada, donde no hay arcén, por circular muy próximo a su borde sin pérdida de dominio | ✘ sin soportar | sin carriles de borde ni arcén modelados |

## 4.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.4-E1 | E | Circular a velocidad inadecuada según estado de la vía y circunstancias atmosféricas (viento fuerte, lluvia intensa, niebla densa, nevada, hielo, polvo/humo), causando riesgo o peligro | ✘ sin soportar | necesita invitaciones del examinador o condiciones atmosféricas con consecuencias |
| 4.4-E2 | E | No adaptarse al ritmo del tráfico y/o de la vía, cuando las circunstancias lo permitan, habiendo sido invitado a ello | ✘ sin soportar | necesita invitaciones del examinador o condiciones atmosféricas con consecuencias · E si circula de forma continuada por debajo de la mínima o próxima a ella y no se adapta tras ser invitado |
| 4.4-D1 | D | Circular a velocidad anormalmente reducida sin causa justificada, obstaculizando | ✔ detectada |  |
| 4.4-L1 | L | Circular a velocidad anormalmente reducida sin causa justificada (sin obstaculizar) | ✔ detectada |  |

## 4.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.5-E1 | E | Circular salpicando o proyectando materia con riesgo o molestias graves a otros usuarios | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |
| 4.5-E2 | E | Franquear a velocidad excesiva un paso de peatones sin visibilidad lateral | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |
| 4.5-E3 | E | Exceder en más de 30 km/h la velocidad genérica establecida | ✔ detectada · oficial |  |
| 4.5-E4 | E | Reducir considerablemente la velocidad sin justificación antes de un carril de deceleración, obstaculizando | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |
| 4.5-E5 | E | Detenerse innecesariamente, obstaculizando | ✔ detectada |  |
| 4.5-D1 | D | Exceder en más de 20 km/h y hasta 30 km/h la velocidad genérica | ✔ detectada · oficial |  |
| 4.5-D2 | D | No facilitar el paso a vehículos prioritarios (o no prioritarios en servicio de urgencia) con señal luminosa y/o acústica | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |
| 4.5-D3 | D | Reducir considerablemente la velocidad sin justificación antes de un carril de deceleración (sin obstaculizar) | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |
| 4.5-D4 | D | Detenerse innecesariamente (sin obstaculizar) | ✔ detectada |  |
| 4.5-L1 | L | Exceder en más de 10 km/h y hasta 20 km/h la velocidad genérica | ✔ detectada · oficial |  |
| 4.5-L2 | L | No moderar la velocidad según el estado de la vía u otras circunstancias, incluidas las atmosféricas | ✔ detectada |  |
| 4.5-L3 | L | No moderar la velocidad ante la presencia de peatones | ✘ sin soportar | sin vehículos prioritarios, salpicaduras, carriles de deceleración ni zonas de visibilidad lateral |

## 4.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 4.6-E1 | E | Detenerse innecesariamente detrás de un obstáculo/vehículo parado o en carga por no valorar con anticipación, obstaculizando | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |
| 4.6-E2 | E | No facilitar la incorporación, obstaculizando a conductores que la intentan pudiendo posibilitarla | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |
| 4.6-E3 | E | No facilitar la incorporación a vehículos de transporte colectivo que salen de parada señalizada en poblado, obstaculizando | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |
| 4.6-E4 | E | No ceder el paso a peatones que suben o han bajado de un transporte colectivo en parada señalizada entre el vehículo y la zona peatonal | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |
| 4.6-E5 | E | No ceder el paso a tropas en formación, filas escolares o comitivas organizadas | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |
| 4.6-D1 | D | Detenerse innecesariamente detrás de un obstáculo/vehículo parado por no valorar con anticipación (sin obstaculizar) | ✘ sin soportar | sin transporte colectivo parado, comitivas ni modelo de cesión de incorporación |

## 5.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 5.1-D1 | D | Reducir considerablemente la velocidad sin observar/valorar/advertir | ✘ sin soportar | no se mide la reducción brusca de velocidad sin observar |
| 5.1-L1 | L | No observar el tráfico delante, detrás y/o lateralmente antes del desplazamiento lateral | ✔ detectada |  |

## 5.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 5.2-L1 | L | Omitir señal reglamentaria | ✔ detectada |  |
| 5.2-L2 | L | Señalizar al contrario | ✔ detectada |  |
| 5.2-L3 | L | Señalizar sin la suficiente antelación | ✔ detectada |  |
| 5.2-L4 | L | Señalizar con excesiva antelación | ✘ sin soportar | solo se detecta el cambio de carril sin señalizar (omisión, contrario, tarde); la antelación excesiva y el no extinguir necesitan detectar el cambio de carril completo |
| 5.2-L5 | L | No extinguir la señalización una vez realizada la maniobra, en función de la duración | ✘ sin soportar | solo se detecta el cambio de carril sin señalizar (omisión, contrario, tarde); la antelación excesiva y el no extinguir necesitan detectar el cambio de carril completo |

## 5.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 5.3-E1 | E | Obligar a modificar bruscamente trayectoria/velocidad al vehículo que entró primero en tramo estrecho sin señalización expresa, o al de mayor dificultad de maniobra en puentes/obras de paso | ✘ sin soportar | sin carriles de deceleración ni tramos estrechos con prioridad |
| 5.3-E2 | E | Obligar a modificar bruscamente trayectoria/velocidad al vehículo que asciende en tramos estrechos de gran pendiente sin señalización de prioridad | ✘ sin soportar | sin carriles de deceleración ni tramos estrechos con prioridad |
| 5.3-E3 | E | Realizar el desplazamiento obstaculizando a vehículos que circulan por detrás o en sentido contrario | ✔ detectada |  |
| 5.3-E4 | E | No guardar la separación frontolateral adecuada en el desplazamiento con vehículos u obstáculos | ✔ detectada |  |
| 5.3-E5 | E | No penetrar lo antes posible en el carril de deceleración, obstaculizando | ✘ sin soportar | sin carriles de deceleración ni tramos estrechos con prioridad |
| 5.3-D1 | D | Realizar el desplazamiento de forma brusca | ✘ sin soportar | sin carriles de deceleración ni tramos estrechos con prioridad |
| 5.3-D2 | D | No penetrar lo antes posible en el carril de deceleración (sin obstaculizar) | ✘ sin soportar | sin carriles de deceleración ni tramos estrechos con prioridad |

## 6.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.1-D1 | D | Iniciar el adelantamiento notablemente próximo al vehículo precedente, sin la separación frontal reglamentaria | ✘ sin soportar | el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones) |
| 6.1-D2 | D | Iniciar el adelantamiento demasiado lejos prolongando innecesariamente la maniobra, obstaculizando | ✘ sin soportar | el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones) |
| 6.1-L1 | L | Iniciar el adelantamiento demasiado lejos prolongando innecesariamente la maniobra (sin obstaculizar) | ✘ sin soportar | el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones) |

## 6.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.2-D1 | D | Adelantar con lentitud, sin suficiente diferencia de velocidad, obstaculizando | ✘ sin soportar | el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones) |
| 6.2-L1 | L | Adelantar con lentitud, sin suficiente diferencia de velocidad (sin obstaculizar) | ✘ sin soportar | el simulador no modela la maniobra de adelantamiento completa (solo sus infracciones) |

## 6.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.3-E1 | E | Adelantar, a vehículos de más de dos ruedas, en intersecciones y proximidades sin visibilidad lateral suficiente | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador · salvo casos reglamentarios o intersección regulada por semáforo/agente |
| 6.3-E2 | E | No intentar el adelantamiento habiendo sido invitado, o no realizarlo evidenciando inseguridad, cuando las circunstancias son idóneas | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador |
| 6.3-E3 | E | Adelantar obstaculizando a los vehículos del carril contiguo | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador |
| 6.3-D1 | D | Adelantar, a vehículos de más de dos ruedas, en intersecciones y proximidades (con visibilidad lateral) | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador |
| 6.3-D2 | D | Adelantar en intersecciones con vías ciclistas, pasos de peatones señalizados, pasos a nivel y proximidades | ✔ detectada |  |
| 6.3-D3 | D | Adelantar en túneles, pasos inferiores o tramos con señal Túnel con un solo carril para el sentido del vehículo | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador |
| 6.3-D4 | D | Adelantar a un vehículo que a su vez adelanta a otro, si se requiere invadir el sentido contrario | ✘ sin soportar | solo se detectan adelantamientos en intersección/paso de peatones; faltan túneles, vehículos de dos ruedas e invitación del examinador |

## 6.4.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.4.1-L1 | L | No observar el tráfico lateral y posterior al adelantar | ✘ sin soportar | sin detección del inicio de un adelantamiento |

## 6.4.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.4.2-L1 | L | Omitir señal reglamentaria | ✘ sin soportar | sin detección del inicio de un adelantamiento |
| 6.4.2-L2 | L | Señalizar al contrario | ✘ sin soportar | sin detección del inicio de un adelantamiento |
| 6.4.2-L3 | L | Señalizar sin la suficiente antelación | ✘ sin soportar | sin detección del inicio de un adelantamiento |
| 6.4.2-L4 | L | Señalizar con excesiva antelación | ✘ sin soportar | sin detección del inicio de un adelantamiento |
| 6.4.2-L5 | L | No extinguir la señalización una vez realizada la maniobra, en función de la duración | ✘ sin soportar | sin detección del inicio de un adelantamiento |

## 6.4.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.4.3-E1 | E | Adelantar obstaculizando a los que circulan en sentido contrario | ✔ detectada | no dejarse influenciar por reacciones exageradas innecesarias de los de frente |
| 6.4.3-E2 | E | Iniciar el adelantamiento cuando el que precede ha indicado su intención de desplazarse hacia el mismo lado, obstaculizando | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-E3 | E | Demorar excesivamente la vuelta al carril derecho, obstaculizando | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-E4 | E | No disminuir la velocidad cuando se produzca una situación de peligro para cualquier usuario | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-E5 | E | Adelantar sin dejar la separación lateral reglamentaria según vía, usuario, velocidad y anchura de calzada | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-D1 | D | Realizar la maniobra evidenciando inseguridad | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-D2 | D | No invadir total o parcialmente el carril contiguo cuando sea reglamentario hacerlo | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-D3 | D | Realizar el desplazamiento de forma brusca | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |
| 6.4.3-L1 | L | Demorar excesivamente la vuelta al carril derecho (sin obstaculizar) | ✘ sin soportar | sin modelo de la maniobra de adelantamiento completa |

## 6.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.5-E1 | E | Realizar el desplazamiento obstaculizando a vehículos que hayan iniciado el adelantamiento | ✘ sin soportar | sin modelo de ser adelantado |
| 6.5-E2 | E | Aumentar la velocidad al ser adelantado, obstaculizando | ✘ sin soportar | sin modelo de ser adelantado |
| 6.5-E3 | E | No facilitar la vuelta al carril al conductor que desista del adelantamiento | ✘ sin soportar | sin modelo de ser adelantado |
| 6.5-E4 | E | No ceñirse al borde derecho, en vía interurbana de un carril por sentido, al advertir que va a ser adelantado, obstaculizando | ✘ sin soportar | sin modelo de ser adelantado · no se califica en motos si hay razones de seguridad |
| 6.5-D1 | D | Aumentar la velocidad al ser adelantado (sin obstaculizar) | ✘ sin soportar | sin modelo de ser adelantado |
| 6.5-D2 | D | No ceñirse al borde derecho en vía interurbana de un carril por sentido al advertir que va a ser adelantado (sin obstaculizar) | ✘ sin soportar | sin modelo de ser adelantado |
| 6.5-L1 | L | No guardar la distancia frontal que permita ser adelantado con seguridad cuando es obligatorio | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · MMA>3.500 kg o conjuntos >10 m |
| 6.5-L2 | L | No indicar la posibilidad de ser adelantado por no poder ceñirse al borde derecho | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · C1/C/D1/D/+E, vías de un carril por sentido |

## 6.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 6.6-D1 | D | Adelantar por la derecha antirreglamentariamente | ✘ sin soportar | sin detección del adelantamiento por la derecha |

## 7.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.1-L1 | L | No observar la señalización existente en la vía, preguntando la dirección a seguir | ✘ sin soportar | la observación de señalización la valora el examinador |
| 7.1-L2 | L | No observar el tráfico delante, detrás y/o lateralmente | ✔ detectada | la observación transversal no siempre requiere girar la cabeza según visibilidad, vehículo y posición |

## 7.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.2-L1 | L | Omitir señal reglamentaria | ✔ detectada |  |
| 7.2-L2 | L | Señalizar al contrario | ✔ detectada |  |
| 7.2-L3 | L | Señalizar sin la suficiente antelación | ✔ detectada |  |
| 7.2-L4 | L | Señalizar con excesiva antelación | ✔ detectada |  |
| 7.2-L5 | L | No mantener la señalización | ✔ detectada |  |
| 7.2-L6 | L | No extinguir la señalización una vez realizada la maniobra, en función de la duración | ✔ detectada |  |

## 7.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.3-E1 | E | Circular por sentido contrario dejando a la derecha mediana, refugio, isleta, el centro de la glorieta o dispositivos de guía | ✔ detectada · oficial |  |
| 7.3-D1 | D | No llevar la posición adecuada para o durante el franqueo de la intersección, obstaculizando | ✘ sin soportar | necesita un modelo que el simulador aún no tiene |
| 7.3-L1 | L | No llevar la posición adecuada para o durante el franqueo de la intersección (sin obstaculizar) | ✘ sin soportar | necesita un modelo que el simulador aún no tiene |

## 7.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.4-E1 | E | Franquear a velocidad inadecuada para las condiciones de la intersección | ✔ detectada | E o L según señalización, prioridad, visibilidad, densidad de tráfico |
| 7.4-D1 | D | Aproximarse o franquear a velocidad excesivamente reducida sin causa justificada, obstaculizando | ✘ sin soportar | solo se mide la velocidad en giros; faltan aproximación lenta y condiciones de visibilidad |
| 7.4-L1 | L | Aproximarse o franquear a velocidad excesivamente reducida sin causa justificada (sin obstaculizar) | ✘ sin soportar | solo se mide la velocidad en giros; faltan aproximación lenta y condiciones de visibilidad |
| 7.4-L2 | L | Aproximarse a velocidad inadecuada | ✘ sin soportar | solo se mide la velocidad en giros; faltan aproximación lenta y condiciones de visibilidad |
| 7.4-L3 | L | Franquear a velocidad inadecuada para las condiciones de la intersección (casos leves) | ✔ detectada |  |

## 7.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.5-E1 | E | Detenerse sin necesidad, obstaculizando | ✔ detectada |  |
| 7.5-E2 | E | Detenerse rebasada la posición de entrada por no adoptar medidas, obstaculizando la circulación transversal | ✔ detectada |  |
| 7.5-E3 | E | No detenerse, obstaculizando al vehículo con prioridad | ✘ sin soportar | solo se detectan las paradas dentro del cruce, antes de la línea, obstruyendo el cruce y la frenada brusca ante un control; faltan las cesiones a vehículos, ciclistas y peatones con prioridad |
| 7.5-E4 | E | No detenerse, obstaculizando a ciclistas con prioridad | ✘ sin soportar | solo se detectan las paradas dentro del cruce, antes de la línea, obstruyendo el cruce y la frenada brusca ante un control; faltan las cesiones a vehículos, ciclistas y peatones con prioridad |
| 7.5-E5 | E | No detenerse, obstaculizando a peatones (o animales en arcén/zona peatonal/cañada, o al girar para entrar en otra vía) | ✘ sin soportar | solo se detectan las paradas dentro del cruce, antes de la línea, obstruyendo el cruce y la frenada brusca ante un control; faltan las cesiones a vehículos, ciclistas y peatones con prioridad |
| 7.5-D1 | D | Detenerse sin necesidad (sin obstaculizar) | ✔ detectada |  |
| 7.5-D2 | D | Detenerse rebasada la posición de entrada por no adoptar medidas (sin obstaculizar) | ✘ sin soportar | solo se detectan las paradas dentro del cruce, antes de la línea, obstruyendo el cruce y la frenada brusca ante un control; faltan las cesiones a vehículos, ciclistas y peatones con prioridad |
| 7.5-L1 | L | Detenerse súbitamente ante semáforo/stop/ceda por no valorar con anticipación | ✔ detectada |  |
| 7.5-L2 | L | Detenerse antes de la posición de entrada sin alcanzar la zona de máxima visibilidad | ✔ detectada |  |

## 7.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 7.6-E1 | E | Al reanudar la marcha, obstaculizar al vehículo que tiene la prioridad | ✘ sin soportar | sin modelo de reanudación obstaculizando al vehículo con prioridad |
| 7.6-E2 | E | No reanudar la marcha en el momento oportuno, obstaculizando | ✘ sin soportar | sin modelo de reanudación obstaculizando al vehículo con prioridad |
| 7.6-D1 | D | No reanudar la marcha en el momento oportuno (sin obstaculizar) | ✘ sin soportar | sin modelo de reanudación obstaculizando al vehículo con prioridad · solo reanudaciones que se demoren excesivamente, sin dejarse influir por reacciones injustificadas de otros |

## 8.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 8.1-L1 | L | No observar el tráfico delante, detrás y/o lateralmente en el cambio de sentido | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |

## 8.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 8.2-L1 | L | Omitir señal reglamentaria | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.2-L2 | L | Señalizar al contrario | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.2-L3 | L | Señalizar sin la suficiente antelación | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.2-L4 | L | Señalizar con excesiva antelación | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.2-L5 | L | No extinguir la señalización una vez realizada la maniobra, en función de la duración | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |

## 8.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 8.3-D1 | D | Realizar el cambio de sentido en lugar prohibido por norma, obstaculizando | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.3-L1 | L | Realizar el cambio de sentido en lugar prohibido por norma (sin obstaculizar) | ✔ detectada |  |

## 8.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 8.4-E1 | E | Realizar hacia atrás tres o más movimientos de los necesarios según el espacio disponible | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) · si el lugar está prohibido se cuentan todos los movimientos hacia atrás |
| 8.4-D1 | D | Realizar la maniobra de forma que se obstaculice la circulación | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.4-D2 | D | Realizar hacia atrás dos movimientos más de los necesarios según el espacio disponible | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.4-L1 | L | Realizar hacia atrás un movimiento más de los necesarios según el espacio disponible | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |
| 8.4-L2 | L | Forzar o golpear fuertemente el bordillo sin llegar a subirlo | ✘ sin soportar | sin detección de la maniobra de cambio de sentido (solo se detecta el giro prohibido) |

## 9.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 9.1-L1 | L | No observar el tráfico delante, detrás y/o lateralmente (parada/estacionamiento) | ✘ sin soportar | sin detección de la maniobra de estacionamiento |

## 9.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 9.2-L1 | L | Omitir señal reglamentaria | ✘ sin soportar | sin detección de la maniobra de estacionamiento |
| 9.2-L2 | L | Señalizar al contrario | ✘ sin soportar | sin detección de la maniobra de estacionamiento |
| 9.2-L3 | L | Señalizar sin la suficiente antelación | ✘ sin soportar | sin detección de la maniobra de estacionamiento |
| 9.2-L4 | L | Señalizar con excesiva antelación | ✘ sin soportar | sin detección de la maniobra de estacionamiento |

## 9.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 9.3-D1 | D | Realizar la maniobra en lugar prohibido por norma, obstaculizando | ✔ detectada |  |
| 9.3-L1 | L | Realizar la maniobra en lugar prohibido por norma (sin obstaculizar) | ✔ detectada |  |
| 9.3-L2 | L | Seleccionar un espacio claramente inferior a la longitud del vehículo, entrando totalmente con la parte posterior | ✘ sin soportar | sin medición del espacio de estacionamiento |

## 9.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 9.4-E1 | E | Vehículo estacionado que sobresale más de su mitad respecto a la alineación de los correctamente estacionados o de las marcas | ✔ detectada |  |
| 9.4-E2 | E | Vehículo estacionado en batería que sobresale más de 1 m de la zona de estacionamiento invadiendo la circulación | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-E3 | E | No ser capaz de colocar la motocicleta sobre el soporte o dejarla caer | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo moto |
| 9.4-E4 | E | Abrir la puerta o descender del vehículo sin observar, obstaculizando | ✔ detectada | E por iniciativa propia o a instancia del examinador |
| 9.4-D1 | D | Obstaculizar durante la ejecución de la parada o estacionamiento | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-D2 | D | Vehículo estacionado que sobresale menos de su mitad respecto a la alineación o marcas | ✔ detectada |  |
| 9.4-D3 | D | Vehículo estacionado en batería que sobresale más de 0,5 m de la zona de estacionamiento invadiendo la circulación | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-D4 | D | Al estacionar en batería invadir la acera obstaculizando el paso de peatones | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-D5 | D | No utilizar adecuadamente el espacio disponible, obstaculizando | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-D6 | D | Recorrer marcha atrás más de 15 m o invadir un cruce de vías, obstaculizando | ✔ detectada |  |
| 9.4-L1 | L | Al estacionar en batería no dejar el vehículo centrado en el espacio disponible | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-L2 | L | No utilizar adecuadamente el espacio disponible (sin obstaculizar) | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-L3 | L | Forzar o golpear fuertemente el bordillo sin llegar a subirlo | ✘ sin soportar | sin modelo de estacionamiento en batería ni de calzos |
| 9.4-L4 | L | Recorrer marcha atrás más de 15 m o invadir un cruce de vías (sin obstaculizar) | ✔ detectada |  |
| 9.4-L5 | L | Dejar el vehículo sensiblemente oblicuo dentro de la zona de estacionamiento | ✔ detectada |  |
| 9.4-L6 | L | No accionar el freno de estacionamiento | ✔ detectada | al abandonar el puesto de conducción |
| 9.4-L7 | L | No seleccionar la relación de marcha adecuada según pendiente ascendente o descendente | ✔ detectada | al abandonar el puesto de conducción |
| 9.4-L8 | L | No dejar el vehículo debidamente calzado cuando sea reglamentario | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · MMA>3.500 kg, autobuses, conjuntos |
| 9.4-L9 | L | No interrumpir el funcionamiento del motor cuando proceda | ✔ detectada | al abandonar el puesto de conducción |
| 9.4-L10 | L | Abrir la puerta o descender del vehículo sin observar (sin obstaculizar) | ✔ detectada |  |
| 9.4-L11 | L | No colocar la motocicleta sobre el soporte al final de la prueba | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo moto |

## 11.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.1-E1 | E | No respetar las señales de los agentes que regulan la circulación | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) · también policía militar, protección civil, personal de obras |
| 11.1-D1 | D | Detenerse o demorar la reanudación cuando el agente permita el paso, obstaculizando | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) |
| 11.1-L1 | L | Detenerse o demorar la reanudación cuando el agente permita el paso (sin obstaculizar) | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) |

## 11.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.2-E1 | E | Incumplimiento de las señales de reglamentación de un panel de señalización variable | ✘ sin soportar | sin paneles de señalización variable ni barreras · (D) y (L) con el criterio de 11.4 |
| 11.2-E2 | E | Incumplimiento de los dispositivos de barrera | ✘ sin soportar | sin paneles de señalización variable ni barreras |
| 11.2-E3 | E | Rebasar una barrera o semibarrera móvil en movimiento, causando peligro | ✘ sin soportar | sin paneles de señalización variable ni barreras |
| 11.2-D1 | D | Incumplimiento de las señales de un panel de señalización variable (casos menores) | ✘ sin soportar | sin paneles de señalización variable ni barreras |
| 11.2-D2 | D | Rebasar una barrera o semibarrera móvil en movimiento, sin causar peligro | ✘ sin soportar | sin paneles de señalización variable ni barreras |
| 11.2-L1 | L | Incumplimiento de las señales de un panel de señalización variable (casos leves) | ✘ sin soportar | sin paneles de señalización variable ni barreras |

## 11.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.3-E1 | E | No respetar semáforo en intervalo rojo | ✔ detectada · oficial | E también si deja de ver la luz sin invadir la intersección, o si penetra estando el semáforo dentro o al otro lado |
| 11.3-E2 | E | No respetar una luz roja intermitente o dos alternativamente intermitentes por no detenerse ante ellas | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas |
| 11.3-E3 | E | No respetar un semáforo con franja blanca horizontal | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · carril bus (D1/D) |
| 11.3-E4 | E | Pasar a ocupar un carril con luz roja en aspa o no abandonarlo lo antes posible si se enciende | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas |
| 11.3-E5 | E | No ceder el paso a vehículos del carril al que se incorpora, o poner en peligro a peatones, siguiendo flecha verde de semáforo circular | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · peatones: circunstancias de E de 11.5.2 |
| 11.3-E6 | E | No extremar la precaución o no ceder el paso ante una o dos luces amarillas alternativamente intermitentes o flecha negra sobre ellas | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · E con los mismos conceptos de 7.4 (sin visibilidad) |
| 11.3-D1 | D | Detenerse o no reanudar ante semáforo con franja blanca vertical u oblicua, obstaculizando | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · carril bus (D1/D) |
| 11.3-D2 | D | Detenerse sin necesidad o no reanudar ante verde o amarillo intermitente, cuando las circunstancias lo permitan, obstaculizando | ✔ detectada |  |
| 11.3-D3 | D | Rebasar un semáforo amarillo fijo, pudiendo detenerse en condiciones de seguridad | ✔ detectada |  |
| 11.3-D4 | D | Rebasar un semáforo con franja blanca vertical u oblicua iluminada intermitentemente pudiendo detenerse | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · carril bus |
| 11.3-D5 | D | No seguir la dirección de la flecha verde de un semáforo circular sobre fondo negro, obstaculizando | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · una sola D si además incumple la flecha de selección de carril |
| 11.3-L1 | L | Detenerse o no reanudar ante semáforo con franja blanca vertical u oblicua (sin obstaculizar) | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas · carril bus |
| 11.3-L2 | L | Detenerse sin necesidad o no reanudar ante verde o amarillo intermitente (sin obstaculizar) | ✔ detectada |  |
| 11.3-L3 | L | No moderar la velocidad ante una luz amarilla intermitente o dos luces amarillas alternativamente intermitentes | ✘ sin soportar | sin semáforos intermitentes, de carril ni con flechas |

## 11.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.4-E1 | E | Incumplir las señales de prioridad: CEDA EL PASO, STOP (solo o con ámbar intermitente), PRIORIDAD EN SENTIDO CONTRARIO | ✔ detectada | con línea de detención se para ante ella; sin visibilidad, segunda detención donde la haya; sin primera detención = L por 11.5.2; sin segunda = E por 11.4; peatones en paso: criterio de 11.5.2 |
| 11.4-E2 | E | Incumplir las señales de CIRCULACIÓN PROHIBIDA o ENTRADA PROHIBIDA | ✔ detectada |  |
| 11.4-E3 | E | Incumplir las señales de RESTRICCIÓN DE PASO | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-E4 | E | Incumplir la señal de VELOCIDAD MÁXIMA excediendo en más de 30 km/h | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-E5 | E | Incumplir las SEÑALES DE OBLIGACIÓN | ✔ detectada | tras valorarlo se requiere cumplirla; si no lo hace pudiendo, E |
| 11.4-E6 | E | No respetar la señal de CARRIL RESERVADO PARA AUTOBUSES | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas · excepto D1/D |
| 11.4-D1 | D | Incumplir OTRAS SEÑALES DE PROHIBICIÓN O RESTRICCIÓN | ✔ detectada |  |
| 11.4-D2 | D | No hacer uso de la preferencia ante una señal de prioridad, obstaculizando | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-D3 | D | Incumplir la señal de VELOCIDAD MÁXIMA excediendo en más de 20 y hasta 30 km/h | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-D4 | D | Incumplir la señal de VELOCIDAD MÍNIMA | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-L1 | L | Incumplir la señal de VELOCIDAD MÁXIMA excediendo en más de 10 y hasta 20 km/h | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-L2 | L | Incumplir la señal ADVERTENCIAS ACÚSTICAS PROHIBIDAS | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-L3 | L | Obstaculizar a los peatones en vías señalizadas como calle residencial o Zona 30 | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-L4 | L | No dejar pasar a los animales en las cañadas debidamente señalizadas | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |
| 11.4-L5 | L | No seguir la dirección indicada por no observar adecuadamente una señal de orientación | ✘ sin soportar | sin señales de velocidad mínima, advertencias acústicas, calle residencial ni cañadas |

## 11.5.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.5.1-E1 | E | Circular parcial o totalmente por la izquierda de una o dos líneas longitudinales continuas que separan sentidos opuestos | ✔ detectada | salvo excepciones reglamentarias arts. 88 y 89 |
| 11.5.1-E2 | E | Atravesar una o dos líneas longitudinales continuas que separan sentidos opuestos | ✔ detectada | salvo excepciones reglamentarias arts. 88 y 89 |
| 11.5.1-D1 | D | Atravesar o circular sobre una línea longitudinal continua que separa carriles del mismo sentido | ✔ detectada |  |
| 11.5.1-D2 | D | Circular sobre líneas longitudinales discontinuas, obstaculizando | ✘ sin soportar | sin carriles estrechos ni la distinción entre obstaculizar o no al circular sobre línea discontinua · excepto en calzadas con carriles estrechos |
| 11.5.1-L1 | L | Circular sobre líneas longitudinales discontinuas (sin obstaculizar) | ✔ detectada |  |

## 11.5.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.5.2-E1 | E | No dejar pasar a peatones o ciclistas que cruzan en los lugares señalizados (paso de peatones, carril bici, paso de ciclistas) | ✔ detectada · oficial | E cuando se les obliga a desviarse, detenerse o modificar su paso; referencia: distancia al carril del aspirante ≤ un carril |
| 11.5.2-D1 | D | Obstaculizar a peatones o ciclistas que esperan o cruzan en lugares señalizados | ✔ detectada · oficial | D cuando se les obliga a seguir esperando, o cruzan y el aspirante franquea sin incurrir en E; los que esperan deben mostrar intención de cruzar |
| 11.5.2-D2 | D | Obligar a peatones o ciclistas a modificar notablemente su trayectoria por estar detenido sin justificación sobre los pasos señalizados | ✘ sin soportar | sin modelo de peatones que modifican su trayectoria |
| 11.5.2-L1 | L | Rebasar total o parcialmente una línea transversal de detención continua o discontinua | ✔ detectada · oficial | en la discontinua si hay visibilidad antes de la línea; mismo criterio que el STOP |
| 11.5.2-L2 | L | Detenerse sin justificación sobre un paso para peatones o para ciclistas | ✔ detectada |  |

## 11.5.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.5.3-E1 | E | Incumplir el mandato de las señales horizontales de CEDA EL PASO, detención obligatoria o STOP (sola o con ámbar intermitente) | ✘ sin soportar | sin cebreados |
| 11.5.3-E2 | E | Incumplir la señal de LIMITACIÓN DE VELOCIDAD excediendo en más de 30 km/h | ✘ sin soportar | sin cebreados |
| 11.5.3-E3 | E | Atravesar o circular por la izquierda de un cebreado que separa sentidos opuestos | ✘ sin soportar | sin cebreados · salvo excepciones arts. 88 y 89 |
| 11.5.3-E4 | E | Circular por un carril reservado para otros vehículos (bus, taxis y ciclos) | ✔ detectada | no se califica en D1/D en carril bus |
| 11.5.3-D1 | D | Incumplir la señal de LIMITACIÓN DE VELOCIDAD excediendo en más de 20 y hasta 30 km/h | ✘ sin soportar | sin cebreados |
| 11.5.3-D2 | D | No seguir la dirección indicada por una FLECHA DE SELECCIÓN DE CARRIL sobre un carril delimitado | ✔ detectada |  |
| 11.5.3-D3 | D | Entrar en un cebreado que separa carriles del mismo o de distinto sentido | ✘ sin soportar | sin cebreados |
| 11.5.3-L1 | L | Incumplir la señal de LIMITACIÓN DE VELOCIDAD excediendo en más de 10 y hasta 20 km/h | ✘ sin soportar | sin cebreados |

## 11.5.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 11.5.5-E1 | E | No respetar la cuadrícula de líneas amarillas entrando cuando previsiblemente pueda quedar inmovilizado, obstaculizando | ✘ sin soportar | sin cuadrículas ni líneas amarillas en el bordillo |
| 11.5.5-D1 | D | No respetar la cuadrícula de líneas amarillas entrando cuando previsiblemente pueda quedar inmovilizado (sin obstaculizar) | ✘ sin soportar | sin cuadrículas ni líneas amarillas en el bordillo |
| 11.5.5-L1 | L | Incumplir la línea amarilla continua, discontinua o en zig-zag en bordillo o junto al borde de la calzada | ✘ sin soportar | sin cuadrículas ni líneas amarillas en el bordillo |

## 12.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.1-E1 | E | Circular negligentemente, sin el alumbrado correspondiente, en condiciones de notable falta de visibilidad | ✔ detectada | por iniciativa propia o por indicación necesaria del examinador |

## 12.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.2-L1 | L | No utilizar el alumbrado de posición en los supuestos en que su uso es obligatorio | ✔ detectada | una vez calificado se indica que lo encienda; si no lo hace, E por 12.1 |

## 12.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.3-L1 | L | No utilizar el alumbrado de cruce en situaciones de disminución de visibilidad o cuando su uso es obligatorio por norma | ✔ detectada | si no hay activación automática debe encenderlo manualmente; una vez calificado se indica que lo active; si no, E por 12.1 |

## 12.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.4-E1 | E | Utilizar el alumbrado de carretera produciendo deslumbramiento causando peligro | ✔ detectada |  |
| 12.4-L1 | L | No utilizar el alumbrado de carretera en los supuestos en que su uso es obligatorio | ✘ sin soportar | sin zonas sin alumbrado público · una vez calificado se indica que lo encienda; si no, E por 12.1 |
| 12.4-L2 | L | Utilizar el alumbrado de carretera donde está prohibido | ✔ detectada | L en vías de poblado o con el vehículo parado o estacionado |

## 12.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.5-E1 | E | No utilizar la luz trasera (antiniebla) con falta o disminución de visibilidad cuando su uso es obligatorio, causando peligro | ✘ sin soportar | sin visibilidad reducida con peligro |
| 12.5-L1 | L | Utilizar la luz trasera (antiniebla) cuando no se dan las condiciones reglamentarias | ✔ detectada |  |
| 12.5-L2 | L | No utilizar la luz antiniebla cuando su uso es obligatorio | ✔ detectada |  |

## 12.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 12.6-L1 | L | Utilizar las luces de emergencia cuando no se dan las condiciones reglamentarias | ✔ detectada |  |

## 13.1.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.1-D1 | D | No conseguir el encendido del motor | ✘ sin soportar | sin modelo de encendido repetido ni del apagado reglamentario · tras margen suficiente se anota y se indica cómo hacerlo |
| 13.1.1-L1 | L | Accionar la puesta en marcha con velocidad seleccionada provocando salto | ✔ detectada | si hay peligro, E por 15.1.1 o 15.1.2 |
| 13.1.1-L2 | L | Insistir en la puesta en marcha cuando el motor ya funciona | ✘ sin soportar | sin modelo de encendido repetido ni del apagado reglamentario |
| 13.1.1-L3 | L | No proceder al apagado del motor cuando sea reglamentario hacerlo | ✘ sin soportar | sin modelo de encendido repetido ni del apagado reglamentario |

## 13.1.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.2-E1 | E | Confusión de pedal | ✘ sin soportar | sin modelo de la confusión de pedales · si hay peligro, E por 15.1.1 o 15.1.2 |
| 13.1.2-L1 | L | No utilizar correctamente el embrague por desembragar sin justificación | ✔ detectada |  |

## 13.1.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.3-E1 | E | Confusión de pedal | ✘ sin soportar | sin modelo de la confusión de pedales · si hay peligro, E por 15.1.1 o 15.1.2 |
| 13.1.3-D1 | D | Disminuir velocidad de forma brusca | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo D1/D según brusquedad (D o L) |
| 13.1.3-L1 | L | Disminuir velocidad de forma brusca por no utilizar el freno con antelación, progresividad y repartiendo la frenada | ✔ detectada | siempre L en los demás permisos |

## 13.1.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.4-E1 | E | Confusión de pedal | ✘ sin soportar | sin modelo de la confusión de pedales · si hay peligro, E por 15.1.1 o 15.1.2 |
| 13.1.4-L1 | L | No utilizar el acelerador con progresividad, suavidad y decisión | ✔ detectada |  |

## 13.1.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.5-E1 | E | No utilizar la relación de marcha adecuada en descensos prolongados para que el motor actúe como freno (casos graves en vehículos pesados) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · (D) o (L) según velocidad, pendiente, peso y abuso del freno; L para el resto de vehículos |
| 13.1.5-D1 | D | No desactivar el freno de estacionamiento afectando ostensiblemente a la marcha del vehículo | ✔ detectada | según velocidad/espacio recorrido; se indica que lo desactive |
| 13.1.5-D2 | D | No utilizar la relación de marcha adecuada en descensos prolongados para que el motor actúe como freno (casos moderados) | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · vehículos pesados |
| 13.1.5-L1 | L | No utilizar la relación de marcha adecuada en función de la velocidad del vehículo o de las circunstancias del tráfico y de la vía | ✔ detectada | no se penaliza si rectifica con prontitud |
| 13.1.5-L2 | L | Poner punto muerto antes de detenerse, no aprovechando la retención del motor | ✔ detectada |  |
| 13.1.5-L3 | L | No utilizar la relación de marcha adecuada en descensos prolongados para que el motor actúe como freno (casos leves) | ✘ sin soportar | sin descensos prolongados |
| 13.1.5-L4 | L | Calados del motor por no seleccionar la relación de marcha adecuada | ✔ detectada | una falta L por cada calado |

## 13.1.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.6-D1 | D | Calados sucesivos del motor por no desactivar el freno de estacionamiento ante una misma situación | ✔ detectada | con dos calados en la misma situación se anotan y se indica que lo desactive |
| 13.1.6-L1 | L | No desactivar el freno de estacionamiento, aunque no afecte a la marcha del vehículo | ✔ detectada | se indica que lo desactive |
| 13.1.6-L2 | L | Calados del motor producidos puntualmente por no desactivar el freno de estacionamiento | ✔ detectada |  |

## 13.1.7

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.7-D1 | D | Soltar momentáneamente las dos manos del volante/manillar, siempre que no exista pérdida de dominio | ✘ sin soportar | no se modela la posición de las manos en el volante |
| 13.1.7-L1 | L | Sujeción con una sola mano sin justificación | ✘ sin soportar | no se modela la posición de las manos en el volante |
| 13.1.7-L2 | L | Ligeras desviaciones de trayectoria, con las dos manos al volante o al soltar una para cambiar de marcha | ✔ detectada |  |
| 13.1.7-L3 | L | Giro brusco del volante por no percibir con anticipación la trayectoria de la vía | ✔ detectada |  |
| 13.1.7-L4 | L | Estando en movimiento, mantener las manos cruzadas durante un giro o coger el volante por el interior | ✘ sin soportar | no se modela la posición de las manos en el volante |

## 13.1.8

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.1.8-L1 | L | No realizar una conducción eficiente durante el desarrollo de la prueba | ✔ detectada | se anota una sola vez al finalizar; no se valora en maniobras especiales |

## 13.2.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.1-L1 | L | Utilizar el embrague antes que el freno o simultáneamente sin necesidad | ✔ detectada | según velocidad y/o espacio recorrido |
| 13.2.1-L2 | L | Calado del motor | ✔ detectada | una falta L por cada calado |

## 13.2.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.2-E1 | E | Dejar caer el vehículo más de 50 cm en sentido contrario al pretendido | ✔ detectada |  |
| 13.2.2-D1 | D | Arranque brusco o a saltos | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · (D) o (L) según brusquedad solo en D1/D |
| 13.2.2-L1 | L | Calado del motor | ✔ detectada | una falta L por cada calado |
| 13.2.2-L2 | L | Aceleraciones en vacío | ✔ detectada | según revoluciones del motor |
| 13.2.2-L3 | L | Arranque brusco o a saltos | ✔ detectada | siempre L en los demás permisos |

## 13.2.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.3-D1 | D | Realizar los cambios con brusquedad | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · (D) o (L) según brusquedad solo en D1/D |
| 13.2.3-L1 | L | Realizar los cambios con brusquedad | ✘ sin soportar | sin detección de cambios bruscos ni de reducciones sin soltar el embrague · siempre L en los demás permisos |
| 13.2.3-L2 | L | Rascados o dificultad al introducir una marcha por no utilizar correctamente el embrague | ✔ detectada |  |
| 13.2.3-L3 | L | Reducir a una marcha inferior y no soltar el embrague | ✘ sin soportar | sin detección de cambios bruscos ni de reducciones sin soltar el embrague · según afecte a velocidad y/o espacio recorrido |

## 13.2.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.4-E1 | E | Dejar caer el vehículo más de 50 cm en sentido contrario al pretendido | ✘ sin soportar | sin modelo de retroceso en curva |
| 13.2.4-D1 | D | Desembragar en curva o en cambio de dirección | ✔ detectada | (D) o (L) según velocidad y/o trazado |
| 13.2.4-L1 | L | Desembragar en curva o en cambio de dirección (casos leves) | ✔ detectada |  |

## 13.2.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.5-D1 | D | Frenar en curva sin necesidad | ✔ detectada | (D) o (L) según velocidad, trazado y circunstancias |
| 13.2.5-L1 | L | Frenar en curva sin necesidad (casos leves) | ✔ detectada |  |

## 13.2.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 13.2.6-L1 | L | Mantener accionado el acelerador mientras se cambia de marcha | ✔ detectada | tener presente la conducción eficiente |
| 13.2.6-L2 | L | No revolucionar lo suficiente el motor en los cambios a marchas más largas, produciéndose traqueteo del motor | ✘ sin soportar | sin detección del traqueteo del motor |

## 14.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 14.1-E1 | E | Desconocimiento de la situación o del manejo del mando del limpiaparabrisas cuando sea imprescindible por falta de visibilidad | ✔ detectada | por iniciativa propia o indicación del examinador; si no se activa el sistema automático y es imprescindible, L; una vez calificado se indica que lo active y si no, E |
| 14.1-L1 | L | No utilizar el limpia/lavaparabrisas cuando sea necesario | ✔ detectada |  |

## 14.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 14.2-E1 | E | Desconocimiento de la situación o del manejo del mando de señales acústicas cuando por seguridad sea necesaria su utilización | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) |
| 14.2-L1 | L | No utilizar las señales acústicas cuando sea necesario | ✘ sin soportar | no se evalúa no usar el claxon cuando es necesario |
| 14.2-L2 | L | Utilizar las señales acústicas de forma antirreglamentaria | ✔ detectada |  |

## 14.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 14.3-E1 | E | Desconocimiento de la situación o del manejo de los mandos relacionados con la seguridad cuando sea necesaria su utilización | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) |
| 14.3-D1 | D | No desactivar el freno eléctrico, afectando ostensiblemente a la marcha del vehículo | ✘ sin soportar | sin freno eléctrico · se indica que lo desactive; si no sabe, E por desconocimiento |
| 14.3-L1 | L | No utilizar el freno eléctrico, de escape, retarder, etc. cuando las circunstancias lo requieran | ✘ sin soportar | sin freno eléctrico · tras uso reiterado del freno de servicio en descenso notable y prolongado; si no sabe, E |
| 14.3-L2 | L | No desactivar el freno eléctrico (sin afectar ostensiblemente a la marcha) | ✘ sin soportar | sin freno eléctrico |
| 14.3-L3 | L | Iniciar la marcha con una puerta abierta o mal cerrada | ✔ detectada | L si fue advertido en el tablero; se indica que la cierre; en D1/D, si no lo hace, E |

## 14.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 14.4-E1 | E | Desconocimiento de la situación o del manejo de los mandos relacionados con la visibilidad | ✔ detectada |  |
| 14.4-L1 | L | No hacer uso de los sistemas de desempañado o antideslumbramiento cuando sea necesario | ✔ detectada | una vez calificado se indica que los utilice; si no sabe, E por desconocimiento |

## 15.1.1

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.1-E1 | E | Golpear a personas, animales, vehículos o elementos | ✔ detectada · oficial |  |

## 15.1.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.2-E1 | E | Crear un riesgo cierto y relevante para otros usuarios, obligándoles a modificar bruscamente la trayectoria o la velocidad | ✔ detectada · oficial | la evasiva debe haberse hecho en el lugar y momento necesarios o al activarse el sistema de alerta de tráfico cruzado (RCTA), con visibilidad; no se califica el aviso sonoro/visual; no dejarse influenciar por reacciones exageradas |

## 15.1.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.3-E1 | E | Girar o circular invadiendo, total o parcialmente, la zona de sentido contrario, en lugar o circunstancias de reducida visibilidad | ✔ detectada |  |

## 15.1.4

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.4-E1 | E | Perder el dominio sobre el vehículo | ✔ detectada · oficial | cuando el alumno no es capaz de controlar la trayectoria en relación con la velocidad desarrollada |
| 15.1.4-D1 | D | Acompañar reiteradamente con los pies el movimiento de la motocicleta en arrancadas y detenciones | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo moto, por pérdida de equilibrio |

## 15.1.5

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.5-E1 | E | Caída de la motocicleta | — no aplica al B | no es del permiso B turismo (motocicleta, camión, autobús o conjuntos) · solo moto A1/A2 (no aplica al permiso B); gravedad según índice de la guía |

## 15.1.6

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.1.6-E1 | E | Ayudar al aspirante dando instrucciones con signos, palabras o ejerciendo acción directa sobre los mandos, alterando el desarrollo de la prueba | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) · por causa imputable al aspirante; no se califica el aviso del sistema ni una intervención incorrecta del profesor o sistema (AEB) |

## 15.2

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.2-E1 | E | Subir al bordillo con alguna de las ruedas | ✔ detectada · oficial |  |
| 15.2-L1 | L | Subir al bordillo con una rueda posterior en turismo circulando | ✔ detectada · oficial | no se califica en bordillos rebajados o de poca altura en maniobras de incorporación, estacionamiento, parada y cambio de sentido |

## 15.3

| Id | Grav. | Falta | Estado | Observación |
|---|---|---|---|---|
| 15.3-E1 | E | No seguir reiteradamente las indicaciones del examinador durante la prueba | ◐ por eventos del examinador (Fase 6) | el evaluador la califica; el evento llega del examinador virtual o de los agentes (Fase 6) · reiteradamente = advertido cada vez y al menos en tres ocasiones (salvo los casos de 11.4 como falta leve, que se califican individualmente) |
