/** Señales verticales, marcas pintadas y mobiliario. Las no presentes en OSM se infieren de la red viaria. */
import * as THREE from 'three';
import type { Sector } from './world.ts';
import { section } from './lanes.ts';
import type { P } from './geo.ts';
type G = CanvasRenderingContext2D;
export type Put = (id: string, geo: () => THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw: number, pitch?: number) => void;
type Road = Sector['roads'][number];

const mats = new Map<string, THREE.Material>();
function tex(id: string, w: number, h: number, draw: (g: G) => void, offset = 0): THREE.Material {
  let m = mats.get(id);
  if (!m) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d')!);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    mats.set(id, (m = new THREE.MeshBasicMaterial({ map, alphaTest: 0.4, polygonOffset: offset > 0, polygonOffsetFactor: -offset, polygonOffsetUnits: -offset * 4 })));
  }
  return m;
}
const text = (g: G, t: string, x: number, y: number, size: number, color: string): void => {
  g.fillStyle = color; g.font = `bold ${size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
};
const line = (g: G, color: string, w: number, ...p: number[]): void => {
  g.strokeStyle = color; g.lineWidth = w; g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.stroke();
};
const person = (g: G, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(66, 46, 7, 0, 7); g.fill(); line(g, c, 7, 66, 55, 60, 78, 48, 96); line(g, c, 7, 60, 78, 74, 96); line(g, c, 6, 50, 70, 64, 60, 78, 72); };
const GLYPH: Record<string, string> = { 'R-400a': '↱', 'R-400b': '↰', 'R-400c': '↑', 'R-402': '⟳', 'P-3': '🚦', 'P-4': '⟳', 'P-15a': '︵', 'P-22': '🚲', 'S-1': '🛣', 'S-11': '↑', 'S-17': 'P', 'S-19': 'BUS', 'S-28': '🏠' };

/** Textura de una señal española por código (R-301:50, P-20, S-13...). */
export function sign(code: string): THREE.Material {
  const [id, val] = code.split(':') as [string, string?];
  return tex('s' + code, 128, 128, (g) => {
    const poly = (fill: string, ...p: number[]): void => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.closePath(); g.fillStyle = fill; g.fill(); };
    const disc = (fill: string, r: number): void => { g.fillStyle = fill; g.beginPath(); g.arc(64, 64, r, 0, 7); g.fill(); };
    const glyph = GLYPH[id];
    if (id === 'R-101') { disc('#c4161c', 62); g.fillStyle = '#fff'; g.fillRect(24, 53, 80, 22); }
    else if (id === 'R-308') { disc('#c4161c', 62); disc('#1d5fb8', 49); line(g, '#c4161c', 12, 28, 28, 100, 100); }
    else if (id === 'R-400a' || id === 'R-400b' || id === 'R-400c' || id === 'R-402') { disc('#fff', 63); disc('#1d5fb8', 59); text(g, glyph!, 64, 68, 80, '#fff'); }
    else if (id[0] === 'R') { disc('#c4161c', 62); disc('#fff', 49); text(g, val ?? id.slice(2), 64, 67, val ? 52 : 26, '#111'); }
    else if (id[0] === 'P') { poly('#c4161c', 64, 3, 126, 114, 2, 114); poly('#fff', 64, 23, 108, 103, 20, 103); if (id === 'P-20' || id === 'P-21') { g.save(); g.translate(19, 27); g.scale(0.7, 0.7); person(g, '#111'); g.restore(); } else text(g, glyph ?? '!', 64, 80, 38, '#111'); }
    else { g.fillStyle = '#1d5fb8'; g.fillRect(4, 4, 120, 120); if (id === 'S-13') { poly('#fff', 64, 14, 116, 108, 12, 108); person(g, '#111'); } else text(g, glyph ?? id, 64, 68, glyph && glyph.length < 2 ? 76 : 34, '#fff'); }
  });
}

/** Marca blanca sobre calzada; la parte superior del lienzo apunta en el sentido de marcha. */
export function marking(id: string): THREE.Material {
  return tex('m' + id, 128, 256, (g) => {
    const W = '#eee', head = (x: number, y: number, dx: number, dy: number): void => { g.fillStyle = W; g.beginPath(); g.moveTo(x + dx * 30, y + dy * 30); g.lineTo(x + dy * 20, y + dx * 20); g.lineTo(x - dy * 20, y - dx * 20); g.fill(); };
    if (id.startsWith('arrow')) {
      line(g, W, 14, 64, 250, 64, 110);
      if (id.includes('S')) { line(g, W, 14, 64, 112, 64, 40); head(64, 42, 0, -1); }
      if (id.includes('L')) { line(g, W, 14, 67, 150, 36, 110); head(40, 112, -1, 0); }
      if (id.includes('R')) { line(g, W, 14, 61, 150, 92, 110); head(88, 112, 1, 0); }
    } else if (id === 'give') line(g, W, 12, 14, 20, 114, 20, 64, 236, 14, 20);
    else if (id === 'bike') { for (const y of [70, 186]) { g.strokeStyle = W; g.lineWidth = 8; g.beginPath(); g.arc(64, y, 34, 0, 7); g.stroke(); } line(g, W, 8, 64, 70, 40, 130, 64, 186, 88, 130, 64, 70); }
    else if (id === 'ring') { g.strokeStyle = W; g.lineWidth = 12; g.beginPath(); g.ellipse(64, 128, 56, 112, 0, 0, 7); g.stroke(); }
    else { g.save(); g.scale(1, 4); text(g, id, 64, 32, id.length > 3 ? 44 : 56, W); g.restore(); }
  }, 8);
}

const plane = (w: number, h: number) => (): THREE.BufferGeometry => new THREE.PlaneGeometry(w, h);
const flat = (w: number, l: number) => (): THREE.BufferGeometry => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
const box = (w: number, h: number, d: number) => (): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const lam = (c: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: c });
const POLE = lam(0x777c82), BACK = lam(0x8a8f94), METAL = lam(0x3c4248), GLASS = new THREE.MeshLambertMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.45 }), WOOD = lam(0x7a5533), GREEN = lam(0x2f6b45), STONE = lam(0xb5aea0);

export function extras(s: Sector, streets: Road[], width: (r: Road) => number, put: Put, onRoad: (x: number, y: number) => boolean, height: (x: number, y: number) => number): void {
  const m = (p: P): P => [p[0] / 10, p[1] / 10];
  const cars = streets.filter((r) => !/^(footway|path|pedestrian|steps|cycleway|track|corridor|construction|proposed|platform)$/.test(r.type));
  const nodes = new Map<string, { r: Road; psi: number }[]>(); // salidas desde cada nodo
  for (const r of cars) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!, psi = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const [p, q] of [[a, psi], [b, psi + Math.PI]] as const) nodes.set(String(p), [...(nodes.get(String(p)) ?? []), { r, psi: q }]);
  }
  const used: [string, number, number][] = [];
  const post = (code: string, x: number, y: number, d: number): void => {
    if (onRoad(x, y) || used.some(([c, a, b]) => c === code && Math.hypot(a - x, b - y) < (code.startsWith('R-301') ? 200 : 60))) return;
    used.push([code, x, y]);
    const face = d - Math.PI / 2;
    put('spole', () => new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), POLE, x, y, 1.1, 0);
    put('s' + code, plane(0.75, 0.75), sign(code), x - Math.cos(d) * 0.06, y - Math.sin(d) * 0.06, 2.5, face);
    put('sback', () => new THREE.CircleGeometry(0.3, 16), BACK, x - Math.cos(d) * 0.04, y - Math.sin(d) * 0.04, 2.5, face + Math.PI);
  };
  const beside = (code: string, p: P, d: number, w: number): void => post(code, p[0] + Math.sin(d) * (w / 2 + 0.8), p[1] - Math.cos(d) * (w / 2 + 0.8), d);
  const paint = (id: string, x: number, y: number, d: number, w = 1.4, l = 4): void => {
    const pitch = Math.atan((height(x + Math.cos(d) * 2, y + Math.sin(d) * 2) - height(x - Math.cos(d) * 2, y - Math.sin(d) * 2)) / 4);
    put(`m${id}${w}`, flat(w, l), marking(id), x, y, 0.13, d, pitch);
  };
  /** Punto a `s` m del inicio (o del final) de la vía, con el rumbo en el sentido del dibujo. */
  const along = (r: Road, s: number, fromEnd = false): { p: P; d: number } | null => {
    const pts = fromEnd ? [...r.pts].reverse() : r.pts;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = m(pts[i - 1]!), [bx, by] = m(pts[i]!), len = Math.hypot(bx - ax, by - ay);
      if (s <= len && len) { const f = s / len; return { p: [ax + (bx - ax) * f, ay + (by - ay) * f], d: Math.atan2(by - ay, bx - ax) + (fromEnd ? Math.PI : 0) }; }
      s -= len;
    }
    return null;
  };

  for (const r of streets) {
    if (r.type === 'cycleway') { const q = along(r, 6); if (q) paint('bike', q.p[0], q.p[1], q.d, 0.9, 1.8); }
    if (!cars.includes(r) || r.type === 'service') continue;
    const w = width(r), one = r.oneway === 'yes' || r.oneway === '-1', ring = !!(r as { roundabout?: boolean }).roundabout;
    const kmh = parseInt((r as { maxspeed?: string }).maxspeed ?? '', 10);
    for (const dir of one ? [r.oneway === '-1' ? -1 : 1] : [1, -1]) {
      const end = dir === 1, start = along(r, 10, !end);
      // along() da el rumbo del dibujo; en sentido inverso se gira 180°
      const travel = (q: { d: number }): number => q.d + (dir === 1 ? 0 : Math.PI);
      if (start) {
        const d = travel(start);
        if (kmh) { beside('R-301:' + kmh, start.p, d, w); if (kmh <= 30) paint(String(kmh), start.p[0] + Math.sin(d) * (one ? 0 : w / 4), start.p[1] - Math.cos(d) * (one ? 0 : w / 4), d); }
        if (r.type === 'living_street') beside('S-28', start.p, d, w);
        if (r.type === 'motorway') beside('S-1', start.p, d, w);
      }
      const first = r.pts[end ? 0 : r.pts.length - 1]!, last = r.pts[end ? r.pts.length - 1 : 0]!;
      const out = nodes.get(String(last)) ?? [];
      const q = along(r, 14, end);
      if (!q || out.length < 3) continue;
      const d = travel(q);
      if (!ring && out.some((o) => (o.r as { roundabout?: boolean }).roundabout)) { beside('R-402', q.p, d, w); beside('P-4', [q.p[0] - Math.cos(d) * 30, q.p[1] - Math.sin(d) * 30], d, w); }
      if (one && !ring && (nodes.get(String(first))?.length ?? 0) >= 3) {
        const a = along(r, 6, !end);
        if (a) { const f = travel(a); beside('S-11', a.p, f, w); }
        const z = along(r, 3, end);
        if (z) { const f = travel(z); beside('R-101', z.p, f + Math.PI, w); }
      }
      // flechas según las salidas reales del cruce
      const lanes = section(r).per;
      if (lanes < 2 || ring) continue;
      const turns = out.filter((o) => o.r !== r).map((o) => Math.atan2(Math.sin(o.psi - d), Math.cos(o.psi - d)));
      const L = turns.some((t) => t > 0.6 && t < 2.6), R = turns.some((t) => t < -0.6 && t > -2.6), S = turns.some((t) => Math.abs(t) <= 0.6);
      const lw = section(r).laneW;
      for (let i = 0; i < lanes; i++) { // i = 0: carril derecho
        const off = one ? w / 2 - lw * (i + 0.5) : lw * (lanes - i - 0.5);
        const id = (S ? 'S' : '') + (i === lanes - 1 && L ? 'L' : '') + (i === 0 && R ? 'R' : '') || (L ? 'L' : 'R');
        paint('arrow' + id, q.p[0] + Math.sin(d) * off, q.p[1] - Math.cos(d) * off, d);
      }
    }
  }

  const near = (p: P): { d: number; w: number; r: Road | null } => {
    let best = 20, d = 0, w = 6.5, road: Road | null = null;
    for (const r of cars) for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = m(r.pts[i - 1]!), [bx, by] = m(r.pts[i]!), dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1))), dist = Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy);
      if (dist < best) { best = dist; d = Math.atan2(dy, dx) + (r.oneway === '-1' ? Math.PI : 0); w = width(r); road = r; }
    }
    return { d, w, r: road };
  };
  for (const pt of s.points as (Sector['points'][number] & { sign?: string })[]) {
    const p = m(pt.p), [x, y] = p;
    if (/^(bench|waste_basket|fountain|bollard|post_box|recycling)$/.test(pt.type)) {
      const yaw = near(p).d;
      if (pt.type === 'bench') { put('seat', box(1.8, 0.08, 0.45), WOOD, x, y, 0.45, yaw); put('rest', box(1.8, 0.4, 0.06), WOOD, x - Math.sin(yaw) * 0.22, y + Math.cos(yaw) * 0.22, 0.75, yaw); put('legs', box(1.6, 0.45, 0.35), METAL, x, y, 0.22, yaw); }
      else if (pt.type === 'bollard') put('bollard', box(0.14, 0.9, 0.14), METAL, x, y, 0.45, yaw);
      else if (pt.type === 'fountain') put('fountain', () => new THREE.CylinderGeometry(1.2, 1.4, 0.6, 16), STONE, x, y, 0.3, 0);
      else put(pt.type, box(0.5, 1, 0.5), pt.type === 'post_box' ? lam(0xe0b020) : GREEN, x, y, 0.5, yaw);
      continue;
    }
    if (!/^(bus_stop|milestone|mini_roundabout|traffic_sign|crossing|bump|traffic_signals)$/.test(pt.type)) continue;
    const { d, w, r } = near(p);
    if (pt.type === 'milestone') put('mile', box(0.3, 0.8, 0.2), STONE, x, y, 0.4, d);
    else if (pt.type === 'traffic_sign') {
      const v = (pt.sign ?? '').replace(/^ES:/i, '').split(/[;,]/)[0]!.toUpperCase().replace(/^([RPS])-?/, '$1-');
      const kmh = parseInt((r as { maxspeed?: string } | null)?.maxspeed ?? '', 10) || 50;
      const code = v === 'MAXSPEED' || v === 'R-301' ? 'R-301:' + kmh : /^[RPS]-\d/.test(v) && v !== 'R-1' && v !== 'R-2' ? v.replace(/A$/, 'a') : null;
      if (code) beside(code, p, d, w);
    } else if (r && pt.type === 'mini_roundabout') { paint('ring', x, y, d, w * 0.7, w * 0.7); beside('R-402', [x - Math.cos(d) * 8, y - Math.sin(d) * 8], d, w); }
    else if (r && pt.type === 'crossing' && /^(primary|secondary|tertiary)$/.test(r.type) && !s.points.some((o) => o.type === 'traffic_signals' && Math.hypot(o.p[0] - pt.p[0], o.p[1] - pt.p[1]) < 250)) beside('S-13', p, d, w + 0.4);
    else if (r && pt.type === 'bump') beside('P-15a', [x - Math.cos(d) * 20, y - Math.sin(d) * 20], d, w);
    else if (r && pt.type === 'bus_stop') {
      const sx = x + Math.sin(d) * 0.3, sy = y - Math.cos(d) * 0.3;
      paint('BUS', x - Math.sin(d) * w / 4, y + Math.cos(d) * w / 4, d, 2, 5);
      if (onRoad(sx, sy)) continue;
      put('broof', box(3.2, 0.1, 1.4), METAL, sx, sy, 2.45, d);
      put('bglass', box(3, 1.8, 0.05), GLASS, sx + Math.sin(d) * 0.65, sy - Math.cos(d) * 0.65, 1.3, d);
      for (const k of [-1.5, 1.5]) put('bpost', box(0.08, 2.4, 0.08), METAL, sx + Math.cos(d) * k, sy + Math.sin(d) * k, 1.2, d);
      post('S-19', sx + Math.cos(d) * 2.3, sy + Math.sin(d) * 2.3, d);
    }
  }
}
