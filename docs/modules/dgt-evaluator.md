# Módulo: evaluador de conducción (criterios DGT)

> **Estado de la implementación (26/12/2026) — ADR-0015 y ADR-0016.** `src/sim-core/evaluator/` (`Evaluator`, detectores `detect-*.ts`, catálogo de **322 faltas / 82 claves**, baremo) e informe en `src/report/`. Se ha incluido el PDF oficial DGT de diciembre de 2026 en `docs/CRITERIOS_DE_CALIFICACION_DICIEMBRE_2026.pdf` y se han marcado 16 filas (`status: 'confirmed'`) tras cotejo visual. Las otras 306 filas siguen basadas provisionalmente en la guía de terceros; la transcripción global permanece parcial. El informe distingue las faltas confirmadas de las provisionales.
>
> **Cobertura (medida con un golden por falta): 120 detectadas + 8 por eventos del examinador, de las 296 que aplican al B (41 %); 168 sin soportar (con motivo) y 26 que no aplican** → `docs/modules/dgt-fault-coverage.md` (`npm run rules:coverage`).
>
> Cómo cerrar S-12: contrastar las 322 filas (la extracción auxiliar está en `data/rules/dgt/guia-fallos-extraccion.txt`) con el PDF oficial, corregir las diferencias en `src/sim-core/evaluator/fault-catalog.ts`, y marcar `confirmed` únicamente las verificadas. El `sha256` y `retrievedAt` del PDF ya están registrados. Las tres filas de calado cotejadas son 13.1.5-L4, 13.2.1-L2 y 13.2.2-L1; no debe mantenerse la referencia anterior a 13.1.2. Al terminar: `npm run rules:emit && npm run rules:coverage && npm test`.

**Fuente normativa:** *Criterios de calificación* de la DGT, **versión de diciembre de 2026**, publicada en la página "Examen práctico en vías abiertas" (actualizada el 01/12/2026) 🟢. Webs de autoescuelas que citan "marzo de 2026" quedan **superadas**: no usarlas como fuente.

> **Aviso obligatorio (UI e informes):** el evaluador es una herramienta formativa. **No es una certificación ni sustituye al examen oficial** ni a un examinador de tráfico. El resultado es una estimación basada en criterios públicos.

## 1. Baremo (🟢, documento oficial)
Se declara **NO APTO** con: 1 falta **eliminatoria (E)**; o 2 **deficientes (D)**; o 1 D + 5 **leves (L)**; o 10 L. Tiempo mínimo de circulación para el permiso B: **25 min** (30 min de cómputo total incluyendo recepción, comprobaciones, maniobras y comunicación del resultado). El documento indica que el recorrido discurre por vías urbanas e interurbanas donde se dan al menos el 80 % de las incidencias del tráfico.

## 2. Estructura de claves (🟢)
Los informes de la DGT usan estas claves (el grupo 10 no existe en la tabla oficial):
1 Comprobaciones previas · 2 Instalación en el vehículo · 3 Incorporación · 4 Progresión normal (4.1 carril, 4.2 separación frontal, 4.3 separación lateral, 4.4 velocidad adaptada, 4.5 velocidad máxima, 4.6 observación) · 5 Desplazamientos laterales · 6 Adelantamientos · 7 Intersecciones · 8 Cambio de sentido · 9 Paradas y estacionamientos · 11 Obediencia de señales (11.1 agentes, 11.2 balizamiento, 11.3 semáforos, 11.4 verticales, 11.5 marcas viales) · 12 Luces · 13 Manejo de mandos · 14 Otros mandos y accesorios · 15 Durante la prueba (15.1 peligro: accidente, maniobra evasiva, falta de visibilidad, pérdida de dominio, intervención del profesor; 15.2 bordillo; 15.3 indicaciones del examinador).

## 3. Reglas explícitamente confirmadas en el documento (🟢)

**Actualización 26/12/2026:** se ha incorporado `docs/CRITERIOS_DE_CALIFICACION_DICIEMBRE_2026.pdf` (SHA-256 `d989b9824459c1975999edca5017a9948841c8c02d2ddc8bc04a7fc54ec60dba`). Se han cotejado visualmente las tres filas de calado indicadas en la tabla: `13.1.5-L4` (`F.STALL_GEAR`), `13.2.1-L2` (`F.STALL_BRAKE`) y `13.2.2-L1` (`F.STALL_START`), todas leves. El resto del catálogo sigue parcialmente basado en la guía de terceros; `transcription` se mantiene en `partial`.
| Clave | Regla | Clasificación |
|---|---|---|
| 4.5 / 11.4 / 11.5.3 | Exceso sobre el límite: > 10 y ≤ 20 km/h · > 20 y ≤ 30 · > 30 | L · D · E |
| 11.4 y 11.5.2/11.5.3 | STOP con línea: primera detención omitida / segunda detención omitida | L (por 11.5.2) · E (por 11.4) |
| 11.3 | No respetar semáforo en rojo | E (con la nota sobre perder de vista la luz) |
| 11.5.2 | Peatón/ciclista cruzando que debe desviarse, detenerse o modificar paso / debe seguir esperando | E · D |
| 13.1.5 / 13.2.1 / 13.2.2 | Calado por marcha incorrecta, frenado y arranque | **L** en las tres filas cotejadas con el PDF oficial de diciembre de 2026 |
| 15.1.1, 15.1.2, 15.1.4, 15.1.6 | Accidente; maniobra evasiva de otros; pérdida de dominio; intervención del profesor/AEB | E |
| 15.2 | Subir al bordillo con alguna rueda (L si es la rueda trasera de un turismo circulando; no se califica en bordillos rebajados en maniobras) | E / L |
| 9.4 | Tiempo máximo del estacionamiento: 2 minutos | — |
| 15.3 | "Reiteradamente" = tres o más ocasiones tras advertencia | — |
| 7.3 | Circular en sentido contrario dejando a la derecha el centro de la glorieta, mediana, isleta | E |

**Todo lo demás se transcribe del PDF con verificación visual** (S-12): el extractor de texto pierde la alineación de columnas E/D/L, de modo que **no se infieren clasificaciones a partir del texto aplanado**.

## 4. Observabilidad en el simulador
| Nivel | Significado | Claves típicas |
|---|---|---|
| **A. Por estado** | Medible con estado del vehículo e infraestructura | 4.1 carril · 4.2 distancia frontal (separación/tiempo) · 4.5 velocidad · 7.3 posición/sentido en glorieta · 7.5 detención en línea · 11.3 semáforos · 11.4/11.5 señales y marcas · 13.1.1–13.2.x (puesta en marcha, embrague, calado, marchas, freno de estacionamiento) · 15.1.1 colisión · 15.2 bordillo · 9.3/9.4 geometría final y tiempo de estacionamiento · señalización con intermitentes (duración y antelación) en 3.2, 5.2, 6.4.2, 7.2, 8.2, 9.2 · 12 luces frente a condiciones simuladas |
| **B. Heurístico** | Requiere umbrales calibrables y juicio; se marca como tal | 4.4 velocidad adaptada · "obstaculizando" (p. ej. otro agente obligado a decelerar > umbral o TTC < umbral por causa del jugador) · "inseguridad" · 15.1.2 maniobra evasiva ajena · 15.1.4 pérdida de dominio (ángulo de deriva/trayectoria) · progresividad de freno/acelerador · 13.1.8 conducción eficiente · separación lateral reglamentaria en adelantamientos |
| **C. Requiere instrumentación virtual** | Necesita un sensor/UI que no existe en un juego convencional | **Observación** (3.1, 5.1, 6.4.1, 7.1, 8.1, 9.1): *cámara de cabeza* con ángulo de mirada hacia espejos/ventanilla en una ventana temporal previa a la maniobra · 1 comprobaciones previas (lista interactiva) · 2 instalación (ajuste de asiento, espejos, cinturón en UI) · 15.1.6 intervención del profesor (examinador virtual con "doble mando" simulado) · 15.3 indicaciones del examinador (voz + ruta; contador de incumplimientos) · 11.1 agentes de tráfico (fase tardía) |
| **D. Fuera de alcance v1** | No aplicable al turismo B inicial | Motocicletas (A1/A2), permisos C/D y vehículos pesados, remolques |

## 5. Arquitectura del evaluador
```
sim-core → SimEvent (colisión, calado, cruce de línea, cambio de marcha…)
         → RuleEngine (prioridades/límites/señales)  ─┐
 muestreo 10 Hz de estado ────────────────────────────┤→ Detectores (uno por regla) → Incident
                                                      │
                  reglas versionadas (JSON generado de N-01) ─┘
Incident → Evaluator (acumula, aplica baremo, agrupa repeticiones) → ExamReport (JSON + HTML imprimible)
```
- **Independiente del motor físico:** solo consume eventos y estado; reproducible en Node con trazas grabadas.
- **Datos de reglas:** `data/rules/dgt/criterios-2026-12.json` con `source{url, sha256, retrievedAt}`, `rules[]` con clave, clasificación E/D/L, nivel de observabilidad, id de detector y parámetros; texto parafraseado (no se copia el documento íntegro).
- **Versionado:** cada informe guarda el `rulesVersion` aplicado; cambiar de versión de criterios no reinterpreta informes antiguos.

## 6. Esquema de incidencia
```ts
interface Incident {
  id: string;
  examKey: string;                       // "11.5.2"
  ruleId: string; rulesVersion: string;  // "dgt-2026-12"
  severity: 'E' | 'D' | 'L';
  observability: 'state' | 'heuristic' | 'instrumented';
  simTime: number;
  position: { x: number; y: number; z: number };   // marco local
  geo?: { lat: number; lon: number };
  roadContext: { edgeId: string; laneId: string; limitKmh: number; zone30: boolean; control?: string };
  vehicleState: { speedKmh: number; rpm: number; gear: number; clutch: number; brake: number; parkingBrake: boolean; indicators: string };
  evidence: Array<{ kind: string; value: number | string; threshold?: number | string }>;
  note?: string;
}
```

## 7. Informe local
`ExamReport` incluye: resultado (APTO/NO APTO según baremo), recuento E/D/L, línea temporal, mapa de incidencias, claves DGT, recomendaciones y el **aviso de §0**. Se guarda en IndexedDB y se exporta como JSON; impresión HTML con el diálogo del navegador. Sin servicios externos.

## 8. Pruebas
Trazas sintéticas con resultado esperado (*golden files*) por regla: STOP sin detenerse, semáforo rojo, exceso 15/25/35 km/h, calado ×3, bordillo, glorieta en sentido contrario, peatón en paso; y un recorrido limpio sin incidencias. Ver `TEST_PLAN.md`.

## 9. Implementación (Fases 5 y 5b)
```
RuleEngine ─ ruleEvents ─┐
tren motriz ─ calado ────┤
colisiones ─ contactos ──┤                                       ┌ eventsDetector   (29 eventos, calado por causa, contactos)
estado + mandos + vía ───┼→ EvaluationFrame → Evaluator.observe ─┼ heuristicsDetector (evasiva, pérdida de dominio, freno de mano)
mirada ──────────────────┤                    ↑ EVALUATOR_THRESHOLDS ┼ controlsDetector (sección 13)
instalación / entorno ───┤                    ↑ catálogo 322 faltas  ┼ contextDetector  (observación, incorporación, intermitentes, adaptación…)
equipo (luces, limpia…) ─┤                                       ├ installationDetector / equipmentDetector
examinador / agentes ────┘                                       └ examinerDetector (eventos de la Fase 6)
                                  → Incident[] (fusión + escalada) → finish() → ExamReport → renderReportHtml()
```
- **Fusión**: misma familia (`group`) + discriminador (paso, movimiento, otro vehículo) dentro de `mergeSeconds` = una incidencia (`occurrences`), con la gravedad máxima alcanzada. Calado: sin fusión (excepto los sucesivos con el freno de mano, que escalan a D).
- **Exceso de velocidad** (🟢): ≤ 10 → nada; > 10 y ≤ 20 → L; > 20 y ≤ 30 → D; > 30 → E (desigualdad estricta).
- **Calado** por causa: freno de mano puesto (13.1.6), frenar sin embrague (13.2.1), marcha inadecuada (13.1.5), o arranque (13.2.2). Todas L.
- **Observación** (cámara de cabeza, J/L en el laboratorio): L por no mirar antes de un desplazamiento (5.1), un giro (7.1), una incorporación (3.1) o abrir la puerta (9.4).
- **Intermitentes en giros** (7.2): omitido, contrario, tardío (< 2 s), excesivo (> 12 s), no mantenido y no extinguido; en incorporaciones (3.2): omitido, contrario, tardío y no extinguido.
- **Mandos** (13.x): embrague pisado rodando, frenada brusca, acelerador a golpes, marcha inadecuada, punto muerto antes de detenerse, volante brusco, embrague antes que freno, retroceso > 0,5 m, aceleraciones en vacío, arranque a saltos, rascadas, embrague/freno en curva, acelerador al cambiar, conducción eficiente (al final).
- **Instalación y accesorios**: cinturón (E/L), espejos, puerta; luces según el entorno con escalada de L a E (12.1), antiniebla, emergencia, carretera (deslumbramiento E / en poblado L), limpiaparabrisas, desempañado/parasol, claxon sin motivo.
- **Contexto**: conducción anormalmente lenta, paradas sin causa, no reanudar ante el verde, parada dentro del cruce o antes de la línea, marcha atrás > 15 m, puerta (freno, marcha, motor, observación, obstaculizar), velocidad en giros.
- **Accidente con la IA**: `vehicle-contact.ts` detecta el solapamiento de cajas; sin respuesta física.

## 10. Qué NO evalúa todavía
168 faltas necesitan modelos que el simulador no tiene (cada una indica el motivo en `docs/modules/dgt-fault-coverage.md`): adelantamientos completos y ser adelantado, estacionamiento en batería y cambio de sentido como maniobras, carriles interurbanos / reversibles, túneles, señalización variable y barreras, semáforos especiales, cebreados y cuadrículas amarillas, cesiones con prioridad a vehículos / ciclistas / peatones, vehículos prioritarios, posición de manos y confusión de pedales. 8 faltas dependen del examinador virtual y de los agentes (Fase 6). La concordancia con examinadores humanos **no está medida**.
