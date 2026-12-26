/** Geometría pura del visor urbano. Entrada en decímetros (x este, y norte); salida en metros three.js (z = -norte). */
export type P = [number, number];

export function sectorKeys(xM: number, northM: number, radius: number): string[] {
  const cx = Math.floor(xM / 1000), cy = Math.floor(northM / 1000), keys: string[] = [];
  for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) keys.push(`${cx + i}_${cy + j}`);
  return keys;
}

/** Añade a `out` dos triángulos por tramo, orientados hacia arriba. */
export function ribbon(out: number[], pts: P[], width: number, y: number): void {
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1]![0] / 10, az = -pts[i - 1]![1] / 10, bx = pts[i]![0] / 10, bz = -pts[i]![1] / 10;
    const len = Math.hypot(bx - ax, bz - az);
    if (!len) continue;
    const nx = (-(bz - az) / len) * (width / 2), nz = ((bx - ax) / len) * (width / 2);
    out.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz);
    out.push(ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
  }
}

export interface TerrainGrid { x0: number; y0: number; dx: number; dy: number; nx: number; ny: number; z: number[] }
/** Cota (m) por interpolación bilineal; sin datos, plano. */
export function heightFn(t: TerrainGrid | null): (x: number, y: number) => number {
  if (!t) return () => 0;
  return (x, y) => {
    const fx = Math.max(0, Math.min(t.nx - 1.001, (x - t.x0) / t.dx)), fy = Math.max(0, Math.min(t.ny - 1.001, (y - t.y0) / t.dy));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, at = (a: number, b: number): number => t.z[b * t.nx + a]! / 10;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Banda desplazada `off` m a la derecha del eje; troceada para seguir el relieve, o discontinua si `gap` > 0. */
export function strip(out: number[], pts: P[], off: number, width: number, y: number, dash = 12, gap = 0): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!;
    const len = Math.hypot(bx - ax, by - ay) / 10;
    if (!len) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    const at = (s: number): P => [ax + ux * s + uy * off, ay + uy * s - ux * off];
    for (let s = 0; s < len; s += dash + gap) ribbon(out, [at(s), at(Math.min(len, s + dash))], width, y);
  }
}
