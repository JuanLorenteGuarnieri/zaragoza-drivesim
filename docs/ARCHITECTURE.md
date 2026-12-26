# Arquitectura — Zaragoza DriveSim

**Estado:** propuesta para revisión. Las decisiones marcadas *provisional* dependen de spikes (`docs/ROADMAP.md`, Fase 0).
**Restricción rectora:** todo lo que se ejecuta en producción es estático y corre en el navegador (ADR-0001). Lo que necesita servidor, red de terceros o procesamiento pesado ocurre **solo en desarrollo/CI**.

## 1. Dos mundos: desarrollo y ejecución

```
 DESARROLLO / CI (puede usar red, Python, GDAL…)              NAVEGADOR (producción, estático)
 ┌──────────────────────────────────────────────┐            ┌────────────────────────────────────┐
 │ Fuentes originales (docs/DATA_SOURCES.md)    │            │ GitHub Pages (HTML/JS/CSS/WASM/    │
 │   │  data/raw  (NO en git)                   │            │   sectores binarios + manifiestos) │
 │   ▼                                          │            └──────────────┬─────────────────────┘
 │ tools/geo-pipeline (Python/GDAL/GeoPandas)   │  Release   ┌──────────────▼─────────────────────┐
 │   normalizar → red de carriles → mallas →    │──assets───▶│ App web (React UI)                 │
 │   colisión → empaquetar sectores + hash      │  (versión) │  ├─ Render (Three.js, provisional) │
 │   │  validación (topología, tamaños)         │     │      │  ├─ SectorStreamer (Cache/IDB)     │
 │   ▼                                          │     │      │  └─ SimulationHost ──────┐         │
 │ Release  data-vX.Y.Z  (activos versionados)  │     ▼      │                          ▼         │
 └──────────────────────────────────────────────┘  CI build  │  Worker: sim-core (sin DOM)        │
        ▲ docs/rules/*.json (criterios DGT)        copia a   │   física · vehículo · tráfico ·    │
                                                   dist/data │   peatones · reglas · evaluador    │
                                                             │  Persistencia: IndexedDB/LocalStore│
                                                             └────────────────────────────────────┘
```

## 2. Subsistemas e interfaces

| # | Subsistema | Responsabilidad | Hilo | Depende de |
|---|---|---|---|---|
| 1 | **UI** (React) | Menús, HUD, historial, configuración, informes | Principal | Persistencia, `SimulationHost` |
| 2 | **Render** | Escena 3D, cámara, espejos, instanciado de agentes | Principal | `WorldSnapshot` |
| 3 | **Geoespacial / SectorStreamer** | Índice de sectores, carga/evicción, decodificación | Principal + worker | Gestión de recursos |
| 4 | **Física del vehículo** | Dinámica propia en f64 (chasis, neumáticos, tren motriz); colisión propia (Rapier solo opcional, ADR-0005) | Worker | Infraestructura vial (colisión) |
| 5 | **Infraestructura vial** | Grafo de carriles, intersecciones, señales, marcas, semáforos | Worker | Sectores |
| 6 | **Tráfico** | IDM, MOBIL, rutas, prioridades | Worker | 5 |
| 7 | **Peatones** | Rutas, cruces, reacción | Worker | 5 |
| 8 | **Reglas de circulación** | Motor único: prioridad, límites, señales, semáforos | Worker | 5 |
| 9 | **Evaluador DGT** | Eventos → incidencias → informe | Worker | 8 |
| 10 | **Escenarios** | Prácticas guiadas, examen (rutas, instrucciones) | Worker/UI | 5, 8, 9 |
| 11 | **Persistencia local** | IndexedDB (historial), LocalStorage (preferencias), exportación | Principal | — |
| 12 | **Gestión de recursos** | Rutas con `base`, caché, verificación de hash | Principal | — |
| 13 | **Pipeline geográfico** | Datos originales → sectores | Solo desarrollo | — |
| 14 | **Build/despliegue** | Vite + Actions → Pages | Solo CI | — |

Los subsistemas 4–10 forman **`sim-core`**: TypeScript puro, **sin DOM, sin React, sin motor gráfico** (se impone con `tsconfig.sim-core.json`, que no incluye la librería DOM). Misma lógica en Worker, hilo principal (depuración) y Node (tests y repeticiones deterministas).

### 2.1 Contratos principales (borrador TypeScript)

```ts
// Ejecuta sim-core; dos implementaciones intercambiables (ADR-0011, implementado en `src/sim-core/host/`): InlineHost (latencia 0; el coche del jugador mientras el mundo sea barato) y WorkerHost (contrapresión, una instantánea doble por fotograma).
interface SimulationHost {
  init(config: SimConfig, sectors: SectorProvider): Promise<void>;
  start(): void; pause(): void; dispose(): void;
  sendInput(frame: InputFrame): void;                 // teclado/ratón/mando normalizados
  onSnapshot(cb: (s: WorldSnapshot) => void): () => void;
  onEvent(cb: (e: SimEvent) => void): () => void;     // incidencias, avisos, voz del examinador
}

// Instantánea para render: buffers transferibles, sin objetos por agente.
interface WorldSnapshot {
  tick: number; simTime: number;
  vehicle: VehicleState;          // pose en marco local, rpm, marcha, embrague, etc.
  agents: { count: number; data: Float32Array };      // [id, tipo, x, y, z, yaw, v]…
  signals: Uint8Array;            // estado de semáforos por id
}

interface SectorProvider {
  index(): Promise<SectorIndex>;                      // pequeño, se carga al inicio
  load(id: SectorId, priority: number): Promise<SectorBundle>;
  release(id: SectorId): void;
}

interface RuleEngine { evaluate(ctx: DrivingContext): RuleEvent[] }   // usado por IA y por evaluador
interface Evaluator  { ingest(e: SimEvent | RuleEvent): void; report(): ExamReport }
```

Regla de oro: **ningún subsistema importa a otro por encima de él en la tabla**; la comunicación es por contratos y eventos.

## 3. Bucle de simulación y concurrencia

- **Fixed timestep** con acumulador. Física/vehículo a **120 Hz** (*provisional*, S-05/S-06); tráfico y peatones a 20–30 Hz; reglas/evaluador por eventos más muestreo a 10 Hz.
- **Render desacoplado:** interpola entre las dos últimas instantáneas.
- **Sin `SharedArrayBuffer`** (GitHub Pages no permite `COOP/COEP`): `postMessage` con `ArrayBuffer` transferibles y doble búfer (ADR-0004).
- **Determinismo:** semilla única de simulación y entradas grabables → permite repeticiones y pruebas de regresión del evaluador.
- **Latencia de entrada:** el worker aplica entradas con marca de tiempo; el coste añadido se midió en S-05 (`#/bench`, 06/12/2026): p99 ≤ 11 ms hasta 200 agentes y 16,5 ms con 1 000 (≤ 1 fotograma). Ver nota en ADR-0004.

## 4. Marcos de coordenadas y precisión

- **Mundo:** ETRS89/UTM30N (EPSG:25830), solo en el pipeline y en los índices.
- **Runtime:** marco local **ENU con origen flotante**. La física propia va en f64; el render (GPU, f32) y cualquier motor de 32 bits exigen **origen flotante con re-basado a ≤ 500 m** (ADR-0009, evidencia en `docs/research/S05_PHYSICS_EVALUATION.md` §4.2).
- Cada sector lleva su origen y transformación; el *streamer* compone sectores vecinos en el marco activo.

## 5. Datos estáticos y sectores

- **Rejilla fija de 500 m** en EPSG:25830 (*provisional*), ID `E{x}_N{y}`. Capas por sector: `roads` (grafo de carriles), `signs`, `markings`, `ground`, `buildings`, `collision`.
- **Anillos de carga** alrededor del vehículo (según velocidad y rumbo): lógica/colisión (cercano) → edificios detallados → LOD lejano. Evicción por LRU con tope de memoria.
- **Índice** `index.json` pequeño + manifiestos por sector con hash de contenido en el nombre; descarga en worker; cacheo en Cache API/IndexedDB (ADR-0006).
- **Formatos:** glTF/GLB con Meshopt/Draco y texturas KTX2 para malla; binario propio versionado para el grafo vial (JSON en desarrollo para depurar).
- Presupuestos en `docs/PERFORMANCE.md`.

## 6. Persistencia

IndexedDB para historial, intentos, incidencias y progreso; LocalStorage para preferencias; exportación/importación en JSON con `schemaVersion` y migraciones. Ver `docs/modules/data-model.md`.

## 7. Seguridad y privacidad

Sin secretos ni claves en el frontend. Sin analítica ni telemetría por defecto. Los datos de usuario no salen del dispositivo. Dependencias externas en tiempo de ejecución: **ninguna esencial**.

## 8. Qué corre dónde

| Componente | Desarrollo/CI | Navegador |
|---|---|---|
| Descarga y normalización de datos | ✔ | ✘ |
| Construcción de grafo vial, mallas, colisión | ✔ | ✘ |
| Validación de datos y tamaños | ✔ | ✘ (solo comprobación de hash/versión) |
| Transcripción de reglas DGT a JSON | ✔ | ✘ (solo lectura) |
| Streaming y decodificación de sectores | ✘ | ✔ |
| Física, tráfico, peatones, reglas, evaluador | tests | ✔ |
| Informes de examen | ✘ | ✔ (HTML/JSON local; impresión del navegador) |

## 9. Riesgos arquitectónicos abiertos

1. Estabilidad del embrague con paso fijo de 120 Hz (S-06).
2. Coste de la comunicación worker↔render con muchos agentes (S-08).
3. ~~Acoplamiento del tren motriz con las ruedas del chasis~~ **prototipado en S-14 (06/12/2026)**: estable; quedan el reptado con el motor calado en marcha, la calibración de frenada y ayuda de arranque, y el re-basado de origen (ADR-0009).
4. Tamaño real de los sectores frente al presupuesto de Pages (S-07).

## Visor urbano (`#/city`)
`src/city/` carga los sectores en un radio de 2 km con three.js (cámara libre, sin física). CesiumJS no se usa aquí: los datos ya están en metros locales.
