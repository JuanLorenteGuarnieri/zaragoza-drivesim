import type { ObstacleKind } from './collision.ts';
import { CollisionWorld } from './collision.ts';
import type { Terrain } from './terrain.ts';

/**
 * Circuito de pruebas del laboratorio de conducción (#/lab): un aparcamiento de 200 × 100 m con muros, un bordillo, dos edificios,
 * una fila de conos, una colina del 10 % a lo largo de x y una zona con pendiente transversal. Es DATO puro (se dibuja en la
 * vista cenital y se carga en el mundo de colisión y el terreno), sin dependencias de interfaz. Coordenadas locales en metros;
 * el coche sale en el origen mirando a +x.
 */
export interface TrackPolygon {
  readonly kind: ObstacleKind;
  readonly points: ReadonlyArray<readonly [number, number]>;
}

/** Punto de arranque por defecto del laboratorio: origen del circuito de pruebas (metros, m). */
export const LAB_START = { x: 0, y: 0, psi: 0 } as const;

/** Coordenadas del punto de arranque en Zaragoza (lat 41.632129134305494, lon −0.8863191434365585),
 *  convertidas al marco ENU del simulador (decímetros, origen = centro del bbox de Zaragoza).
 *  x ≈ +33079 dm (+3308 m al este del centro), y ≈ −34517 dm (−3452 m al sur). */
export const ZGZ_START = { x: 33079, y: -34517, psi: 0 } as const;

const rect = (x0: number, y0: number, x1: number, y1: number): ReadonlyArray<readonly [number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Muro de `t` m de grosor centrado en el segmento a→b, como polígono (para dibujarlo igual que lo ve la colisión). */
function wallPolygon(ax: number, ay: number, bx: number, by: number, t: number): ReadonlyArray<readonly [number, number]> {
  const len = Math.hypot(bx - ax, by - ay);
  const px = (-(by - ay) / len) * (t / 2);
  const py = ((bx - ax) / len) * (t / 2);
  return [
    [ax + px, ay + py],
    [bx + px, by + py],
    [bx - px, by - py],
    [ax - px, ay - py],
  ];
}

export const LAB_TRACK: readonly TrackPolygon[] = [
  // Perímetro del aparcamiento: x ∈ [−40, 160], y ∈ [−40, 60]
  { kind: 'wall', points: wallPolygon(-40, -40, 160, -40, 0.4) },
  { kind: 'wall', points: wallPolygon(160, -40, 160, 60, 0.4) },
  { kind: 'wall', points: wallPolygon(160, 60, -40, 60, 0.4) },
  { kind: 'wall', points: wallPolygon(-40, 60, -40, -40, 0.4) },
  // Bordillo largo paralelo a la recta de salida (a la derecha del coche)
  { kind: 'curb', points: wallPolygon(0, -6, 120, -6, 0.2) },
  // Dos edificios
  { kind: 'building', points: rect(60, 22, 90, 45) },
  { kind: 'building', points: rect(105, 20, 128, 40) },
  // Fila de conos (0,3 × 0,3 m) para esquivar, a lo largo de y = 8
  ...[20, 32, 44, 56, 68].map((x): TrackPolygon => ({ kind: 'wall', points: rect(x - 0.15, 8 - 0.15, x + 0.15, 8 + 0.15) })),
];

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** Colina del 10 % entre x = 20…50 (sube 3 m), meseta hasta 70 y bajada del 10 % hasta 100; y zona inclinada en y ≥ 25. */
export const LAB_TERRAIN: Terrain = {
  heightAt: (x, y) => clamp((x - 20) * 0.1, 0, 3) - clamp((x - 70) * 0.1, 0, 3) + 0.06 * clamp(y - 25, 0, 20),
};

/** Carga los obstáculos del circuito en un mundo de colisión. */
export function buildLabWorld(world = new CollisionWorld()): CollisionWorld {
  for (const p of LAB_TRACK) world.addPolygon(p.points, p.kind);
  return world;
}
