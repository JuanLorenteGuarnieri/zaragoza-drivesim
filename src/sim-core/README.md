# sim-core

Lógica de simulación **sin dependencias de DOM, React ni motor gráfico**.
`tsconfig.sim-core.json` no incluye la librería DOM: si algo de aquí usa `window`/`document`, `npm run typecheck` falla.
Debe ejecutarse igual en el hilo principal, en un Web Worker y en Node (tests y repeticiones deterministas).
Ver `docs/ARCHITECTURE.md` §4.
