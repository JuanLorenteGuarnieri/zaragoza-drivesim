import * as THREE from 'three';
import type { P } from './geo.ts';

type Building = { id?: string | number; pts: P[]; h: number; holes?: P[][] };
export interface Footprint { ring: THREE.Vector2[]; holes: THREE.Vector2[][]; h: number }
const same = (a: P, b: P): boolean => a[0] === b[0] && a[1] === b[1];
const closed = (p: P[]): boolean => p.length > 3 && same(p[0]!, p.at(-1)!);

/** Elimina puntos adyacentes repetidos y garantiza un cierre explícito. */
function clean(points: P[], close = true): P[] {
  const out: P[] = [];
  for (const p of points) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return [];
    if (!out.length || !same(out.at(-1)!, p)) out.push([p[0], p[1]]);
  }
  if (close && out.length > 2 && !same(out[0]!, out.at(-1)!)) out.push([...out[0]!] as P);
  if (out.length > 1 && same(out[0]!, out.at(-1)!)) {
    // Se conserva una sola copia del vértice de cierre.
    while (out.length > 2 && same(out.at(-2)!, out[0]!)) out.splice(out.length - 2, 1);
  }
  return out;
}

function intersects(a: P, b: P, c: P, d: P): boolean {
  const orient = (p: P, q: P, r: P): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const on = (p: P, q: P, r: P): boolean => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const x = orient(a, b, c), y = orient(a, b, d), z = orient(c, d, a), w = orient(c, d, b);
  if (((x > 0 && y < 0) || (x < 0 && y > 0)) && ((z > 0 && w < 0) || (z < 0 && w > 0))) return true;
  return (x === 0 && on(a, b, c)) || (y === 0 && on(a, b, d)) || (z === 0 && on(c, d, a)) || (w === 0 && on(c, d, b));
}

/** Rechaza anillos con cruces propios, área nula o vértices no finitos. */
function valid(points: P[]): boolean {
  if (!closed(points)) return false;
  const n = points.length - 1;
  if (n < 3) return false;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i]!, b = points[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
    for (let j = i + 1; j < n; j++) {
      // Aristas consecutivas y primera/última comparten vértice de forma legítima.
      if (j === i || j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (intersects(a, b, points[j]!, points[(j + 1) % n]!)) return false;
    }
  }
  return Math.abs(area) > 1;
}

/** Une fragmentos del mismo elemento OSM, conserva patios y descarta contornos inválidos/duplicados. */
export function footprints(list: Building[]): Footprint[] {
  const done: Building[] = [];
  const fragments = new Map<string, Building[]>();
  list.forEach((b, index) => {
    if (closed(b.pts)) { done.push(b); return; }
    if (b.pts.length <= 1) return;
    // No se mezclan contornos de edificios distintos por una coincidencia accidental de coordenadas.
    const key = b.id === undefined ? `anonymous:${index}` : `osm:${b.id}`;
    fragments.set(key, [...(fragments.get(key) ?? []), b]);
  });

  // Une extremos coincidentes en cualquier orientación. Se limita al lote recibido (sector actual).
  for (const group of fragments.values()) {
    const open = group.map((b) => ({ ...b, pts: clean(b.pts, false) })).filter((b) => b.pts.length > 1);
    while (open.length) {
      const b = open.pop()!;
      let pts = [...b.pts];
      for (let i = 0; i < open.length && !closed(pts); i++) {
        const q = open[i]!.pts;
        let merged: P[] | null = null;
        if (same(pts.at(-1)!, q[0]!)) merged = pts.concat(q.slice(1));
        else if (same(pts.at(-1)!, q.at(-1)!)) merged = pts.concat([...q].reverse().slice(1));
        else if (same(pts[0]!, q.at(-1)!)) merged = q.slice(0, -1).concat(pts);
        else if (same(pts[0]!, q[0]!)) merged = [...q].reverse().slice(0, -1).concat(pts);
        if (merged) { pts = merged; open.splice(i, 1); i = -1; }
      }
      if (closed(pts)) done.push({ ...b, pts });
    }
  }

  const seen = new Set<string>();
  return done.flatMap((b) => {
    const outer = clean(b.pts);
    if (!valid(outer)) return [];
    const key = outer.slice(0, -1).map((q) => `${q[0]},${q[1]}`).sort().join(';');
    if (seen.has(key)) return [];
    seen.add(key);
    const ring = outer.slice(0, -1).map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    const holes = (b.holes ?? []).map((points) => clean(points)).filter(valid).map((points) => {
      const hole = points.slice(0, -1).map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
      // El contorno exterior se normaliza antihorario; los huecos, horario.
      if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
      return hole;
    });
    return [{ ring, holes, h: Number.isFinite(b.h) && b.h > 0 ? b.h : 9 }];
  });
}
