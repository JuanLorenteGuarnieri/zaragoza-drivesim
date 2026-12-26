import { describe, expect, it } from 'vitest';
import { gridWorld, newOracle, runWorld, summarize } from './testing.ts';
import { TrafficWorld } from './world.ts';

declare const console: { log(...args: unknown[]): void };

/**
 * Criterios de aceptación de la Fase 4 (`docs/ROADMAP.md`):
 *  1. 10 min con ≥ 200 agentes sin bloqueo ni colisiones entre IA.
 *  2. Presupuesto de CPU de `PERFORMANCE.md` (tráfico ≤ 3 ms a 20 Hz).
 *  3. Ninguna infracción de la IA detectada por el evaluador en ejecución limpia.
 *
 * ⚠ Se prueban con UNA semilla fija sobre la malla SINTÉTICA en Node (no en un navegador, no en Zaragoza). Que pase con esta semilla no demuestra
 * que pase con todas: la tasa sobre varias semillas está en `docs/decisions/ADR-0014-traffic-and-pedestrians.md` y se mide con `npm run traffic:campaign`.
 */
describe('Fase 4 · criterios de aceptación', () => {
  it('10 minutos con 200 vehículos y 100 peatones: sin choques, sin atropellos, sin infracciones del evaluador y sin bloqueos', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 11, targetAgents: 200 }, pedestrians: { seed: 11, targetPedestrians: 100 }, governed: false });
    const placed = w.populate();
    expect(placed.vehicles).toBe(200);
    expect(placed.pedestrians).toBe(100);

    const r = runWorld(w, 600, { oracle: newOracle(net, sig) });

    expect(r.collisions, r.collisionSamples.join('; ')).toBe(0);
    expect(r.pedestrianHits, r.pedestrianHitSamples.join('; ')).toBe(0);
    expect(summarize(r.events)).toEqual({});
    expect(w.traffic.stats.deadlockRemovals).toBe(0);
    expect(w.traffic.stats.forcedEntries).toBe(0);
    expect(w.traffic.stats.maxStuckSeconds).toBeLessThan(170);
    // la simulación estuvo viva: población sostenida, flujo de entrada/salida y muchos cruces de peatones
    expect(r.minAgents).toBeGreaterThanOrEqual(190);
    expect(w.traffic.stats.despawned).toBeGreaterThan(100);
    expect(r.crossings).toBeGreaterThan(200);
  }, 600000);

  it('presupuesto de CPU en Node: 200 vehículos + 150 peatones cuestan < 3 ms de media y < 6 ms en el percentil 95 por paso de 20 Hz', () => {
    const { net, sig } = gridWorld();
    const w = new TrafficWorld(net, sig, { traffic: { seed: 5, targetAgents: 200 }, pedestrians: { seed: 5, targetPedestrians: 150 }, governed: false });
    w.populate();
    runWorld(w, 30); // calentamiento (compilación JIT)
    const r = runWorld(w, 120);
    // eslint-disable-next-line no-console
    console.log(`[rendimiento] 200 vehículos + 150 peatones: media ${r.tickMs.mean.toFixed(3)} ms, p95 ${r.tickMs.p95.toFixed(3)} ms, máx ${r.tickMs.max.toFixed(2)} ms por paso`);
    expect(r.tickMs.mean).toBeLessThan(3);
    expect(r.tickMs.p95).toBeLessThan(6);
    expect(r.minAgents).toBeGreaterThanOrEqual(190);
  }, 300000);
});
