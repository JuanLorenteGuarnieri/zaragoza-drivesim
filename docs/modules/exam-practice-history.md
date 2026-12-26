# Módulo: examen, prácticas e historial (Fase 6)

Rutas de la app: `#/exam`, `#/practice`, `#/history` (además de `#/lab`). Todo se guarda **solo en este navegador**.

| Pieza | Fichero | Notas |
|---|---|---|
| Examinador virtual | `src/exam/examiner.ts` | estados, instrucciones, desobediencia, peticiones, intervención, final |
| Controlador | `src/exam/controller.ts` | preguntas previas → conducción → informe; `ExamHost` |
| Rutas | `src/exam/exam-route.ts` | `grid-a/b/c` (≥ 25 min), `grid-mini` (5 min, no oficial) |
| Preguntas | `src/exam/prechecks.ts` | 8 preguntas formativas |
| Voz | `src/exam/speech.ts` | `speechSynthesis`; sin voz → solo texto |
| Lecciones | `src/practice/lessons.ts`, `runner.ts` | 8 lecciones, criterios medibles |
| Estadísticas | `src/history/stats.ts` | puras |
| Persistencia | `src/storage/*` | IndexedDB, copias, migraciones, prefs, cuota |
| Páginas | `ExamPage.tsx`, `PracticePage.tsx`, `HistoryPage.tsx` | sobre `LabPage` (extensión `DriveExtension`) |

## Cómo se usa
- **Examen**: elegir recorrido y voz → responder 2 preguntas → conducir con las indicaciones (texto y voz; «Repetir indicación») → al terminar, informe imprimible, JSON y guardado automático. Las faltas no se muestran durante la prueba. «Terminar prueba» pide confirmación. Los recorridos oficiales duran ≥ 25 min; el corto no cumple y el informe lo dice.
- **Prácticas**: elegir lección → el escenario se prepara solo (llano, pendiente del 8 % o pueblo) → la lista de criterios se actualiza en vivo → al superarla o agotar el tiempo se guarda el intento. Aquí sí se ven las faltas.
- **Historial**: estadísticas, exámenes (abrir informe, borrar), lecciones, **exportar/importar copia** (con checksum y política de conflictos), estado del almacenamiento y pedir persistencia, borrar todo (con confirmación).

## Qué hace el examinador
Anuncia cada cruce a ≤ 90 m y repite «ahora» a ≤ 30 m en los giros; si el coche toma otro movimiento, anota `instruction-ignored` (3 = eliminatoria 15.3) y rehace la ruta; pide luces / limpiaparabrisas / cinturón cuando faltan; interviene ante pérdida de dominio o maniobra evasiva; con una eliminatoria suspende la prueba a los 3 s; el recorrido solo termina con ≥ 25 min cumplidos (si no, se alarga).

## Límites
Ver `docs/PENDING.md`. En resumen: sin probar en navegadores (voz, IndexedDB, pintado), conductor de pruebas cinemático, sin estacionamiento, sin agentes, preguntas previas no oficiales, gravedades de una guía de terceros.
