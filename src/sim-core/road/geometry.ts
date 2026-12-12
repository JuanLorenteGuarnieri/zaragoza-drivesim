import type { Vec2 } from './types.ts';

/** Polilínea con longitudes acumuladas: posición, rumbo y proyección de un punto (s, d). d > 0 a la IZQUIERDA del sentido de la marcha. */
export class Polyline {
  readonly pts: readonly Vec2[];
  /** Longitud acumulada hasta cada vértice (cum[0] = 0). */
  readonly cum: Float64Array;
  readonly length: number;

  constructor(pts: readonly Vec2[]) {
    if (pts.length < 2) throw new Error('Una polilínea necesita al menos 2 puntos');
    this.pts = pts;
    this.cum = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1] as Vec2;
      const b = pts[i] as Vec2;
      this.cum[i] = (this.cum[i - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.cum[pts.length - 1] as number;
    if (this.length === 0) throw new Error('Polilínea de longitud cero');
  }

  /** Índice del segmento que contiene la distancia s (recortada a [0, length]). */
  private segmentAt(s: number): number {
    const c = this.cum;
    let lo = 0;
    let hi = this.pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((c[mid] as number) <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  pointAt(s: number): Vec2 {
    const t = Math.min(Math.max(s, 0), this.length);
    const i = this.segmentAt(t);
    const a = this.pts[i] as Vec2;
    const b = this.pts[i + 1] as Vec2;
    const segLen = (this.cum[i + 1] as number) - (this.cum[i] as number);
    const u = segLen === 0 ? 0 : (t - (this.cum[i] as number)) / segLen;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }

  /** Rumbo (rad, antihorario desde +x) del tramo en s. */
  headingAt(s: number): number {
    const i = this.segmentAt(Math.min(Math.max(s, 0), this.length));
    const a = this.pts[i] as Vec2;
    const b = this.pts[i + 1] as Vec2;
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  /** Proyección del punto sobre la polilínea: s (m), d con signo (+ izquierda) y distancia absoluta. */
  project(x: number, y: number): { s: number; d: number; dist: number } {
    let best = Infinity;
    let bs = 0;
    let bd = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i] as Vec2;
      const b = this.pts[i + 1] as Vec2;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.min(Math.max(((x - a[0]) * dx + (y - a[1]) * dy) / len2, 0), 1);
      const px = a[0] + t * dx;
      const py = a[1] + t * dy;
      const dist = Math.hypot(x - px, y - py);
      if (dist < best) {
        best = dist;
        bs = (this.cum[i] as number) + t * Math.sqrt(len2);
        const cross = dx * (y - a[1]) - dy * (x - a[0]); // > 0: el punto queda a la izquierda
        bd = cross >= 0 ? dist : -dist;
      }
    }
    return { s: bs, d: bd, dist: best };
  }

  bbox(margin = 0): { minX: number; minY: number; maxX: number; maxY: number } {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of this.pts) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin };
  }
}

/** Bézier cúbica entre `a` (con rumbo `ha`) y `b` (con rumbo `hb`), muestreada en `n` tramos. Las tangentes son un tercio de la cuerda. */
export function bezierBetween(a: Vec2, ha: number, b: Vec2, hb: number, n = 16): Vec2[] {
  const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const k = Math.max(chord / 3, 0.5);
  const p1: Vec2 = [a[0] + Math.cos(ha) * k, a[1] + Math.sin(ha) * k];
  const p2: Vec2 = [b[0] - Math.cos(hb) * k, b[1] - Math.sin(hb) * k];
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * a[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * b[0],
      u * u * u * a[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * b[1],
    ]);
  }
  return out;
}

/** Arco de circunferencia (centro, radio) de `a0` a `a1` (rad; sentido según el signo de a1 − a0), en `n` tramos. */
export function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, n = 16): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Intersección de los segmentos p→q y r→s. Devuelve los parámetros t (en p→q) y u (en r→s) en [0, 1], o null. */
export function segmentIntersection(p: Vec2, q: Vec2, r: Vec2, s: Vec2): { t: number; u: number } | null {
  const rx = q[0] - p[0];
  const ry = q[1] - p[1];
  const sx = s[0] - r[0];
  const sy = s[1] - r[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((r[0] - p[0]) * sy - (r[1] - p[1]) * sx) / den;
  const u = ((r[0] - p[0]) * ry - (r[1] - p[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

/** Diferencia angular normalizada a (−π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}
