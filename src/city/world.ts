/** Aspecto de la ciudad: fachadas, calzada, marcas viales, señales, semáforos y modelos. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { extras, marking } from './signs.ts';
import { junctions, section, stopLines } from './lanes.ts';
import { footprints } from './footprints.ts';
import { strip, type P } from './geo.ts';

export interface Sector {
  buildings: { id?: string | number; pts: P[]; h: number; holes?: P[][] }[];
  roads: { pts: P[]; type: string; lanes?: number; lanesForward?: number; lanesBackward?: number; tunnel?: string; oneway?: string; width?: number; surface?: string; turnLanes?: string; turnLanesForward?: string; turnLanesBackward?: string }[];
  points: { p: P; type: string; dir?: string; sign?: string; signal?: string; crossing?: string; crossingSignals?: string; crossingMarkings?: string; tactilePaving?: string; species?: string; leafType?: string; height?: number; crownDiameter?: number; protected?: boolean; source?: string; sourceDataset?: string; sourceId?: string; updatedAt?: string; stopName?: string; stopCode?: string; direction?: string; municipalData?: { species?: string; height?: number; crownDiameter?: number; protected?: boolean; source?: string; sourceDataset?: string; sourceId?: string; updatedAt?: string } }[];
  areas?: { pts: P[]; kind: string; width?: number; surface?: string; name?: string; access?: string; closed?: boolean }[];
}
type Height = (x: number, y: number) => number;
const PATHS = /^(footway|path|pedestrian|steps|cycleway|track|corridor)$/;
const WALLS = [0xc9845f, 0xe3d3b0, 0xd9a86c, 0xb96a4b, 0xece7dc, 0xc7b299, 0xa9b0b5];

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const facade = canvasTexture(128, 128, (g) => {
  const r = (c: string, x: number, y: number, w: number, h: number): void => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  r('#fff', 0, 0, 128, 128);
  for (let i = 0; i < 900; i++) r('rgba(90,70,50,.08)', (i * 53) % 128, (i * 97) % 128, 2, 2);
  r('#d8d4cc', 32, 18, 64, 88); r('#2f4257', 38, 24, 52, 80); r('#6f8aa3', 40, 26, 22, 36);
  r('#d8d4cc', 62, 24, 4, 80); r('#b9b2a4', 38, 24, 52, 10); // marco y persiana
  r('#8d877d', 20, 104, 88, 8); r('#35383c', 22, 78, 84, 4); // balcón y barandilla
  for (let x = 24; x < 106; x += 8) r('#35383c', x, 80, 2, 24);
  r('#c9c3b8', 0, 122, 128, 6); // forjado
});
facade.wrapS = facade.wrapT = THREE.RepeatWrapping;

const polygonSign = (sides: number, rot: number, fill: string, edge: string, text: string): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ alphaTest: 0.5, map: canvasTexture(128, 128, (g) => {
    g.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * 2 * Math.PI) / sides;
      g.lineTo(64 + 58 * Math.cos(a), 64 + 58 * Math.sin(a));
    }
    g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = 11; g.strokeStyle = edge; g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText(text, 64, 76);
  }) });
const lambert = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color });
const STOP = polygonSign(8, Math.PI / 8, '#c4161c', '#fff', 'STOP');
const GIVE = polygonSign(3, Math.PI / 2, '#fff', '#c4161c', '');
const POLE = lambert(0x666b70), DARK = lambert(0x1c1e21);
const SIGNAL_BODY = lambert(0x2a2e33);
const BUS_SIGN = new THREE.MeshBasicMaterial({ map: canvasTexture(128, 128, (g) => {
  g.fillStyle = '#0759a5'; g.fillRect(8, 8, 112, 112);
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(12, 12, 104, 104);
  g.fillStyle = '#fff'; g.font = 'bold 47px sans-serif'; g.textAlign = 'center'; g.fillText('BUS', 64, 82);
}) });
/** Semaforos: cabezal principal con visera + repetidor ("minisemaforo") a media altura del conductor parado. */
const SIGNAL_HEAD_H = 1.10; // altura del cabezal principal (m)
const SIGNAL_HEAD_W = 0.26; // medio ancho del cabezal (m)
const SIGNAL_HEAD_D = 0.22; // profundidad del cabezal (m)
const SIGNAL_VISOR = 0.20;  // sobresaliente de la visera delantera, hacia el conductor que llega (m)
/** lamps[eje][rojo, ámbar, verde]: compartidas, se recolorean cada fotograma. */
export const lamps = [0, 1].map(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x222222 })));

function mesh(pos: number[], material: THREE.Material, uv?: number[], col?: number[]): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

export function build(s: Sector, key: string, h: Height): THREE.Group {
  const walls: number[] = [], uv: number[] = [], wc: number[] = [], roofs: number[] = [], rc: number[] = [];
  const asphalt: number[] = [], walk: number[] = [], paths: number[] = [], paint: number[] = [];
  const color = new THREE.Color();
  footprints(s.buildings).forEach((b, n) => {
    const ring = b.ring, ys = ring.map((p) => h(p.x, p.y)), z = Math.min(...ys), top = Math.max(...ys) + b.h;
    color.set(WALLS[(n * 7 + Math.abs(Math.round(ring[0]!.x))) % WALLS.length]!);
    const boundaries = [ring, ...b.holes];
    for (const boundary of boundaries) boundary.forEach((a, i) => {
      const c = boundary[(i + 1) % boundary.length]!, u = Math.max(1, Math.round(a.distanceTo(c) / 3.2)), v = Math.max(1, Math.round((top - z) / 3));
      walls.push(a.x, z - 3, -a.y, c.x, z - 3, -c.y, c.x, top, -c.y, a.x, z - 3, -a.y, c.x, top, -c.y, a.x, top, -a.y);
      uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v);
      for (let k = 0; k < 6; k++) wc.push(color.r, color.g, color.b);
    });
    color.set(b.h > 12 ? 0x8f8a84 : 0xa4523a);
    const roofRings = [ring, ...b.holes];
    const roofVertices = roofRings.flat();
    for (const tri of THREE.ShapeUtils.triangulateShape(ring, [...b.holes]))
      for (const i of tri) { roofs.push(roofVertices[i]!.x, top, -roofVertices[i]!.y); rc.push(color.r, color.g, color.b); }
  });
  const streets = s.roads.filter((r) => !(r.tunnel && r.tunnel !== 'no'));
  const width = (r: Sector['roads'][number]): number => section(r).w;
  const segs = new Map<string, { r: Sector['roads'][number]; a: P; b: P; half: number }[]>(), cell = (x: number, y: number): string => `${Math.floor(x / 40)},${Math.floor(y / 40)}`;
  for (const r of streets) {
    if (PATHS.test(r.type) || r.type === 'service') continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1]!.map((v) => v / 10) as P, b = r.pts[i]!.map((v) => v / 10) as P, keys = new Set<string>();
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20) || 1;
      for (let k = 0; k <= n; k++) for (const dx of [-12, 0, 12]) for (const dy of [-12, 0, 12]) keys.add(cell(a[0] + (b[0] - a[0]) * k / n + dx, a[1] + (b[1] - a[1]) * k / n + dy));
      for (const k of keys) { if (!segs.has(k)) segs.set(k, []); segs.get(k)!.push({ r, a, b, half: width(r) / 2 }); }
    }
  }
  /** ¿(x, y) cae en la calzada de otra vía? Con `psi`, solo cuentan las que cruzan en ángulo y al mismo nivel. */
  const onRoad = (x: number, y: number, skip?: Sector['roads'][number], psi?: number): boolean => (segs.get(cell(x, y)) ?? []).some((g) => {
    if (g.r === skip || (skip && (g.r as { layer?: number }).layer !== (skip as { layer?: number }).layer)) return false;
    const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1];
    if (psi !== undefined && Math.abs(Math.sin(Math.atan2(dy, dx) - psi)) < 0.2) return false;
    const t = Math.max(0, Math.min(1, ((x - g.a[0]) * dx + (y - g.a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - g.a[0] - t * dx, y - g.a[1] - t * dy) < g.half - 0.05;
  });
  // cada cruce es un único polígono de asfalto, sin marcas longitudinales dentro
  const boxes = new Map<string, P[][]>();
  for (const poly of junctions(streets)) {
    for (let i = 1; i + 1 < poly.length; i++) for (const [x, y] of [poly[0]!, poly[i]!, poly[i + 1]!]) asphalt.push(x, 0.08, -y);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    for (let x = Math.floor(Math.min(...xs) / 40); x <= Math.floor(Math.max(...xs) / 40); x++)
      for (let y = Math.floor(Math.min(...ys) / 40); y <= Math.floor(Math.max(...ys) / 40); y++) boxes.set(`${x},${y}`, [...(boxes.get(`${x},${y}`) ?? []), poly]);
  }
  const inJunction = (x: number, y: number): boolean => (boxes.get(cell(x, y)) ?? []).some((poly) => poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
  }));
  const cycle: number[] = [];
  const joints = (out: number[], pts: P[], w: number, y: number): void => {
    for (const p of pts) for (let k = 0; k < 10; k++) {
      const a = k * Math.PI / 5, b = a + Math.PI / 5, x = p[0] / 10, z = -p[1] / 10;
      out.push(x, y, z, x + Math.cos(b) * w / 2, y, z + Math.sin(b) * w / 2, x + Math.cos(a) * w / 2, y, z + Math.sin(a) * w / 2);
    }
  };
  for (const r of streets) {
    if (PATHS.test(r.type)) {
      const out = r.type === 'cycleway' ? cycle : paths, y = r.type === 'cycleway' ? 0.07 : 0.04;
      strip(out, r.pts, 0, 2, y, 4); joints(out, r.pts, 2, y); continue;
    }
    const w = width(r), one = r.oneway === 'yes' || r.oneway === '-1', lanes = section(r).total;
    strip(asphalt, r.pts, 0, w, 0.08, 4); joints(asphalt, r.pts, w, 0.08);
    if (!/motorway|trunk|service|_link/.test(r.type)) for (const side of [-1, 1]) strip(walk, r.pts, side * (w / 2 + 1), 2, 0.06, 4);
    if (r.type === 'service' || w < 6) continue;
    const mark = (off: number, wide: number, dash: number, gap: number): void => {
      const tmp: number[] = [];
      strip(tmp, r.pts, off, wide, 0.11, dash, gap);
      for (let i = 0; i < tmp.length; i += 18) { // un tramo = 2 triángulos
        const ax = (tmp[i]! + tmp[i + 12 + 3]!) / 2, az = (tmp[i + 2]! + tmp[i + 12 + 5]!) / 2;
        const psi = Math.atan2(-(tmp[i + 5]! - tmp[i + 2]!), tmp[i + 3]! - tmp[i]!);
        if (!inJunction(ax, -az) && !onRoad(ax, -az, r, psi)) paint.push(...tmp.slice(i, i + 18));
      }
    };
    for (const side of [-1, 1]) mark(side * (w / 2 - 0.25), 0.12, 2, 0);
    for (let i = 1; i < lanes; i++) {
      const centre = !one && i * 2 === lanes;
      mark(-w / 2 + (i * w) / lanes, centre ? 0.15 : 0.12, centre ? 2 : 3, centre ? 0 : 5);
    }
  }

  const items = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; at: THREE.Matrix4[] }>();
  const put = (id: string, geo: () => THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw: number, pitch = 0, scale: [number, number, number] = [1, 1, 1]): void => {
    let it = items.get(id);
    if (!it) items.set(id, (it = { geo: geo(), mat, at: [] }));
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YZX'));
    it.at.push(new THREE.Matrix4().compose(new THREE.Vector3(x, z + h(x, y), -y), rotation, new THREE.Vector3(...scale)));
  };
  const water: number[] = [], green: number[] = [], parking: number[] = [], rails: number[] = [];
  const walls3d: THREE.Mesh[] = [];
  const barriers = { wall: [2, 0xa89c8c], fence: [1.2, 0x50575e], hedge: [1, 0x3f6b35] } as const;
  for (const a of s.areas ?? []) {
    if (a.kind in barriers) {
      const [tall, c] = barriers[a.kind as keyof typeof barriers];
      const out: number[] = [];
      for (let i = 1; i < a.pts.length; i++) {
        const [ax, ay] = a.pts[i - 1]!.map((v) => v / 10) as P, [bx, by] = a.pts[i]!.map((v) => v / 10) as P, za = h(ax, ay), zb = h(bx, by);
        if (!onRoad((ax + bx) / 2, (ay + by) / 2)) out.push(ax, za, -ay, bx, zb, -by, bx, zb + tall, -by, ax, za, -ay, bx, zb + tall, -by, ax, za + tall, -ay);
      }
      if (out.length) walls3d.push(mesh(out, new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })));
      continue;
    }
    if (a.kind === 'rail') { for (const o of [-0.72, 0.72]) strip(rails, a.pts, o, 0.09, 0.12, 4); continue; }
    if (a.kind === 'water') {
      const closed = a.closed ?? (a.pts.length > 3 && a.pts[0]![0] === a.pts.at(-1)![0] && a.pts[0]![1] === a.pts.at(-1)![1]);
      if (closed) {
        const ring = a.pts.slice(0, -1).map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
        for (const tri of THREE.ShapeUtils.triangulateShape(ring, [])) for (const i of tri) water.push(ring[i]!.x, -0.05, -ring[i]!.y);
      } else strip(water, a.pts, 0, a.width ?? 15, -0.05);
      continue;
    }
    const ring = a.pts.slice(0, -1).map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
    for (const tri of THREE.ShapeUtils.triangulateShape(ring, [])) for (const i of tri) (a.kind === 'parking' ? parking : green).push(ring[i]!.x, a.kind === 'parking' ? 0.03 : -0.02, -ring[i]!.y);
  }
  const CONTROL = /^(traffic_signals|stop|give_way)$/;
  const { lines, rest } = stopLines(streets, s.points.filter((p) => CONTROL.test(p.type)));
  const marks: (Sector['points'][number] & { ap?: (typeof lines)[number] })[] = [
    ...s.points.filter((p) => !CONTROL.test(p.type)), ...rest, ...lines.map((l) => ({ p: [l.x * 10, l.y * 10] as P, type: l.type, ap: l }))];
  for (const p of marks) {
    const x = p.p[0] / 10, y = p.p[1] / 10;
    if (/^(traffic_sign|milestone|mini_roundabout|bench|waste_basket|fountain|bollard|post_box|recycling)$/.test(p.type)) continue;
    if (p.type === 'tree') {
      // Los inventarios municipales aportan alturas y copas reales; OSM conserva
      // un modelo razonable por defecto cuando no hay medidas.
      const info = p.municipalData ?? p;
      const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
      const measuredHeight = Number(info.height ?? p.height) || 8;
      const height = clamp(measuredHeight, 2.5, 32);
      const crownDiameter = clamp(Number(info.crownDiameter) || height * 0.62, 2, 24);
      const trunkHeight = Math.max(1.8, height * 0.58);
      const crownScale = clamp(crownDiameter / 5, 0.65, 3.2);
      const protectedTree = info.protected === true;
      put('trunk', () => new THREE.CylinderGeometry(0.15, 0.2, 2.6, 6), lambert(0x6b4f35), x, y, trunkHeight / 2, 0, 0, [1, trunkHeight / 2.6, 1]);
      put(protectedTree ? 'crown-protected' : 'crown', () => mergeGeometries([[0, 0, 0, 1.6], [0.9, -0.4, 0.3, 1.1], [-0.7, -0.3, -0.7, 1.2], [0.1, 0.9, -0.1, 1.1]].map(([a, b, c, r]) => new THREE.IcosahedronGeometry(r, 1).translate(a!, b!, c!))), lambert(protectedTree ? 0x527a48 : 0x4f7a3a), x, y, trunkHeight + crownScale * 1.1, 0, 0, [crownScale, crownScale * 0.9, crownScale]);
      continue;
    }
    if (p.type === 'street_lamp') {
      put('mast', () => new THREE.CylinderGeometry(0.07, 0.1, 6, 6), POLE, x, y, 3, 0);
      put('lantern', () => new THREE.BoxGeometry(0.5, 0.2, 0.5), DARK, x, y, 6.1, 0);
      continue;
    }
    let best = 15, psi = 0, w = 6.5, one = false;
    for (const r of streets) {
      if (PATHS.test(r.type)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const ax = r.pts[i - 1]![0] / 10, ay = r.pts[i - 1]![1] / 10, dx = r.pts[i]![0] / 10 - ax, dy = r.pts[i]![1] / 10 - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        if (d < best) { best = d; psi = Math.atan2(dy, dx) + (r.oneway === '-1' ? Math.PI : 0); w = width(r); one = !!r.oneway && r.oneway !== 'no'; }
      }
    }
    if (p.ap) { psi = p.ap.psi; w = p.ap.w; one = p.ap.one; }
    if (p.type === 'bus_stop') {
      const backwards = p.dir === 'backward' || /^(backward|opposite)$/i.test(p.direction ?? '');
      const d = backwards ? psi + Math.PI : psi;
      const sx = x + Math.sin(d) * (w / 2 + 0.9), sy = y - Math.cos(d) * (w / 2 + 0.9);
      const face = d - Math.PI / 2;
      put('bus-pole', () => new THREE.CylinderGeometry(0.035, 0.05, 2.45, 6), POLE, sx, sy, 1.22, 0);
      put('bus-sign', () => new THREE.PlaneGeometry(0.55, 0.62), BUS_SIGN, sx - Math.cos(d) * 0.04, sy - Math.sin(d) * 0.04, 2.1, face);
      continue;
    }
    if (p.type === 'crossing') {
      for (let o = -w / 2 + 0.5; o < w / 2 - 0.2; o += 1) strip(paint, [[p.p[0] - Math.cos(psi) * 15, p.p[1] - Math.sin(psi) * 15], [p.p[0] + Math.cos(psi) * 15, p.p[1] + Math.sin(psi) * 15]], o, 0.5, 0.13);
      continue;
    }
    // línea transversal desde el eje (o borde izquierdo) hasta el borde derecho del sentido `d`
    const across = (d: number, wide: number): void => strip(paint, [
      [p.p[0] - (one ? Math.sin(d) * w * 5 : 0), p.p[1] + (one ? Math.cos(d) * w * 5 : 0)],
      [p.p[0] + Math.sin(d) * w * 5, p.p[1] - Math.cos(d) * w * 5]], 0, wide, 0.14, p.type === 'give_way' ? 0.6 : 12, p.type === 'give_way' ? 0.4 : 0);
    if (p.type === 'bump') { strip(paint, [[p.p[0] - Math.sin(psi) * w * 5, p.p[1] + Math.cos(psi) * w * 5], [p.p[0] + Math.sin(psi) * w * 5, p.p[1] - Math.cos(psi) * w * 5]], 0, 0.9, 0.15, 0.5, 0.5); continue; }
    const dirs = p.ap ? [psi] : p.dir === 'backward' ? [psi + Math.PI] : p.dir === 'forward' || one ? [psi] : [psi, psi + Math.PI];
    for (const d of dirs) {
      if (p.type !== 'traffic_sign') across(d, p.type === 'stop' ? 0.45 : 0.3);
      const sx = x + Math.sin(d) * (w / 2 + 0.6), sy = y - Math.cos(d) * (w / 2 + 0.6);
      const face = d - Math.PI / 2; // el frente mira al conductor que llega
      const tall = p.type === 'traffic_signals' ? 3.2 : 2.2;
      put('pole' + tall, () => new THREE.CylinderGeometry(0.06, 0.06, tall, 8), POLE, sx, sy, tall / 2, 0);
      if (p.type === 'stop') put('stop', () => new THREE.PlaneGeometry(0.9, 0.9), STOP, sx - Math.cos(d) * 0.08, sy - Math.sin(d) * 0.08, 2.4, face);
      else if (p.type === 'give_way') put('give', () => new THREE.PlaneGeometry(1, 1), GIVE, sx - Math.cos(d) * 0.08, sy - Math.sin(d) * 0.08, 2.4, face);
      else if (p.type === 'traffic_signals') {
        const axis = p.ap ? p.ap.group : Math.abs(Math.sin(d)) > 0.7 ? 1 : 0;
        const baseZ = 3.2; // tope del palo / cabezal principal
        const midZ = baseZ / 2; // mitad de altura del palo: minisemaforo
        // un semaforo en cada lado de la acera
        for (const side of [-1, 1]) {
          const sx = x + Math.sin(d) * side * (w / 2 + 0.6);
          const sy = y - Math.cos(d) * side * (w / 2 + 0.6);
          // palo vertical unico, desde el suelo hasta el cabezal principal
          put('pole', () => new THREE.CylinderGeometry(0.06, 0.06, baseZ, 8), POLE, sx, sy, baseZ / 2, 0);
          // cabezal principal arriba, con visera y 3 luces (rojo/ambar/verde)
          put('head', () => new THREE.BoxGeometry(SIGNAL_HEAD_W * 2, SIGNAL_HEAD_H, SIGNAL_HEAD_D), SIGNAL_BODY, sx, sy, baseZ, face);
          put('visor', () => new THREE.BoxGeometry(SIGNAL_HEAD_W * 2 + 0.06, 0.16, SIGNAL_VISOR), SIGNAL_BODY, sx - Math.cos(d) * (SIGNAL_HEAD_D / 2 + SIGNAL_VISOR / 2), sy - Math.sin(d) * (SIGNAL_HEAD_D / 2 + SIGNAL_VISOR / 2), baseZ + SIGNAL_HEAD_H / 2 - 0.08, face);
          for (let k = 0; k < 3; k++) put(`lamp${axis}${k}`, () => new THREE.CircleGeometry(0.13, 12), lamps[axis]![k]!, sx - Math.cos(d) * (SIGNAL_HEAD_D / 2 + 0.02), sy - Math.sin(d) * (SIGNAL_HEAD_D / 2 + 0.02), baseZ + SIGNAL_HEAD_H / 2 - 0.20 - k * 0.30, face);
          // minisemaforo a mitad de altura del mismo palo, un poquito hacia delante para no
          // clipear con el cilindro del palo; duplica el color del grupo y se ve aunque un
          // vehiculo delante oculte el cabezal principal
          const moff = 0.09; // m hacia delante, fuera del radio del palo (0.06)
          const mx = sx + Math.sin(face) * moff, my = sy - Math.cos(face) * moff;
          put('mhead', () => new THREE.BoxGeometry(0.30, 0.44, 0.08), DARK, mx, my, midZ, face);
          for (let k = 0; k < 3; k++) put(`mlamp${axis}${k}`, () => new THREE.CircleGeometry(0.07, 10), lamps[axis]![k]!, mx - Math.cos(d) * 0.05, my - Math.sin(d) * 0.04, midZ + 0.16 - k * 0.14, face);
        }
      }
      if (p.type === 'stop') { const off = one ? 0 : w / 4; put('mstop', () => new THREE.PlaneGeometry(2.2, 4).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), marking('STOP'), x - Math.cos(d) * 3.5 + Math.sin(d) * off, y - Math.sin(d) * 3.5 - Math.cos(d) * off, 0.13, d); }
      if (p.type === 'give_way') { const off = one ? 0 : w / 4; put('mgive', () => new THREE.PlaneGeometry(1.6, 3.6).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), marking('give'), x - Math.cos(d) * 3.5 + Math.sin(d) * off, y - Math.sin(d) * 3.5 - Math.cos(d) * off, 0.13, d); }
    }
  }

  extras(s, streets, width, put, (x, y) => onRoad(x, y), h);
  for (const list of [asphalt, walk, paths, paint, water, green, cycle, parking, rails]) for (let i = 0; i < list.length; i += 3) list[i + 1]! += h(list[i]!, -list[i + 2]!);
  const [kx, ky] = key.split('_').map(Number) as [number, number];
  const floor = new THREE.PlaneGeometry(1000, 1000, 80, 80).rotateX(-Math.PI / 2).translate(kx * 1000 + 500, -0.3, -(ky * 1000 + 500));
  const v = floor.getAttribute('position');
  for (let i = 0; i < v.count; i++) v.setY(i, v.getY(i) + h(v.getX(i), -v.getZ(i)));
  floor.computeVertexNormals();
  const g = new THREE.Group();
  const layer = (color: number, level: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -level, polygonOffsetUnits: -level * 4 });
  g.add(new THREE.Mesh(floor, lambert(0x8d9478)), mesh(walls, new THREE.MeshLambertMaterial({ map: facade, vertexColors: true, side: THREE.DoubleSide }), uv, wc),
    mesh(roofs, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), undefined, rc),
    mesh(green, layer(0x6f9a55, 1)), mesh(water, layer(0x4a7f9e, 1)), mesh(paths, layer(0xc4b8a0, 2)), mesh(parking, layer(0x5c5f66, 2)), mesh(walk, layer(0xb7b2a8, 3)),
    mesh(asphalt, layer(0x44474c, 4)), mesh(cycle, layer(0x8e4b40, 5)), mesh(paint, layer(0xe8e8e8, 6)), mesh(rails, layer(0x9aa0a6, 7)));
  if (walls3d.length) g.add(...walls3d);
  for (const { geo, mat, at } of items.values()) {
    const inst = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach((m, i) => inst.setMatrixAt(i, m));
    g.add(inst);
  }
  return g;
}
