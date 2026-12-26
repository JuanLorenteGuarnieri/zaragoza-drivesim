/** Aspecto de la ciudad: fachadas, calzada, marcas viales, señales, semáforos y modelos. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { strip, type P } from './geo.ts';

export interface Sector {
  buildings: { pts: P[]; h: number }[];
  roads: { pts: P[]; type: string; lanes?: number; tunnel?: string; oneway?: string }[];
  points: { p: P; type: string; dir?: string }[];
  areas?: { pts: P[]; kind: string; width?: number }[];
}
type Height = (x: number, y: number) => number;
const WIDTH: Record<string, number> = { motorway: 11, trunk: 10, primary: 10, secondary: 9, tertiary: 8, residential: 6.5, service: 4 };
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
const facade = canvasTexture(64, 64, (g) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#ddd'; g.fillRect(14, 10, 36, 42);
  g.fillStyle = '#3d5266'; g.fillRect(18, 14, 28, 34);
  g.fillStyle = '#ddd'; g.fillRect(31, 14, 2, 34);
  g.fillStyle = '#999'; g.fillRect(10, 52, 44, 4);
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
const POLE = lambert(0x666b70), DARK = lambert(0x1c1e21), BLUE = lambert(0x2266cc), PAINT = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
const SIGNAL_BODY = lambert(0x2a2e33);
/** Semaforos: cabezal principal con visera + repetidor ("minisemaforo") a media altura del conductor parado. */
const SIGNAL_HEAD_H = 1.10; // altura del cabezal principal (m)
const SIGNAL_HEAD_W = 0.26; // medio ancho del cabezal (m)
const SIGNAL_HEAD_D = 0.22; // profundidad del cabezal (m)
const SIGNAL_VISOR = 0.20;  // sobresaliente de la visera delantera, hacia el conductor que llega (m)
/** lamps[eje][rojo, ámbar, verde]: compartidas, se recolorean cada fotograma. */
export const lamps = [0, 1].map(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x222222 })));

export const carBody = (): THREE.BufferGeometry => mergeGeometries([new THREE.BoxGeometry(4.1, 0.65, 1.76).translate(0, 0.68, 0), new THREE.BoxGeometry(2.1, 0.55, 1.6).translate(-0.3, 1.27, 0)]);
export const carGlass = (): THREE.BufferGeometry => new THREE.BoxGeometry(2.15, 0.36, 1.62).translate(-0.3, 1.28, 0);
export const carWheels = (): THREE.BufferGeometry => mergeGeometries([-1.3, 1.3].flatMap((x) => [-0.8, 0.8].map((z) => new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateX(Math.PI / 2).translate(x, 0.33, z))));
export const person = (): THREE.BufferGeometry => mergeGeometries([new THREE.CapsuleGeometry(0.22, 0.95, 3, 8).translate(0, 0.72, 0), new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.66, 0)]);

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
  s.buildings.forEach((b, n) => {
    const ring = b.pts.map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
    if (ring.length > 1 && ring[0]!.equals(ring.at(-1)!)) ring.pop();
    if (ring.length < 3) return;
    const z = h(ring[0]!.x, ring[0]!.y), top = z + b.h;
    color.set(WALLS[(n * 7 + Math.abs(Math.round(ring[0]!.x))) % WALLS.length]!);
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, u = Math.max(1, Math.round(a.distanceTo(c) / 3.2)), v = (b.h + 3) / 3;
      walls.push(a.x, z - 3, -a.y, c.x, z - 3, -c.y, c.x, top, -c.y, a.x, z - 3, -a.y, c.x, top, -c.y, a.x, top, -a.y);
      uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v);
      for (let k = 0; k < 6; k++) wc.push(color.r, color.g, color.b);
    });
    color.set(b.h > 12 ? 0x8f8a84 : 0xa4523a);
    for (const tri of THREE.ShapeUtils.triangulateShape(ring, []))
      for (const i of tri) { roofs.push(ring[i]!.x, top, -ring[i]!.y); rc.push(color.r, color.g, color.b); }
  });
  const streets = s.roads.filter((r) => !(r.tunnel && r.tunnel !== 'no'));
  const width = (r: Sector['roads'][number]): number => (r.lanes ? r.lanes * 3.25 : (WIDTH[r.type.replace('_link', '')] ?? 5));
  for (const r of streets) {
    if (PATHS.test(r.type)) { strip(paths, r.pts, 0, 2, 0.04); continue; }
    const w = width(r), one = r.oneway === 'yes' || r.oneway === '-1', lanes = r.lanes ?? (w < 6 ? 1 : 2);
    strip(asphalt, r.pts, 0, w, 0.08);
    if (!/motorway|trunk|service|_link/.test(r.type)) for (const side of [-1, 1]) strip(walk, r.pts, side * (w / 2 + 1), 2, 0.06);
    if (r.type === 'service' || w < 6) continue;
    for (const side of [-1, 1]) strip(paint, r.pts, side * (w / 2 - 0.25), 0.12, 0.1);
    for (let i = 1; i < lanes; i++) {
      const off = -w / 2 + (i * w) / lanes, centre = !one && i * 2 === lanes;
      strip(paint, r.pts, off, centre ? 0.15 : 0.12, 0.11, centre ? 12 : 3, centre ? 0 : 5);
    }
  }

  const items = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; at: THREE.Matrix4[] }>();
  const put = (id: string, geo: () => THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw: number): void => {
    let it = items.get(id);
    if (!it) items.set(id, (it = { geo: geo(), mat, at: [] }));
    it.at.push(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, z + h(x, y), -y));
  };
  const water: number[] = [], green: number[] = [];
  for (const a of s.areas ?? []) {
    if (a.kind !== 'park') { strip(water, a.pts, 0, a.width ?? 15, -0.05); continue; }
    const ring = a.pts.slice(0, -1).map(([x, y]) => new THREE.Vector2(x / 10, y / 10));
    for (const tri of THREE.ShapeUtils.triangulateShape(ring, [])) for (const i of tri) green.push(ring[i]!.x, -0.02, -ring[i]!.y);
  }
  for (const p of s.points) {
    const x = p.p[0] / 10, y = p.p[1] / 10;
    if (p.type === 'tree') {
      put('trunk', () => new THREE.CylinderGeometry(0.15, 0.2, 2.6, 6), lambert(0x6b4f35), x, y, 1.3, 0);
      put('crown', () => new THREE.IcosahedronGeometry(1.8, 1), lambert(0x4f7a3a), x, y, 3.8, 0);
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
    if (p.type === 'crossing') {
      for (let o = -w / 2 + 0.5; o < w / 2 - 0.2; o += 1) strip(paint, [[p.p[0] - Math.cos(psi) * 15, p.p[1] - Math.sin(psi) * 15], [p.p[0] + Math.cos(psi) * 15, p.p[1] + Math.sin(psi) * 15]], o, 0.5, 0.13);
      continue;
    }
    // línea transversal desde el eje (o borde izquierdo) hasta el borde derecho del sentido `d`
    const across = (d: number, wide: number): void => strip(paint, [
      [p.p[0] - (one ? Math.sin(d) * w * 5 : 0), p.p[1] + (one ? Math.cos(d) * w * 5 : 0)],
      [p.p[0] + Math.sin(d) * w * 5, p.p[1] - Math.cos(d) * w * 5]], 0, wide, 0.14, p.type === 'give_way' ? 0.6 : 12, p.type === 'give_way' ? 0.4 : 0);
    if (p.type === 'bump') { strip(paint, [[p.p[0] - Math.sin(psi) * w * 5, p.p[1] + Math.cos(psi) * w * 5], [p.p[0] + Math.sin(psi) * w * 5, p.p[1] - Math.cos(psi) * w * 5]], 0, 0.9, 0.15, 0.5, 0.5); continue; }
    const dirs = p.dir === 'backward' ? [psi + Math.PI] : p.dir === 'forward' || one ? [psi] : [psi, psi + Math.PI];
    for (const d of dirs) {
      if (p.type !== 'traffic_sign') across(d, p.type === 'stop' ? 0.45 : 0.3);
      const sx = x + Math.sin(d) * (w / 2 + 0.6), sy = y - Math.cos(d) * (w / 2 + 0.6);
      const face = d - Math.PI / 2; // el frente mira al conductor que llega
      const tall = p.type === 'traffic_signals' ? 3.2 : 2.2;
      put('pole' + tall, () => new THREE.CylinderGeometry(0.06, 0.06, tall, 8), POLE, sx, sy, tall / 2, 0);
      if (p.type === 'stop') put('stop', () => new THREE.PlaneGeometry(0.9, 0.9), STOP, sx - Math.cos(d) * 0.08, sy - Math.sin(d) * 0.08, 2.4, face);
      else if (p.type === 'give_way') put('give', () => new THREE.PlaneGeometry(1, 1), GIVE, sx - Math.cos(d) * 0.08, sy - Math.sin(d) * 0.08, 2.4, face);
      else if (p.type === 'traffic_signals') {
        const axis = Math.abs(Math.sin(d)) > 0.7 ? 1 : 0;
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
          const hoff = SIGNAL_HEAD_D / 2 + 0.08;
          const hx = sx + Math.cos(d) * hoff, hy = sy + Math.sin(d) * hoff;
          for (let k = 0; k < 3; k++) put(`lamp${axis}${k}`, () => new THREE.CircleGeometry(0.13, 12), lamps[axis]![k]!, hx, hy, baseZ + SIGNAL_HEAD_H / 2 - 0.20 - k * 0.30, face);
          // minisemaforo a mitad de altura del mismo palo, un poquito hacia delante para no
          // clipear con el cilindro del palo; duplica el color del grupo y se ve aunque un
          // vehiculo delante oculte el cabezal principal
          const moff = 0.09; // m hacia delante, fuera del radio del palo (0.06)
          const mx = sx + Math.sin(face) * moff, my = sy - Math.cos(face) * moff;
          put('mhead', () => new THREE.BoxGeometry(0.30, 0.44, 0.08), DARK, mx, my, midZ, face);
          for (let k = 0; k < 3; k++) put(`mlamp${axis}${k}`, () => new THREE.CircleGeometry(0.07, 10), lamps[axis]![k]!, mx - Math.cos(d) * 0.04, my - Math.sin(d) * 0.04, midZ + 0.16 - k * 0.14, face);
        }
      } else put('plate', () => new THREE.BoxGeometry(0.7, 0.7, 0.06), BLUE, sx, sy, 2.4, face);
    }
  }

  for (const list of [asphalt, walk, paths, paint, water, green]) for (let i = 0; i < list.length; i += 3) list[i + 1]! += h(list[i]!, -list[i + 2]!);
  const [kx, ky] = key.split('_').map(Number) as [number, number];
  const floor = new THREE.PlaneGeometry(1000, 1000, 40, 40).rotateX(-Math.PI / 2).translate(kx * 1000 + 500, -0.3, -(ky * 1000 + 500));
  const v = floor.getAttribute('position');
  for (let i = 0; i < v.count; i++) v.setY(i, v.getY(i) + h(v.getX(i), -v.getZ(i)));
  floor.computeVertexNormals();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(floor, lambert(0x8d9478)), mesh(walls, new THREE.MeshLambertMaterial({ map: facade, vertexColors: true, side: THREE.DoubleSide }), uv, wc),
    mesh(roofs, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), undefined, rc),
    mesh(asphalt, lambert(0x44474c)), mesh(walk, lambert(0xb7b2a8)), mesh(paths, lambert(0xc4b8a0)), mesh(paint, PAINT),
    mesh(water, lambert(0x4a7f9e)), mesh(green, new THREE.MeshLambertMaterial({ color: 0x6f9a55, side: THREE.DoubleSide })));
  for (const { geo, mat, at } of items.values()) {
    const inst = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach((m, i) => inst.setMatrixAt(i, m));
    g.add(inst);
  }
  return g;
}
