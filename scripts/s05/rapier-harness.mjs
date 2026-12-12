// S-05 · Banco de Rapier (controlador de vehículo por raycast) frente al modelo propio.
//
// ESTADO: NO EJECUTADO por su autor (el entorno de desarrollo no tenía red para instalar Rapier). Está escrito contra la
// API documentada en https://rapier.rs/docs/user_guides/javascript/vehicle_controller/ (consultada el 05/12/2026).
// Si algún nombre de método no existe en tu versión, el script lo avisa y sigue; pega ese aviso en el chat.
//
// Uso:
//   npm install --save-dev @dimforge/rapier3d-compat
//   node scripts/s05/rapier-harness.mjs            # completo (~2-3 min)
//   node scripts/s05/rapier-harness.mjs --quick    # corto
//
// Qué mide (criterios de S-05, docs/ROADMAP.md):
//   1. Estabilidad en reposo y con entradas aleatorias a 60/120/240 Hz (sin NaN ni derivas).
//   2. Respuesta en curva a 20 m/s (guiñada y aceleración lateral) para compararla con el modelo propio.
//   3. PRECISIÓN lejos del origen (0, 500, 2000, 20000 m): distancia recorrida a 0,1 m/s y a 14 m/s.
//   4. Coste por paso (updateVehicle + step) con 0, 200 y 1000 cuerpos dinámicos extra.
//   5. Tiempo de inicialización del WASM.
import RAPIER from '@dimforge/rapier3d-compat';
import { performance } from 'node:perf_hooks';

const quick = process.argv.includes('--quick');
const warned = new Set();
const tryCall = (label, fn) => {
  try {
    fn();
  } catch (error) {
    if (!warned.has(label)) {
      warned.add(label);
      console.warn(`AVISO: ${label} no está disponible o falló: ${error.message}`);
    }
  }
};

const t0 = performance.now();
await RAPIER.init();
const initMs = performance.now() - t0;

// Geometría del Ibiza (km77.com): batalla 2,564 m, vías 1,525/1,505 m, 1110 kg, reparto 61/39 (estimado).
const L = 2.564;
const A = L * 0.39; // CG → eje delantero
const B = L * 0.61; // CG → eje trasero
const TF = 1.525;
const TR = 1.505;
const MASS = 1110;
const WHEEL_R = 0.31;
const REST = 0.25;

function makeScene({ hz, offset = 0, extraBodies = 0 }) {
  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
  const dt = 1 / hz;
  world.timestep = dt;
  // Suelo muy grande; centrado en `offset` para poder probar la precisión lejos del origen.
  world.createCollider(RAPIER.ColliderDesc.cuboid(50000, 0.5, 50000).setTranslation(offset, -0.5, 0).setFriction(1));
  const chassis = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(offset, 0.62, 0).setCanSleep(false));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.89, 0.25, 2.03).setMass(MASS), chassis);
  const vehicle = world.createVehicleController(chassis);
  // Convenio de la guía de Rapier: adelante = +x, arriba = +y, eje de rueda = +z.
  const wheelPositions = [
    { x: A, y: 0, z: TF / 2 },
    { x: A, y: 0, z: -TF / 2 },
    { x: -B, y: 0, z: TR / 2 },
    { x: -B, y: 0, z: -TR / 2 },
  ];
  for (const position of wheelPositions) vehicle.addWheel(position, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, REST, WHEEL_R);
  for (let i = 0; i < 4; i++) {
    vehicle.setWheelSuspensionStiffness(i, 25.0);
    vehicle.setWheelSuspensionCompression(i, 3.0);
    vehicle.setWheelSuspensionRelaxation(i, 4.0);
    tryCall('setWheelFrictionSlip', () => vehicle.setWheelFrictionSlip(i, 10.0));
    tryCall('setWheelSideFrictionStiffness', () => vehicle.setWheelSideFrictionStiffness(i, 1.0));
    tryCall('setWheelMaxSuspensionTravel', () => vehicle.setWheelMaxSuspensionTravel(i, 0.2));
  }
  for (let k = 0; k < extraBodies; k++) {
    const gx = offset + 20 + (k % 40) * 1.5;
    const gz = -30 + Math.floor(k / 40) * 1.5;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(gx, 0.3, gz));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.3, 0.3).setDensity(100), body);
  }
  return { world, chassis, vehicle, dt };
}

const advance = (scene, engineFront = 0, brake = 0, steer = 0) => {
  const { world, vehicle, dt } = scene;
  vehicle.setWheelEngineForce(0, engineFront);
  vehicle.setWheelEngineForce(1, engineFront);
  tryCall('setWheelBrake', () => {
    for (let i = 0; i < 4; i++) vehicle.setWheelBrake(i, brake);
  });
  vehicle.setWheelSteering(0, steer);
  vehicle.setWheelSteering(1, steer);
  vehicle.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
  world.step();
};

const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const speedOf = (scene) => {
  const v = scene.chassis.linvel();
  return Math.hypot(v.x, v.z);
};

const results = { rapierInitMs: Math.round(initMs), quick, settle: [], corner: [], random: [], precision: [], cost: [] };

// --- 1. Reposo ---
for (const hz of [60, 120, 240]) {
  const scene = makeScene({ hz });
  const seconds = quick ? 5 : 10;
  let yAt = [];
  for (let k = 0; k < seconds * hz; k++) {
    advance(scene);
    if (k >= (seconds - 2) * hz) yAt.push(scene.chassis.translation().y);
  }
  const t = scene.chassis.translation();
  results.settle.push({
    hz,
    finalY: +t.y.toFixed(4),
    yRangeLast2sMm: +((Math.max(...yAt) - Math.min(...yAt)) * 1000).toFixed(3),
    driftXZMm: +(Math.hypot(t.x, t.z) * 1000).toFixed(3),
    finite: finite(t),
  });
}

// --- 2. Curva a 20 m/s (δ = 0,04 rad) ---
for (const hz of [60, 120, 240]) {
  const scene = makeScene({ hz });
  let integ = 0;
  const seconds = quick ? 10 : 16;
  let r = 0;
  let ay = 0;
  for (let k = 0; k < seconds * hz; k++) {
    const t = k / hz;
    const err = 20 - speedOf(scene);
    // Anti-windup (corregido el 06/12/2026): sin esto el integrador se cargaba durante la aceleración y el coche acabó a
    // 30,5 m/s en lugar de 20, lo que invalidó las columnas `kinematic` y `ratio` de la primera ejecución.
    integ = Math.max(-12, Math.min(12, integ + err / hz));
    const force = Math.max(-3000, Math.min(3000, 400 * err + 250 * integ));
    const steer = t > 8 ? 0.04 : 0;
    advance(scene, force / 2, 0, steer);
    if (t > seconds - 2) {
      r = scene.chassis.angvel().y;
      ay = (speedOf(scene) * Math.abs(r)) / 9.80665;
    }
  }
  // La referencia cinemática usa la velocidad REAL de la prueba, no la nominal.
  const vFinal = speedOf(scene);
  const kin = (vFinal * 0.04) / L;
  if (Math.abs(vFinal - 20) > 1.5) console.warn(`AVISO: la prueba de curva a ${hz} Hz acabó a ${vFinal.toFixed(1)} m/s, no a 20: el control de velocidad no mantuvo el objetivo`);
  results.corner.push({ hz, yawRate: +Math.abs(r).toFixed(4), kinematic: +kin.toFixed(4), ratio: +(Math.abs(r) / kin).toFixed(3), lateralG: +ay.toFixed(3), speed: +vFinal.toFixed(2) });
}

// --- 3. Entradas aleatorias (estabilidad) ---
for (const hz of [60, 120, 240]) {
  const scene = makeScene({ hz });
  let seed = 4242;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  let cmd = { f: 0, b: 0, s: 0 };
  let ok = true;
  let maxSpeed = 0;
  const seconds = quick ? 20 : 60;
  for (let k = 0; k < seconds * hz; k++) {
    if (k % Math.round(0.25 * hz) === 0) cmd = { f: pick([-500, 0, 500, 1500]), b: pick([0, 0, 5, 20]), s: pick([-0.4, -0.1, 0, 0.1, 0.4]) };
    advance(scene, cmd.f, cmd.b, cmd.s);
    const tr = scene.chassis.translation();
    if (!finite(tr)) {
      ok = false;
      break;
    }
    maxSpeed = Math.max(maxSpeed, speedOf(scene));
  }
  results.random.push({ hz, seconds, finite: ok, maxSpeed: +maxSpeed.toFixed(1) });
}

// --- 4. Precisión lejos del origen (120 Hz) ---
for (const offset of [0, 500, 2000, 20000]) {
  const slow = makeScene({ hz: 120, offset });
  slow.chassis.setLinvel({ x: 0.1, y: 0, z: 0 }, true);
  const x0 = slow.chassis.translation().x;
  const slowSeconds = quick ? 20 : 60;
  for (let k = 0; k < slowSeconds * 120; k++) advance(slow);
  const slowMoved = slow.chassis.translation().x - x0;

  const fast = makeScene({ hz: 120, offset });
  fast.chassis.setLinvel({ x: 14, y: 0, z: 0 }, true);
  const fx0 = fast.chassis.translation().x;
  for (let k = 0; k < 10 * 120; k++) advance(fast);
  const fastMoved = fast.chassis.translation().x - fx0;
  results.precision.push({
    offset,
    slow: { expectedMax: +(0.1 * slowSeconds).toFixed(2), moved: +slowMoved.toFixed(3) },
    fast: { expectedMax: 140, moved: +fastMoved.toFixed(3) },
  });
}

// --- 5. Coste por paso ---
for (const extra of [0, 200, 1000]) {
  const scene = makeScene({ hz: 120, extraBodies: extra });
  for (let k = 0; k < 240; k++) advance(scene);
  const n = quick ? 600 : 2400;
  const s0 = performance.now();
  for (let k = 0; k < n; k++) advance(scene, 300, 0, 0.02 * Math.sin(k / 40));
  results.cost.push({ extraBodies: extra, microsPerStep: +(((performance.now() - s0) * 1000) / n).toFixed(1) });
}

console.log(JSON.stringify(results, null, 2));
console.log('\nCopia el JSON anterior (y cualquier línea "AVISO") en el chat.');
