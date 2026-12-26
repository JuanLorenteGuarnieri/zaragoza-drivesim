/** Habitáculo con volante, cuadro y dos espejos que renderizan la vista trasera. */
import * as THREE from 'three';
import { canvasTexture } from './world.ts';

export function createCockpit(camera: THREE.PerspectiveCamera) {
  const group = new THREE.Group();
  camera.add(group);
  const trim = new THREE.MeshLambertMaterial({ color: 0x24262a }), paint = new THREE.MeshLambertMaterial({ color: 0xb8202a });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = trim, tilt = 0): void => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z); b.rotation.z = tilt; group.add(b);
  };
  box(2.2, 0.22, 0.35, 0.35, -0.52, -0.75); // salpicadero
  box(1.7, 0.05, 1.3, 0.35, -0.55, -1.7, paint); // capó
  box(0.07, 1.1, 0.07, -0.66, 0, -0.85, trim, -0.5);
  box(0.07, 1.1, 0.07, 1.36, 0, -0.85, trim, 0.5);
  box(2.4, 0.1, 0.1, 0.35, 0.5, -0.8); // marco superior
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 36), trim), new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.04, 0.02), trim));
  wheel.position.set(0, -0.43, -0.55);
  group.add(wheel);

  const dash = canvasTexture(256, 96, () => {});
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.09), new THREE.MeshBasicMaterial({ map: dash }));
  panel.position.set(0, -0.2, -0.62);
  group.add(panel);

  const mirrors = [
    { w: 0.3, h: 0.09, pos: [0.36, 0.24, -0.7], yaw: 0, fov: 22 }, // interior
    { w: 0.17, h: 0.11, pos: [-0.6, -0.27, -0.75], yaw: -0.3, fov: 35 }, // retrovisor izquierdo
    { w: 0.17, h: 0.11, pos: [0.82, -0.27, -0.75], yaw: 0.3, fov: 35 }, // retrovisor derecho
  ].map((m) => {
    const target = new THREE.WebGLRenderTarget(360, Math.round((360 * m.h) / m.w));
    target.texture.wrapS = THREE.RepeatWrapping;
    target.texture.repeat.x = -1; // imagen especular
    const face = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), new THREE.MeshBasicMaterial({ map: target.texture }));
    face.position.set(m.pos[0]!, m.pos[1]!, m.pos[2]!);
    group.add(face);
    return { target, yaw: m.yaw, cam: new THREE.PerspectiveCamera(m.fov, m.w / m.h, 0.5, 600) };
  });

  let shown = '';
  return {
    group,
    update(steer: number, kmh: number, gear: number, rpm: number): void {
      wheel.rotation.z = steer * 12;
      const text = `${kmh.toFixed(0)}|${gear === 0 ? 'N' : gear < 0 ? 'R' : gear}|${(Math.round(rpm / 50) * 50).toFixed(0)}`;
      if (text === shown) return;
      shown = text;
      const [v, g, r] = text.split('|'), c = (dash.image as HTMLCanvasElement).getContext('2d')!;
      c.fillStyle = '#0b0f14'; c.fillRect(0, 0, 256, 96);
      c.fillStyle = '#7fe3ff'; c.font = 'bold 56px sans-serif'; c.fillText(v!, 12, 66);
      c.font = '18px sans-serif'; c.fillText('km/h', 14, 88); c.fillText(`${r} rpm`, 140, 88);
      c.fillStyle = '#fff'; c.font = 'bold 56px sans-serif'; c.fillText(g!, 190, 62);
      dash.needsUpdate = true;
    },
    renderMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, x: number, y: number, z: number, psi: number): void {
      group.visible = false;
      for (const m of mirrors) {
        m.cam.position.set(x, y, z);
        m.cam.rotation.set(0, psi + Math.PI / 2 + m.yaw, 0, 'YXZ');
        renderer.setRenderTarget(m.target);
        renderer.render(scene, m.cam);
      }
      renderer.setRenderTarget(null);
      group.visible = true;
    },
    dispose(): void { for (const m of mirrors) m.target.dispose(); },
  };
}
