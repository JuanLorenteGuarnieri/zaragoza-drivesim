# Módulo: modelo de datos y persistencia local

**Estado:** diseño. Dos familias de datos: (A) **datos del mundo** (estáticos, publicados en Pages) y (B) **datos del usuario** (locales, en el navegador).

## A. Datos del mundo (publicados)

### A.1 Índice de sectores — `data/index.json`
```jsonc
{
  "schemaVersion": 1,
  "dataVersion": "data-v0.1.0",
  "crs": "EPSG:25830",
  "sectorSizeM": 500,
  "origin": { "e": 0, "n": 0 },
  "attribution": [ { "sourceId": "G-06", "text": "…texto exacto exigido…" } ],
  "sectors": [
    { "id": "E1320_N9210", "bbox": [660000, 4605000, 660500, 4605500],
      "files": { "roads": "roads.3f9a1c.bin", "ground": "ground.7b02de.glb" },
      "bytes": { "roads": 48211, "ground": 310442 } }
  ]
}
```
Los nombres incluyen **hash de contenido** → inmutables y cacheables; solo `index.json` cambia entre versiones.

### A.2 Infraestructura vial (lógica)
| Entidad | Campos principales |
|---|---|
| `Node` | id, posición, tipo (intersección, glorieta, extremo) |
| `Edge` | id, nodos, nombre de vía, clase funcional, límite (km/h), zona 30, sentido |
| `Lane` | id, arista, eje (polilínea), ancho, tipo (circulación, bus, bici, aparcamiento), maniobras permitidas, marcas laterales |
| `Connection` | carril origen → carril destino, curva interna, **conjunto de conflictos**, control |
| `Control` | tipo (semáforo / STOP / ceda / prioridad / glorieta), grupo semafórico, fases |
| `Sign` | código del catálogo español (p. ej. R-1 ceda el paso, R-2 STOP, R-301 velocidad máxima) 🟡, posición, orientación, carril al que aplica |
| `Marking` | tipo (continua, discontinua, línea de detención, paso de peatones, flecha, cebreado…), geometría |
| `Crossing` | paso de peatones, grupo semafórico asociado, enlaces del grafo peatonal |
| `Parking`, `BusStop` | geometría, tipo (línea/batería), restricciones |

Formato de desarrollo: JSON legible; formato de producción: binario propio con `schemaVersion` (decisión en ADR-0006). Las validaciones de topología se ejecutan en el pipeline (`geo-pipeline.md`).

### A.3 Reglas DGT — `data/rules/dgt/criterios-2026-12.json`
Ver `dgt-evaluator.md` §5. Se incrusta en el build como recurso estático versionado.

## B. Datos del usuario (locales)

### B.1 IndexedDB — base `zgz-drivesim`
| Almacén | Clave | Contenido |
|---|---|---|
| `meta` | `schemaVersion` | versión del esquema, fecha de creación |
| `profile` | `local` | nombre opcional, preferencias de dificultad |
| `sessions` | `id` | modo (`free`/`practice`/`exam`), zona, inicio, duración, distancia, `appVersion`, `dataVersion`, `rulesVersion`, semilla |
| `incidents` | `id` (índice `sessionId`) | `Incident` completo (ver `dgt-evaluator.md` §6) |
| `exams` | `id` (índice `sessionId`) | resultado, recuentos E/D/L, ruta, informe serializado |
| `lessonProgress` | `lessonId` | estado, mejor puntuación, intentos |
| `replays` *(opcional)* | `sessionId` | semilla + entradas comprimidas para repetir la sesión |
| `customScenarios` | `id` | escenarios definidos por el usuario |

### B.2 LocalStorage — preferencias pequeñas
`zgz:prefs` (calidad gráfica, asignación de controles, unidades, idioma, volumen), `zgz:lastArea`.

### B.3 Migraciones
Cada cambio de esquema incrementa `schemaVersion` y añade una función `migrate(vN → vN+1)` probada con bases de ejemplo. La app nunca abre una base de versión superior a la que entiende (muestra aviso y ofrece exportar).

### B.4 Exportación e importación
```jsonc
{ "format": "zgz-drivesim-backup", "schemaVersion": 1, "appVersion": "…",
  "exportedAt": "2026-12-03T…Z", "data": { "sessions": [], "incidents": [], "exams": [], "lessonProgress": [] },
  "checksum": "sha256:…" }
```
Importación: valida formato y checksum (SubtleCrypto), migra si procede y **fusiona por `id`** (política de conflictos: conservar el más reciente o preguntar). Sin cuentas ni sincronización.

### B.5 Cuota y expulsión 🟡
Se solicita `navigator.storage.persist()` y se muestra `navigator.storage.estimate()`. Los navegadores pueden expulsar el almacenamiento (p. ej. Safari limita el almacenamiento escribible por scripts tras un periodo sin interacción) → la app **recuerda exportar copias** y avisa cuando `persist()` no se concede. Se verifica en S-10.

### B.6 Privacidad
Todo permanece en el dispositivo. No hay envío de datos. Los informes pueden contener ubicaciones del simulador (no del usuario real).

---
## Estado de implementación del formato vial (Fase 3, 06/12/2026)
El subconjunto de A.2 necesario para la Fase 3 está **implementado y validado** en `src/sim-core/road/types.ts` (esquema v1): nodos, aristas, carriles, **conexiones con control**, señales, marcas (línea de detención por carril), pasos de peatones y planes semafóricos. Conflictos, prioridades y semáforos se **derivan al cargar** (no se almacenan). Los **datos reales no existen todavía**; el único fichero es `data/test/test-town.road.json` (sintético). Ver ADR-0012 y `road-network.md`.

## Estado de implementación de los datos del usuario (Fase 6, 20/12/2026)
Implementado en `src/storage/` (ADR-0017): IndexedDB `zgz-drivesim` v1 con los almacenes `sessions`, `incidents`, `exams`, `lessonProgress` y `profile`; LocalStorage `zgz:prefs`; copia de seguridad con checksum SHA-256; fusión por clave; mecanismo de migraciones (sin migraciones reales: v1 es el primer esquema); cuota y persistencia. **No** hay almacenes de borradores ni de escenarios personalizados (se añadirán cuando existan esas funciones). S-10 (comportamiento en navegadores reales) **sin verificar**.
