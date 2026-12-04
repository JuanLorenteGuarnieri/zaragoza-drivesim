export type Route = 'home' | 'lab';

/** Enrutado por hash (ADR-0002): `#/lab` abre el banco de pruebas; cualquier otra cosa, la portada. */
export function parseHashRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  return path === 'lab' ? 'lab' : 'home';
}
