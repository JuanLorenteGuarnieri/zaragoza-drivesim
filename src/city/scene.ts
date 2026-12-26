import * as THREE from 'three';
import { assetUrl } from '../app/assetUrl.ts';
import { actionForCode, controlsFromHeldKeys, NO_ANALOG } from '../lab/keys.ts';
import { signalState } from './traffic.ts';
import { CityDrive } from './drive.ts';
import { drawMinimap } from './minimap.ts';
import { createCockpit } from './cockpit.ts';
import { Crowd, Fleet, Labels } from './models.ts';
import { createAudio } from './audio.ts';
import { build, canvasTexture, lamps, type Sector } from './world.ts';
import { heightFn, sectorKeys, type TerrainGrid } from './geo.ts';

function dispose(g: THREE.Object3D): void {
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

export function startCity(host: HTMLElement, status: (s: string) => void, hud: (s: string) => void, map: HTMLCanvasElement): () => void {
  const mapContext = map.getContext('2d')!;
  const drive = new CityDrive();
  let driving = true, hudAt = 0;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = canvasTexture(2, 256, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#4f8fd6'); sky.addColorStop(0.55, '#cfe3f3'); sky.addColorStop(1, '#cfe3f3');
    g.fillStyle = sky; g.fillRect(0, 0, 2, 256);
  });
  scene.fog = new THREE.Fog(0xcfe3f3, 350, 1800);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1, 2, 1);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8d9b78 }));
  ground.position.y = -40; // fondo bajo el relieve
  const cars = new Fleet(80), own = new Fleet(1), crowd = new Crowd(100), labels = new Labels();
  const signal = { left: false, right: false };
  let showLabels = true;
  scene.add(cars.group, crowd.group, labels.group, own.group);
  own.group.visible = false;
  let chase = false, armed = false, mode = 0;
  const audio = createAudio();
  const day = scene.background;
  const mat = new THREE.Matrix4();
  const sky = new THREE.HemisphereLight(0xffffff, 0x555555, 1.4);
  const head = new THREE.SpotLight(0xfff2d0, 0, 80, 0.6, 0.5, 1);
  scene.add(sun, sky, head, head.target, ground);
  /** F8: día, niebla, noche. */
  const weather = (): void => {
    mode = (mode + 1) % 3;
    const [bg, near, far, s, h, beam] = ([[0xcfe3f3, 350, 1800, 1.6, 1.4, 0], [0xb9bfc4, 10, 150, 0.4, 1.3, 15], [0x070b16, 20, 350, 0.08, 0.25, 60]] as const)[mode]!;
    scene.background = mode ? new THREE.Color(bg) : day;
    scene.fog = new THREE.Fog(bg, near, far);
    sun.intensity = s; sky.intensity = h; head.intensity = beam;
  };
  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 3000);
  const cockpit = createCockpit(camera);
  scene.add(camera);
  camera.rotation.order = 'YXZ';
  camera.position.set(3526, 120, 1632); // paseo de la Independencia

  const keys = new Set<string>(), loaded = new Map<string, THREE.Group>(), abort = new AbortController();
  const down = (e: KeyboardEvent): void => { keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    audio.start();
    if (e.repeat) return;
    if (e.code === 'F8') { e.preventDefault(); weather(); }
    if (e.code === 'F4') { e.preventDefault(); chase = !chase; }
    if (e.code === 'F2') { e.preventDefault(); drive.traffic.toggleExam(); }
    const c = drive.car.chassis;
    if (e.code === 'Backspace') { e.preventDefault(); drive.spawn(c.x, c.y); }
    if (e.code === 'Tab') { e.preventDefault(); driving = !driving; camera.rotation.z = 0; camera.position.y = driving ? 1.25 : 60; camera.rotation.x = driving ? 0 : -0.4; }
    if (e.code === 'KeyV') showLabels = !showLabels;
    if (!driving) return;
    if (e.code === 'KeyZ') { signal.left = !signal.left; signal.right = false; }
    if (e.code === 'KeyX') { signal.right = !signal.right; signal.left = false; }
    const a = actionForCode(e.code);
    if (a?.type === 'gear') drive.shift(a.gear);
    else if (a?.type === 'gearUp' || a?.type === 'gearDown') drive.shift(drive.driver.gear + (a.type === 'gearUp' ? 1 : -1));
    else if (a?.type === 'parkingBrake') drive.driver.toggleParkingBrake();
  };
  const up = (e: KeyboardEvent): void => { keys.delete(e.code); };
  const blur = (): void => keys.clear();
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur);

  let available = new Set<string>(), current = '';
  const get = async <T>(path: string): Promise<T> => {
    const r = await fetch(assetUrl(path), { signal: abort.signal });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return (await r.json()) as T;
  };
  const fail = (e: unknown): void => { if (!abort.signal.aborted) status(`Error: ${String(e)}`); };
  get<TerrainGrid>('city/terrain.json').catch(() => null).then((t) => { drive.heightAt = heightFn(t); return get<{ sectors: { key: string }[] }>('city/manifest.json'); }).then((m) => { available = new Set(m.sectors.map((s) => s.key)); status(''); }).catch(fail);

  function stream(): void {
    const x = camera.position.x, n = -camera.position.z, here = sectorKeys(x, n, 0)[0]!;
    ground.position.set(x, -40, -n);
    if (!available.size || here === current) return;
    current = here;
    const wanted = new Set(sectorKeys(x, n, 2).filter((k) => available.has(k)));
    for (const [k, g] of loaded) if (!wanted.has(k)) { scene.remove(g); dispose(g); loaded.delete(k); drive.remove(k); }
    for (const k of wanted) {
      if (loaded.has(k)) continue;
      const slot = new THREE.Group();
      loaded.set(k, slot);
      scene.add(slot);
      get<Sector>(`city/${k}.json`)
        .then((s) => { if (loaded.get(k) !== slot) return; slot.add(build(s, k, drive.heightAt)); drive.add(k, s); })
        .catch((e) => { if (loaded.get(k) === slot) { loaded.delete(k); scene.remove(slot); current = ''; } fail(e); });
    }
  }

  let last = performance.now(), frame = 0;
  const axis = (a: string, b: string): number => Number(keys.has(a)) - Number(keys.has(b));
  function tick(now: number): void {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (driving) {
      if (!drive.spawned && drive.spawn(3526, -1632)) camera.position.y = 1.25, camera.rotation.x = 0;
      drive.step(dt, controlsFromHeldKeys(keys, NO_ANALOG));
      if (drive.spawned) {
        const t = drive.traffic, height = drive.heightAt, c = drive.car.chassis;
        for (let axis = 0; axis < 2; axis++) {
          const state = signalState(t.t, axis ? Math.PI / 2 : 0);
          lamps[axis]!.forEach((m, k) => m.color.set(['red', 'amber', 'green'][k] === state ? [0xff2a1a, 0xffb000, 0x22ff55][k]! : 0x2a2a2a));
        }
        const blink = t.t % 0.8 < 0.4, at = (x: number, y: number, psi: number): THREE.Matrix4 => mat.makeRotationY(psi).setPosition(x, height(x, y), -y);
        const near = (o: { x: number; y: number }): boolean => showLabels && Math.hypot(o.x - c.x, o.y - c.y) < 45;
        t.agents.forEach((a, i) => {
          cars.set(i, at(a.x, a.y, a.psi), [0x2255cc, 0xd8d8d8, 0x8d1f1f, 0x2b2b2b, 0xe0b020, 0x2f6b4f][a.id % 6]!, { brake: a.brake, left: a.turn > 0, right: a.turn < 0 }, blink);
          if (near(a)) labels.add(a.turn > 0 ? '← gira izquierda' : a.turn < 0 ? 'gira derecha →' : a.v < 0.3 ? 'detenido' : a.brake ? 'frenando' : '↑ sigue recto', a.x, height(a.x, a.y) + 2.3, -a.y);
        });
        cars.commit(t.agents.length);
        t.peds.forEach((p, i) => {
          const seed = [...p.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % 997;
          crowd.set(i, at(p.x, p.y, p.psi), seed, t.t * 7 + seed, p.walking, p.waiting ? Math.sin(t.t * 2 + seed) * 1.1 : 0);
          if (near(p)) labels.add(p.waiting ? 'espera y mira' : p.id[0] === 'w' ? 'pasea' : 'cruzando', p.x, height(p.x, p.y) + 2.2, -p.y);
        });
        crowd.commit(t.peds.length);
        labels.end();
        // cabeceo según la pendiente
        const fx = Math.cos(c.psi), fy = Math.sin(c.psi), z = height(c.x, c.y);
        const pitch = Math.atan((height(c.x + 2 * fx, c.y + 2 * fy) - height(c.x - 2 * fx, c.y - 2 * fy)) / 4);
        const held = [...keys].map((k) => actionForCode(k)?.type);
        const look = held.includes('lookLeft') ? 0.9 : held.includes('lookRight') ? -0.9 : 0;
        own.group.visible = chase;
        cockpit.group.visible = !chase;
        own.set(0, mat.makeRotationFromEuler(new THREE.Euler(0, c.psi, pitch, 'YZX')).setPosition(c.x, z, -c.y), 0xb8202a, { brake: held.includes('brake'), ...signal }, blink);
        own.commit(1);
        if (chase) {
          camera.position.set(c.x - 8 * Math.cos(c.psi + look), z + 3.2, -(c.y - 8 * Math.sin(c.psi + look)));
          camera.rotation.set(-0.2, c.psi - Math.PI / 2 + look, 0);
          camera.rotation.z = 0;
        } else {
          camera.position.set(c.x - fy * 0.35, z + 1.25, -(c.y + fx * 0.35));
          camera.rotation.set(pitch + c.pitch - 0.05, c.psi - Math.PI / 2 + look, -c.roll);
        }
        head.position.set(c.x + 1.9 * fx, z + 0.7, -(c.y + 1.9 * fy));
        head.target.position.set(c.x + 20 * fx, z, -(c.y + 20 * fy));
        const steer = drive.driver.steerAngle; // intermitentes con retorno automático
        if ((signal.left || signal.right) && Math.abs(steer) > 0.12) armed = true;
        else if (armed && Math.abs(steer) < 0.03) { signal.left = signal.right = armed = false; }
        audio.update(drive.car.engine.rpm, drive.car.engine.state.running, held.includes('throttle'), Math.abs(c.u) * 3.6, held.includes('horn'), (signal.left || signal.right) && blink);
        cockpit.update(drive.driver.steerAngle, Math.abs(c.u) * 3.6, drive.driver.gear, drive.car.engine.rpm);
        if (now - hudAt > 100) { hudAt = now; hud(drive.hud()); drawMinimap(mapContext, drive); }
      }
    } else hud('Cámara libre · WASD, flechas, R/F · Tab para volver al coche');
    const speed = driving ? 0 : (keys.has('ShiftLeft') ? 250 : 40) * dt, yaw = camera.rotation.y;
    const f = axis('KeyW', 'KeyS') * speed, s = axis('KeyD', 'KeyA') * speed;
    camera.position.x += -Math.sin(yaw) * f + Math.cos(yaw) * s;
    camera.position.z += -Math.cos(yaw) * f - Math.sin(yaw) * s;
    camera.position.y = driving ? camera.position.y : Math.max(1.3, camera.position.y + axis('KeyR', 'KeyF') * speed);
    if (!driving) camera.rotation.y += (axis('ArrowLeft', 'ArrowRight') + axis('KeyQ', 'KeyE')) * 1.5 * dt;
    if (!driving) camera.rotation.x = Math.max(-1.5, Math.min(1, camera.rotation.x + axis('ArrowUp', 'ArrowDown') * dt));
    const w = host.clientWidth, h = host.clientHeight, c = renderer.domElement;
    if (c.width !== Math.floor(w * renderer.getPixelRatio()) || c.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    stream();
    if (!driving) { cockpit.group.visible = false; own.group.visible = false; }
    else if (drive.spawned && !chase) {
      const c = drive.car.chassis;
      cockpit.renderMirrors(renderer, scene, c.x, drive.heightAt(c.x, c.y) + 1.3, -c.y, c.psi);
    }
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    abort.abort();
    removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur);
    cockpit.dispose();
    audio.dispose();
    dispose(scene);
    renderer.dispose();
    renderer.domElement.remove();
  };
}
