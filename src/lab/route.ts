export type Route = 'home' | 'lab' | 'bench';

/** Enrutado por hash (ADR-0002): `#/lab` = banco de conducción; `#/bench` = banco S-05; cualquier otra cosa, la portada. */
export function parseHashRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  return path === 'lab' ? 'lab' : path === 'bench' ? 'bench' : 'home';
}
