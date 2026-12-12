// S-05 · Estudio de precisión: integración de posición en float32 (como haría un motor WASM de 32 bits) lejos del origen.
// Uso: node scripts/s05/float32-study.mjs
// Emula `pos = fround(pos + fround(v·dt))` y la compara con doble precisión. Es una APROXIMACIÓN del comportamiento de
// Rapier (f32): la cifra real debe medirse con scripts/s05/rapier-harness.mjs.
const f = Math.fround;
const ulp32 = (x) => (x === 0 ? 2 ** -149 : 2 ** (Math.floor(Math.log2(Math.abs(x))) - 23));

console.log('— Resolución de float32 según la distancia al origen —');
console.log('offset (m) | ulp (mm) | velocidad mínima que mueve la posición (mm/s) a 60 / 120 / 240 Hz');
for (const off of [10, 100, 500, 1000, 2000, 5000, 20000]) {
  const half = ulp32(off) / 2; // incrementos menores que medio ulp se pierden al redondear
  const vmin = (hz) => (half * hz * 1000).toFixed(2);
  console.log(`${String(off).padStart(9)} | ${(ulp32(off) * 1000).toFixed(4).padStart(8)} | ${vmin(60)} / ${vmin(120)} / ${vmin(240)}`);
}

function drift(offset, speed, hz, seconds) {
  const dt = 1 / hz;
  let p32 = f(offset);
  let p64 = offset;
  const inc32 = f(speed * dt);
  const n = Math.round(seconds * hz);
  for (let k = 0; k < n; k++) {
    p32 = f(p32 + inc32);
    p64 += speed * dt;
  }
  return { moved32: p32 - offset, moved64: p64 - offset };
}

console.log('\n— Distancia recorrida en 60 s (f32 / exacta) y error relativo —');
console.log('offset (m) | velocidad (m/s) | Hz | f32 (m) | exacta (m) | error');
const rows = [];
for (const off of [0, 500, 2000, 20000]) {
  for (const speed of [0.01, 0.1, 1, 14]) {
    for (const hz of [60, 120, 240]) {
      const { moved32, moved64 } = drift(off, speed, hz, 60);
      const err = moved64 === 0 ? 0 : (moved32 - moved64) / moved64;
      rows.push({ off, speed, hz, moved32, moved64, err });
      if (hz === 120 || Math.abs(err) > 0.05) console.log(`${String(off).padStart(9)} | ${String(speed).padStart(15)} | ${String(hz).padStart(3)} | ${moved32.toFixed(4).padStart(8)} | ${moved64.toFixed(4).padStart(10)} | ${(err * 100).toFixed(1)} %`);
    }
  }
}
const bad = rows.filter((r) => Math.abs(r.err) > 0.01);
console.log(`\nCasos con error > 1 %: ${bad.length} de ${rows.length}`);
console.log('Casos con error > 1 % a ≤ 500 m:', rows.filter((r) => r.off <= 500 && Math.abs(r.err) > 0.01).length);
