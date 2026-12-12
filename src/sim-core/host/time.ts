/** Reloj de pared en ms sin depender de la librería DOM (sim-core no la incluye): `performance.now()` si existe, si no `Date.now()`. */
export function wallClockMs(): number {
  const p = (globalThis as { performance?: { now(): number } }).performance;
  return p !== undefined ? p.now() : Date.now();
}
