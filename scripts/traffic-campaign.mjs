#!/usr/bin/env node
/**
 * Campaña de semillas de la Fase 4: ejecuta el mundo completo (200 vehículos + 100 peatones sobre la malla sintética) durante `segundos` con cada
 * semilla, juzgando a cada vehículo con el RuleEngine y comprobando solapamientos de cuerpos y atropellos.
 *
 *   npm run traffic:campaign -- [semillas separadas por comas] [segundos]
 *   npm run traffic:campaign -- 11,3,77,5,21,8,42,100 600
 *
 * Sale con código 1 si alguna semilla no sale limpia. Cada semilla de 600 s tarda ≈ 1 min en un portátil.
 */
import { TrafficWorld } from '../src/sim-core/traffic/world.ts';
import { gridWorld, newOracle, runWorld, summarize } from '../src/sim-core/traffic/testing.ts';

const seeds = (process.argv[2] ?? '11,3,77,5,21,8,42,100').split(',').map(Number);
const seconds = Number(process.argv[3] ?? 600);
const rows = [];
for (const seed of seeds) {
  const { net, sig } = gridWorld();
  const w = new TrafficWorld(net, sig, { traffic: { seed, targetAgents: 200 }, pedestrians: { seed, targetPedestrians: 100 }, governed: false });
  w.populate();
  const t0 = Date.now();
  const r = runWorld(w, seconds, { oracle: newOracle(net, sig) });
  const events = summarize(r.events);
  const row = {
    seed,
    collisions: r.collisions,
    pedestrianHits: r.pedestrianHits,
    events,
    deadlockRemovals: w.traffic.stats.deadlockRemovals,
    forcedEntries: w.traffic.stats.forcedEntries,
    maxStuckSeconds: Math.round(w.traffic.stats.maxStuckSeconds),
    minAgents: r.minAgents,
    crossings: r.crossings,
    meanStepMs: Math.round(r.tickMs.mean * 1000) / 1000,
    wallSeconds: Math.round((Date.now() - t0) / 100) / 10,
  };
  row.clean = row.collisions === 0 && row.pedestrianHits === 0 && Object.keys(events).length === 0 && row.deadlockRemovals === 0 && row.forcedEntries === 0;
  rows.push(row);
  console.log(JSON.stringify(row));
}
const clean = rows.filter((r) => r.clean).length;
console.log(`\nSemillas limpias: ${clean} de ${rows.length} (${seconds} s cada una)`);
process.exitCode = clean === rows.length ? 0 : 1;
