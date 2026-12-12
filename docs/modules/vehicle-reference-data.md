# Datos de referencia del vehículo

**Coche de referencia (provisional):** SEAT Ibiza 1.0 MPI 80 CV, 5 velocidades. Elegido por ser un turismo compacto habitual en autoescuelas y por tener fichas técnicas completas. **Si tu coche real es otro, dime el modelo y versión** y se sustituye (`IBIZA_1_0_MPI` en `src/sim-core/vehicle/params.ts`).
Leyenda: 🟢 ficha técnica consultada el 04/12/2026 (autopista.es, km77.com, encyCARpedia) · 🟡 fuente divulgativa o fórmula de manual · 🔴 estimación mía sin fuente.

## 1. Parámetros
| Parámetro | Valor | Origen |
|---|---|---|
| Motor | 999 cc, 3 cilindros, atmosférico | 🟢 |
| Potencia máxima | 59 kW a 6250–6300 rpm | 🟢 |
| Par máximo | 93 N·m a 3750–3900 rpm | 🟢 |
| Curva de par por debajo de 3000 rpm | 1000 rpm: 60 · 2000: 80 · 3000: 90 N·m | 🔴 (por encima de 3750 se ajusta a los 59 kW publicados) |
| Masa con conductor | 1110 kg (1036 kg en vacío + 75 kg) | 🟢 |
| Cx·A | 0,7029 m² (Cx 0,33 × 2,13 m²) | 🟢 |
| Neumático | 185/65 R15 → radio ≈ 0,31 m | 🟢 medida · 🟡 radio dinámico |
| Desarrollos a 1000 rpm | 6,1 / 11,8 / 19,0 / 26,2 / 31,2 km/h (1.ª–5.ª), 6,7 (marcha atrás) | 🟢 → relaciones totales derivadas |
| Prestaciones publicadas (validación) | 0–100 km/h: 15,3 s · velocidad máxima 169–170 km/h | 🟢 |
| Capacidad del embrague | 150 N·m (≈ 1,6 × el par máximo) | 🟡 diseño típico 1,4–1,8× el par; el fabricante LuK indica que siempre supera el par máximo |
| Ralentí objetivo | 950 rpm | 🟡 rango habitual 600–1000 rpm; tu coche ≈ 1000; motores pequeños suelen pedir algo más (750–900) |
| Ayuda de arranque de la centralita | +350 rpm al despegar, retirada al acoplar; autoridad 0,7 de acelerador | 🔴 calibrada por **comportamiento** (que salga sin acelerar), no medida. Hay constancia 🟡 de sistemas que suben el régimen a ~1100–1400 rpm al soltar el embrague |
| Inercia del motor | 0,14 kg·m² | 🔴 |
| Arrastre del motor | 7·tanh(ω/5) + 0,03·ω N·m (≈ 10 N·m a 950 rpm) | 🔴 coherente con una presión media de fricción ≈ 1,5 bar (T = FMEP·V/4π ≈ 12 N·m) 🟡 |
| Rodadura · inercia de ruedas · rendimiento | 0,011 · 3,0 kg·m² · 0,92 | 🔴 |

## 2. Contraste con los datos publicados (ejecutado)
| Medida | Modelo | Publicado | Diferencia |
|---|---|---|---|
| Velocidad máxima (5.ª a fondo) | 165 km/h | 169–170 km/h | −2,7 % |
| 0–100 km/h (conductor simulado: salida de 1,4 s, cambios a 5500–6300 rpm) | 16,7–17,7 s | 15,3 s | +9 % a +16 % |
| Desarrollos a 1000 rpm | exactos | — | derivados de los datos |
| Creep en 1.ª sin acelerar | ≈ 5,7–6,1 km/h a 940–1000 rpm | 6,1 km/h a 1000 rpm | coherente |

**No se ha ajustado el modelo para forzar el 15,3 s:** la diferencia es atribuible a la curva de par estimada a bajo régimen y a que el conductor simulado no es un piloto de pruebas.

## 3. Qué falla de verdad y qué no sabemos
- Los valores 🔴 pueden estar equivocados y afectan al tacto del embrague y del ralentí. La forma de mejorarlos es **tu coche real**: rpm de ralentí en caliente, a qué rpm despega sin acelerar, km/h que alcanza en 1.ª sin acelerar.
- La "ayuda de arranque" es una simplificación de una función de centralita que cada fabricante implementa distinto; está activa por defecto y se puede desactivar en el banco para comparar con un coche más antiguo.
- No hay curva real de par; no se modelan arranque en frío, aire acondicionado ni alternador (cargas que cambian el ralentí).

## 4. Chasis (S-05)
| Parámetro | Valor | Origen |
|---|---|---|
| Batalla · vías delantera/trasera | 2,564 m · 1,525 / 1,505 m | 🟢 km77.com |
| Tracción · estabilizadora · suspensión trasera | delantera · solo delante · eje torsional | 🟢 km77.com |
| Reparto de pesos (con conductor) | 61 % delante / 39 % detrás | 🔴 típico de tracción delantera |
| Altura del centro de gravedad | 0,52 m | 🔴 |
| Inercia de guiñada | 1650 kg·m² | 🔴 (una caja de 1,78 × 4,06 m y 1110 kg daría ≈ 1820) |
| Inercia de cada rueda | 0,8 kg·m² | 🔴 |
| Reparto del balanceo (eje delantero) | 62 % | 🔴 |
| Neumático: μ · rigidez longitudinal · rigidez lateral · forma · sensibilidad a la carga | 0,9 · 17 · 12 · 1,5 · 0,12 | 🔴 (rigidez lateral ≈ 630 N/° por neumático a 3 kN, orden de magnitud habitual 🟡) |
| Frenos: par total · reparto delantero | 3000 N·m · 80 % (disco delante, tambor detrás) | 🔴 (sin ABS) |
