/** Fuente única de carriles, cruces y líneas de detención (tráfico, marcas y evaluador). Sin DOM ni three.js. */
import type { P } from './geo.ts';
export interface Road { pts: P[]; type: string; lanes?: number; oneway?: string; tunnel?: string }
export interface Control { p: P; type: string; dir?: string }
export interface Line { x: number; y: number; psi: number; type: string; off: number; wide: number; w: number; one: boolean; group: number }
const WIDTH: Record<string, number> = { motorway: 11, trunk: 10, primary: 10, secondary: 9, tertiary: 8, residential: 6.5, service: 4 };
const NO_JUNCTION = /^(footway|path|pedestrian|steps|cycleway|track|corridor|construction|proposed|platform|bridleway|service)$/;

/** Sección transversal (m). `per` = carriles por sentido. */
export function section(r: Road): { w: number; total: number; per: number; laneW: number; one: boolean } {
  const one = r.oneway === 'yes' || r.oneway === '-1';
  const w = r.lanes ? r.lanes * 3.25 : (WIDTH[r.type.replace('_link', '')] ?? 5);
  const total = r.lanes ?? (w < 6 ? 1 : one && w < 9 ? 1 : 2);
  const per = one ? total : Math.max(1, Math.floor(total / 2));
  return { w, total, per, laneW: one ? w / total : w / (2 * per), one };
}

type Ref = { r: Road; i: number };
type Arm = { psi: number; half: number };
const heading = (a: P, b: P): number => Math.atan2(b[1] - a[1], b[0] - a[0]);
function index(roads: Road[]): { at: Map<string, Ref[]>; arms: (k: string) => Arm[] } {
  const at = new Map<string, Ref[]>();
  for (const r of roads) {
    if (NO_JUNCTION.test(r.type) || (r.tunnel && r.tunnel !== 'no')) continue;
    r.pts.forEach((p, i) => { const k = String(p); if (!at.has(k)) at.set(k, []); at.get(k)!.push({ r, i }); });
  }
  const arms = (k: string): Arm[] => (at.get(k) ?? []).flatMap(({ r, i }) =>
    [i - 1, i + 1].filter((j) => r.pts[j]).map((j) => ({ psi: heading(r.pts[i]!, r.pts[j]!), half: section(r).w / 2 })));
  return { at, arms };
}
/** Retranqueo desde el nodo: semiancho de la vía transversal más ancha. */
const setback = (arms: Arm[], psi: number): number => Math.min(12, Math.max(0, ...arms.filter((a) => Math.abs(Math.sin(a.psi - psi)) > 0.3).map((a) => a.half))) + 0.5;

/** Polígono (envolvente convexa, m) de cada cruce de 3 o más ramales. */
export function junctions(roads: Road[]): P[][] {
  const { at, arms } = index(roads), out: P[][] = [];
  for (const [k, refs] of at) {
    const list = arms(k);
    if (list.length < 3) continue;
    const [x, y] = refs[0]!.r.pts[refs[0]!.i]!.map((v) => v / 10) as P;
    const pts = list.flatMap((a): P[] => {
      const s = setback(list, a.psi), c = Math.cos(a.psi), n = Math.sin(a.psi);
      return [-1, 1].map((side): P => [x + c * s - n * side * a.half, y + n * s + c * side * a.half]);
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const chain = (list: P[]): P[] => {
      const h: P[] = [];
      for (const p of list) {
        while (h.length > 1) {
          const a = h.at(-2)!, b = h.at(-1)!;
          if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(p);
      }
      return h.slice(0, -1);
    };
    out.push([...chain(pts), ...chain([...pts].reverse())]);
  }
  return out;
}

/** Coloca cada semáforo, STOP y ceda antes del cruce, una vez por acceso. `rest`: los que no tienen vía cargada. */
export function stopLines<T extends Control>(roads: Road[], controls: T[]): { lines: Line[]; rest: T[] } {
  const { at, arms } = index(roads), lines: Line[] = [], rest: T[] = [], refs = new Map<string, number>();
  for (const q of controls) {
    type Hit = { r: Road; j: number; dir: number; dist: number; found: boolean };
    const hits: Hit[] = [];
    for (const { r, i } of at.get(String(q.p)) ?? []) {
      for (const dir of [1, -1]) {
        if ((r.oneway === 'yes' && dir < 0) || (r.oneway === '-1' && dir > 0) || (q.dir === 'forward' && dir < 0) || (q.dir === 'backward' && dir > 0)) continue;
        let j = i, dist = 0;
        while (dist <= 30 && arms(String(r.pts[j])).length < 3 && r.pts[j + dir]) { dist += Math.hypot(r.pts[j + dir]![0] - r.pts[j]![0], r.pts[j + dir]![1] - r.pts[j]![1]) / 10; j += dir; }
        const found = dist <= 30 && arms(String(r.pts[j])).length >= 3;
        if (found ? r.pts[j - dir] : r.pts[i - dir] || r.pts[i + dir]) hits.push({ r, j: found ? j : i, dir, dist, found });
      }
    }
    if (!hits.length) { rest.push(q); continue; }
    const found = hits.filter((h) => h.found), min = Math.min(...found.map((h) => h.dist));
    for (const h of found.length ? found.filter((h) => h.dist === min) : hits) {
      const { r, j, dir } = h, node = r.pts[j]!, k = String(node);
      const psi = r.pts[j - dir] ? heading(r.pts[j - dir]!, node) : heading(node, r.pts[j + dir]!);
      let x = node[0] / 10, y = node[1] / 10, d = psi;
      if (h.found) { // retrocede siguiendo el trazado
        let left = setback(arms(k), psi + Math.PI) + 1, m = j;
        while (r.pts[m - dir]) {
          const a = r.pts[m]!, b = r.pts[m - dir]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10;
          d = heading(b, a);
          if (len >= left) break;
          left -= len; m -= dir; x = b[0] / 10; y = b[1] / 10;
        }
        x -= Math.cos(d) * left; y -= Math.sin(d) * left;
      }
      if (lines.some((l) => l.type === q.type && Math.hypot(l.x - x, l.y - y) < 6 && Math.cos(l.psi - d) > 0.8)) continue;
      if (!refs.has(k)) refs.set(k, d);
      const s = section(r);
      lines.push({ x, y, psi: d, type: q.type, off: s.one ? 0 : s.w / 4, wide: s.one ? s.w : s.w / 2, w: s.w, one: s.one, group: Math.abs(Math.sin(d - refs.get(k)!)) > 0.7 ? 1 : 0 });
    }
  }
  return { lines, rest };
}
