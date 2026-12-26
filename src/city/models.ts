/** Turismo y peatón articulados, instanciados. Frente = +x, izquierda = -z. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const cyl = (r: number, l: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, l, 20).rotateX(Math.PI / 2).translate(x, y, z).toNonIndexed();
function side(depth: number, draw: (s: THREE.Shape) => void): THREE.BufferGeometry {
  const s = new THREE.Shape();
  draw(s);
  return new THREE.ExtrudeGeometry(s, { depth, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 }).translate(0, 0, -depth / 2);
}
const merge = (...g: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(g);
const both = (f: (z: number) => THREE.BufferGeometry): THREE.BufferGeometry[] => [f(-1), f(1)];
const wheels = (f: (x: number, z: number) => THREE.BufferGeometry): THREE.BufferGeometry => merge(...[-1.28, 1.28].flatMap((x) => both((z) => f(x, z))));

export interface Lights { brake: boolean; left: boolean; right: boolean }
export class Fleet {
  readonly group = new THREE.Group();
  private parts: { m: THREE.InstancedMesh; color: (body: number, l: Lights, blink: boolean) => number }[] = [];
  constructor(private max: number) {
    const paint = new THREE.MeshPhongMaterial({ shininess: 90, specular: 0x777777 });
    const matte = new THREE.MeshLambertMaterial(), glow = new THREE.MeshBasicMaterial();
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, color: Fleet['parts'][number]['color']): void => {
      const m = new THREE.InstancedMesh(g, mat, max);
      m.frustumCulled = false; m.count = 0;
      this.parts.push({ m, color }); this.group.add(m);
    };
    add(merge(
      side(1.66, (s) => {
        s.moveTo(-2, 0.35).lineTo(-1.67, 0.33).absarc(-1.28, 0.33, 0.39, Math.PI, 0, true);
        s.lineTo(0.89, 0.33).absarc(1.28, 0.33, 0.39, Math.PI, 0, true);
        s.lineTo(1.98, 0.35).quadraticCurveTo(2.1, 0.6, 1.95, 0.74).quadraticCurveTo(1.5, 0.9, 0.85, 0.95).lineTo(-1.95, 1.02).quadraticCurveTo(-2.08, 0.7, -2, 0.35);
      }),
      side(1.42, (s) => { s.moveTo(-1.55, 1.41).quadraticCurveTo(-0.6, 1.55, 0.2, 1.42).lineTo(0.15, 1.47).quadraticCurveTo(-0.6, 1.62, -1.55, 1.47); }),
      ...both((z) => box(0.09, 0.45, 0.04, -0.5, 1.22, z * 0.76)),
      ...both((z) => box(0.2, 0.13, 0.22, 0.75, 1.04, z * 0.95)),
    ), paint, (c) => c);
    add(side(1.46, (s) => { s.moveTo(-1.85, 0.98).lineTo(-1.55, 1.42).quadraticCurveTo(-0.6, 1.56, 0.2, 1.43).lineTo(0.95, 0.95); }),
      new THREE.MeshPhongMaterial({ shininess: 140, specular: 0xbbccdd }), () => 0x1d2b38);
    add(merge(wheels((x, z) => cyl(0.33, 0.23, x, 0.33, z * 0.78)), box(0.08, 0.2, 0.9, 2.06, 0.52, 0), box(0.1, 0.14, 1.6, 2.02, 0.38, 0), box(0.1, 0.18, 1.6, -2.03, 0.43, 0)), matte, () => 0x141518);
    add(merge(wheels((x, z) => cyl(0.21, 0.03, x, 0.33, z * 0.9)), ...[2.12, -2.1].map((x) => box(0.02, 0.11, 0.52, x, x > 0 ? 0.39 : 0.66, 0))), matte, () => 0xc9ccd1);
    add(merge(...both((z) => box(0.08, 0.11, 0.36, 2.01, 0.7, z * 0.55))), glow, () => 0xfff6d8);
    add(merge(...both((z) => box(0.08, 0.2, 0.3, -2.05, 0.86, z * 0.56)), box(0.06, 0.05, 0.4, -1.62, 1.43, 0)), glow, (_, l) => (l.brake ? 0xff1505 : 0x4a0604));
    for (const [z, on] of [[-1, (l: Lights) => l.left], [1, (l: Lights) => l.right]] as const)
      add(merge(box(0.1, 0.12, 0.14, 1.99, 0.69, z * 0.79), box(0.1, 0.13, 0.14, -2.05, 0.86, z * 0.79), box(0.14, 0.06, 0.05, 0.75, 1.04, z * 1.07)), glow, (_, l, blink) => (on(l) && blink ? 0xffa200 : 0x6b4a18));
  }
  private c = new THREE.Color();
  set(i: number, at: THREE.Matrix4, body: number, lights: Lights, blink: boolean): void {
    for (const p of this.parts) { p.m.setMatrixAt(i, at); p.m.setColorAt(i, this.c.set(p.color(body, lights, blink))); }
  }
  commit(n: number): void {
    for (const { m } of this.parts) { m.count = Math.min(n, this.max); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}

const SHIRT = [0x304a7a, 0x8a3434, 0x2f6b45, 0xd0c4a8, 0x55506a, 0xc77b2e], PANTS = [0x25303f, 0x3b3b3b, 0x6a5a44, 0x2c4a6e];
const SKIN = [0xf0c7a0, 0xd9a066, 0xa86f48, 0x6e4a32], HAIR = [0x1d1612, 0x4a2f1c, 0xa8834a, 0x8d8d8d];
const limb = (r: number, len: number): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, 4, 10).translate(0, -len / 2 - r / 2, 0).toNonIndexed();
const ball = (r: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 12, 10).translate(x, y, z).toNonIndexed();
type Part = { m: THREE.InstancedMesh; pivot: THREE.Vector3; swing: number; head?: boolean; colors: number[]; salt: number };
export class Crowd {
  readonly group = new THREE.Group();
  private parts: Part[] = [];
  private c = new THREE.Color();
  private a = new THREE.Matrix4();
  private b = new THREE.Matrix4();
  constructor(private max: number) {
    const add = (g: THREE.BufferGeometry, y: number, z: number, colors: number[], salt: number, swing = 0, head = false): void => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), max);
      m.frustumCulled = false; m.count = 0; this.group.add(m);
      this.parts.push({ m, pivot: new THREE.Vector3(0, y, z), swing, head, colors, salt });
    };
    add(limb(0.17, 0.36).scale(0.7, 1, 1.15), 1.5, 0, SHIRT, 1);
    add(ball(0.14, 0, 0.12, 0), 1.55, 0, SKIN, 7, 0, true);
    add(new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, 0, 1.45).rotateZ(0.45).translate(-0.01, 0.13, 0).toNonIndexed(), 1.55, 0, HAIR, 13, 0, true);
    add(merge(ball(0.022, 0.13, 0.14, -0.05), ball(0.022, 0.13, 0.14, 0.05), box(0.05, 0.04, 0.035, 0.145, 0.09, 0)), 1.55, 0, [0x2a1a14], 0, 0, true);
    for (const s of [-1, 1]) {
      add(limb(0.085, 0.72), 0.92, s * 0.1, PANTS, 3, s);
      add(box(0.27, 0.09, 0.13, 0.06, -0.88, 0), 0.92, s * 0.1, [0x17181b], 0, s);
      add(limb(0.055, 0.52), 1.43, s * 0.25, SHIRT, 1, -s * 0.8);
      add(ball(0.055, 0, -0.63, 0), 1.43, s * 0.25, SKIN, 7, -s * 0.8);
    }
  }
  set(i: number, at: THREE.Matrix4, seed: number, phase: number, walking: boolean, look: number): void {
    for (const p of this.parts) {
      this.a.copy(at).multiply(this.b.makeTranslation(p.pivot.x, p.pivot.y, p.pivot.z));
      if (p.head) this.a.multiply(this.b.makeRotationY(look));
      else if (walking && p.swing) this.a.multiply(this.b.makeRotationZ(Math.sin(phase) * 0.55 * p.swing));
      p.m.setMatrixAt(i, this.a);
      p.m.setColorAt(i, this.c.set(p.colors[(seed + p.salt) % p.colors.length]!));
    }
  }
  commit(n: number): void {
    for (const { m } of this.parts) { m.count = Math.min(n, this.max); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}

const cache = new Map<string, THREE.SpriteMaterial>();
/** Rótulos de intención sobre coches y peatones. */
export class Labels {
  readonly group = new THREE.Group();
  private n = 0;
  add(text: string, x: number, y: number, z: number): void {
    let mat = cache.get(text);
    if (!mat) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(10,16,24,.75)'; g.fillRect(0, 0, 256, 64);
      g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 43);
      cache.set(text, (mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) })));
    }
    let s = this.group.children[this.n] as THREE.Sprite | undefined;
    if (!s) this.group.add((s = new THREE.Sprite(mat)));
    s.material = mat; s.visible = true; s.position.set(x, y, z); s.scale.set(2, 0.5, 1); this.n++;
  }
  end(): void { this.group.children.forEach((s, i) => { if (i >= this.n) s.visible = false; }); this.n = 0; }
}
