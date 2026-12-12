# Zaragoza DriveSim

Simulador de conducción urbana y formación vial basado en Zaragoza. Aplicación web **estática** (sin backend) desplegada en **GitHub Pages**. Vehículo inicial: turismo compacto con cambio manual.

> **Estado: Fase 0 (investigación y arquitectura).** Solo existe un despliegue vacío con un sondeo de capacidades del navegador (hito M0). **El simulador aún no está implementado.** Las valoraciones de viabilidad y las decisiones están en `docs/`.
> Simulación formativa, **no oficial**; sin afiliación con la DGT ni con el Ayuntamiento de Zaragoza.

## Empezar (menos de 5 minutos)
Requisitos: Node ≥ 22.
```bash
npm install react react-dom
npm install -D vite @vitejs/plugin-react typescript vitest @types/react @types/react-dom
npm run ci        # typecheck + tests + build + verificación de dist
npm run dev       # servidor local
```
`package.json` no fija versiones de dependencias a propósito (no se pudieron consultar sin red al crear el scaffold): tras instalar, **commitea `package-lock.json`** (el CI usa `npm ci`). Detalles y subruta de Pages: `docs/DEPLOYMENT.md`.

## Estructura
```
.github/workflows/deploy.yml   CI + despliegue a Pages (acciones fijadas por SHA)
scripts/                       resolve-base.mjs (base de Vite), check-dist-base.mjs, s05/ (estudios y bancos de física)
public/probe/                  recursos del sondeo (Range, WebAssembly)
src/
  app/                         assetUrl, sondeo de capacidades
  sim-core/                    simulación SIN DOM (impuesto por tsconfig.sim-core.json)
  lab/                         banco de pruebas de conducción (#/lab: vehículo acoplado, circuito, vista cenital; S-06/Fase 2)
  bench/                       banco de latencia main↔worker (#/bench, S-05)
  sim-host/                    worker de la simulación y fábrica del host (ADR-0011; sin probar en navegador)
  (sim-core/road/              red viaria, semáforos, validación y RuleEngine v1: Fase 3, ADR-0012)
  App.tsx, HomePage.tsx, main.tsx   enrutado por hash, portada con el sondeo M0
tools/                         pipeline geográfico Python (Fase 1; solo desarrollo)
data/                          fixtures y sobrescrituras; NUNCA datos originales
docs/                          documentación (ver abajo)
```
Estructura prevista al crecer (no creada todavía): `src/render`, `src/sim-core/{vehicle,traffic,pedestrians,rules,evaluator,scenarios}`, `src/persistence`, `src/ui`, `tools/geo-pipeline`, `data/{fixtures,overrides,rules}`.

## Documentación
| Documento | Contenido |
|---|---|
| `docs/research/FEASIBILITY_REPORT.md` | **Informe de viabilidad**: límites de Pages, datos, motores, riesgos, estado de evidencia |
| `docs/PRD.md` · `docs/SRS.md` | Producto y requisitos |
| `docs/ARCHITECTURE.md` | Arquitectura, interfaces, qué corre dónde |
| `docs/ROADMAP.md` | Fases, hitos, spikes y tareas |
| `docs/DATA_SOURCES.md` | Inventario de fuentes, licencias y estado |
| `docs/DEPLOYMENT.md` | Despliegue en GitHub Pages |
| `docs/TEST_PLAN.md` · `docs/PERFORMANCE.md` | Pruebas y presupuestos |
| `docs/decisions/` | ADRs |
| `docs/research/` | Informe de viabilidad, resultados de spikes, evaluación de la física (S-05) y acoplamiento del tren motriz (S-14) |
| `docs/modules/` | Física, datos del vehículo, banco de pruebas, tráfico/peatones, evaluador DGT, datos/persistencia, pipeline |

## Licencias y atribución de datos
El código y los datos tendrán licencias separadas (por decidir). Los datos geográficos conservan las licencias de sus fuentes y se atribuyen en la aplicación y en cada `manifest.json`. Ver `docs/DATA_SOURCES.md`.
