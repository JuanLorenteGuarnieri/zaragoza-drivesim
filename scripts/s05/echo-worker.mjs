import { parentPort } from 'node:worker_threads';
// Devuelve cada mensaje (instantánea) tal cual; si llega un ArrayBuffer lo transfiere de vuelta.
parentPort.on('message', (msg) => {
  if (msg.buffer instanceof ArrayBuffer) parentPort.postMessage(msg, [msg.buffer]);
  else parentPort.postMessage(msg);
});
