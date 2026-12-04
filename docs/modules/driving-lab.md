# Banco de pruebas de conducción (`#/lab`)

**Para qué sirve:** cerrar el spike **S-06** con evidencia que solo existe en un navegador real: ¿se puede aprender a salir sin calar con teclado y ratón? Es una herramienta de desarrollo, no el simulador: solo hay **tren motriz longitudinal** (sin dirección, neumáticos ni ciudad) y los parámetros son de referencia, sin calibrar.

**Cómo abrirlo:** `npm run dev` y `http://localhost:5173/#/lab` (o en Pages: `https://USUARIO.github.io/REPO/#/lab`). Desde la portada hay un enlace.

## Qué contiene
| Parte | Qué hace |
|---|---|
| Cuadro | Cuentarrevoluciones (zona de calado en ámbar, línea roja desde 6500), marcha, velocidad, avisos de estado |
| Pedales | Acelerador, freno y embrague. **Arrastra con el ratón** sobre una barra para usarla como pedal analógico (la zona rayada del embrague es el punto de contacto) |
| Ajustes | Ritmo de suelta del embrague con tecla (0,5–4 s), pendiente (−15 a +15 %), exigir embrague para cambiar, **ayuda anticalado** |
| Sesión y registro | Calados, arranques, retroceso acumulado, distancia, eventos recientes |
| Evaluación | Tres notas (1–5) y notas libres; **"Generar y copiar resumen"** crea un JSON con tus notas, métricas de la sesión y rendimiento |

## Controles
| Tecla | Acción |
|---|---|
| ↑ / W · ↓ / S | Acelerador · Freno (con rampa, como un pedal) |
| Shift izq. o C | Embrague: pisa rápido; al soltar sube al ritmo configurado |
| 1–5 · N · R · E/Q | Marchas · punto muerto · marcha atrás (solo parado) · secuencial |
| Intro o I | Arranque (mantener; solo en punto muerto o con el embrague pisado) |
| Espacio | Freno de mano (alterna) |

Nota: en Windows, pulsar Shift cinco veces seguidas abre el aviso de "Teclas especiales"; si te molesta, usa **C** para el embrague.

## Protocolo de prueba (≈10 minutos)
1. **Arranque en frío:** "Reiniciar (motor parado)". Con marcha puesta y embrague suelto no debe arrancar; en N, mantén Intro: arranca y el ralentí se estabiliza cerca de 850 rpm.
2. **Salida en llano:** pisa embrague (Shift), pulsa 1, mantén ↑ ligeramente y suelta Shift. Repite con 0,8 s, 1,5 s y 3 s de suelta. ¿Cuál se siente natural? ¿Cuántos calados?
3. **Con el ratón:** arrastra la barra de embrague despacio por la zona rayada mientras aceleras con ↑.
4. **Calar a propósito:** suelta el embrague de golpe en 3.ª. Debe aparecer "¡Calado!" y el motor parado.
5. **Cambios:** 1→2→3 con embrague; intenta un cambio sin pisarlo (debe rechazarse y avisar).
6. **Arranque en pendiente:** pendiente +10 %, Espacio (freno de mano), 1.ª, lleva el embrague al contacto con algo de acelerador y quita el freno de mano cuando notes que el coche tira. Mira el **retroceso acumulado**. Repite sin freno de mano.
7. **Freno motor:** en 3.ª a velocidad media suelta el acelerador; compara con N.
8. **Ayuda anticalado:** actívala y repite el punto 2 con suelta de 0,8 s.
9. Rellena las tres notas y pulsa **"Generar y copiar resumen"**; pégalo en el chat.

## Qué voy a mirar en tu resumen
- `session.stalls`, `rollbackM`, `clutchSlipSeconds`: ¿es aprendible o frustrante?
- `perf.avgStepMicros` y `frameP95Ms`: coste real de la física en tu navegador (el presupuesto es ≤ 1,5 ms por paso a 120 Hz).
- Tus notas: ¿el rango de contacto es demasiado estrecho/ancho?, ¿la salida con tecla necesita otro ritmo?, ¿faltan ayudas?

## Qué NO prueba
No prueba la dirección, el agarre lateral, la suspensión ni la ciudad, ni el comportamiento con mando o volante. Tampoco valida el realismo cuantitativo (curvas y relaciones son genéricas).

## Estructura del código
`src/sim-core/clock.ts` (reloj de paso fijo) · `src/sim-core/input/driver.ts` (pedales, reglas de cambio, ayuda anticalado) · `src/lab/session.ts` (sesión y métricas, sin DOM) · `src/lab/keys.ts` · `src/lab/route.ts` · `src/lab/LabPage.tsx` (interfaz). Todo salvo `LabPage.tsx` tiene pruebas ejecutables en Node.
