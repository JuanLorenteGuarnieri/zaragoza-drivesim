// S-05 · Latencia ida y vuelta main↔worker a 120 mensajes/s con buffers transferibles frente a copia estructurada.
// Uso: node scripts/s05/worker-latency.mjs
// OJO: usa worker_threads de Node, NO Web Workers de un navegador. Es una referencia de orden de magnitud;
// la cifra que decide es la de la página #/bench en el navegador.
import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';

const worker = new Worker(new URL('./echo-worker.mjs', import.meta.url));
const HZ = 120;
const SECONDS = 10;

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function runCase(label, floats, transfer) {
  return new Promise((resolve) => {
    const samples = [];
    const n = HZ * SECONDS;
    let sent = 0;
    const pending = new Map();
    worker.removeAllListeners('message');
    worker.on('message', (msg) => {
      const t0 = pending.get(msg.id);
      if (t0 !== undefined) {
        samples.push(performance.now() - t0);
        pending.delete(msg.id);
      }
      if (samples.length === n) {
        samples.sort((a, b) => a - b);
        resolve({ label, p50: percentile(samples, 0.5), p95: percentile(samples, 0.95), p99: percentile(samples, 0.99), max: samples[samples.length - 1] });
      }
    });
    const start = performance.now();
    const tick = () => {
      if (sent >= n) return;
      const data = new Float32Array(floats);
      const msg = { id: sent, buffer: data.buffer };
      pending.set(sent, performance.now());
      if (transfer) worker.postMessage(msg, [data.buffer]);
      else worker.postMessage({ id: sent, buffer: data.buffer.slice(0) });
      sent++;
      const next = start + (sent * 1000) / HZ;
      setTimeout(tick, Math.max(0, next - performance.now()));
    };
    tick();
  });
}

const cases = [
  ['vehículo (64 floats) · transferible', 64, true],
  ['vehículo (64 floats) · copia', 64, false],
  ['vehículo + 200 agentes (1 464 floats) · transferible', 64 + 200 * 7, true],
  ['vehículo + 200 agentes (1 464 floats) · copia', 64 + 200 * 7, false],
  ['vehículo + 1 000 agentes (7 064 floats) · transferible', 64 + 1000 * 7, true],
];
console.log(`Node ${process.version} · ${HZ} mensajes/s · ${SECONDS} s por caso · latencia ida y vuelta (ms)`);
for (const [label, floats, transfer] of cases) {
  const r = await runCase(label, floats, transfer);
  console.log(`${r.label.padEnd(58)} p50=${r.p50.toFixed(3)} p95=${r.p95.toFixed(3)} p99=${r.p99.toFixed(3)} max=${r.max.toFixed(3)}`);
}
await worker.terminate();
