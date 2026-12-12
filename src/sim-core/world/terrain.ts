/**
 * Terreno como altura h(x, y) en el plano local (m). El simulador no necesita malla 3D para el coche: solo la pendiente
 * longitudinal y transversal bajo las ruedas (T2-08). Se muestrea en los puntos de contacto de las cuatro ruedas.
 * Convenio: x, y de mundo local; ψ antihorario; pendiente longitudinal > 0 = el coche mira cuesta arriba; transversal > 0 = la
 * calzada sube hacia la izquierda del coche.
 */
export interface Terrain {
  heightAt(x: number, y: number): number;
}

export interface SlopeSample {
  grade: number;
  cross: number;
}

export const FLAT_TERRAIN: Terrain = { heightAt: () => 0 };

/** Plano inclinado: sube `slopeX` m por metro hacia +x y `slopeY` hacia +y. */
export function planeTerrain(slopeX: number, slopeY = 0, z0 = 0): Terrain {
  return { heightAt: (x, y) => z0 + slopeX * x + slopeY * y };
}

/** Pendiente bajo un coche con la pose y la geometría dadas, a partir de las alturas bajo las cuatro ruedas. */
export function sampleSlope(
  terrain: Terrain,
  x: number,
  y: number,
  psi: number,
  cgToFront: number,
  cgToRear: number,
  trackFront: number,
  trackRear: number,
  out: SlopeSample,
): SlopeSample {
  const c = Math.cos(psi);
  const s = Math.sin(psi);
  const h = (lx: number, ly: number): number => terrain.heightAt(x + lx * c - ly * s, y + lx * s + ly * c);
  const fl = h(cgToFront, trackFront / 2);
  const fr = h(cgToFront, -trackFront / 2);
  const rl = h(-cgToRear, trackRear / 2);
  const rr = h(-cgToRear, -trackRear / 2);
  out.grade = Math.atan(((fl + fr) / 2 - (rl + rr) / 2) / (cgToFront + cgToRear));
  out.cross = Math.atan(((fl + rl) / 2 - (fr + rr) / 2) / ((trackFront + trackRear) / 2));
  return out;
}
