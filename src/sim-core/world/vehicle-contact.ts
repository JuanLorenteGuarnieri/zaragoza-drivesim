/**
 * Contacto jugador–vehículo (Fase 5): solapamiento de rectángulos orientados (teorema del eje separador). SOLO DETECTA: no hay respuesta
 * física (el jugador atraviesa al otro vehículo); sirve para que el evaluador califique el accidente (15.1.1). Documentado como límite.
 */
export interface OrientedBox {
  readonly x: number;
  readonly y: number;
  readonly psi: number;
  /** Semilongitud y semianchura (m). */
  readonly hl: number;
  readonly hw: number;
}

const corners = (b: OrientedBox): Array<[number, number]> => {
  const c = Math.cos(b.psi);
  const s = Math.sin(b.psi);
  return [[b.hl, b.hw], [b.hl, -b.hw], [-b.hl, -b.hw], [-b.hl, b.hw]].map(([u, v]) => [b.x + (u as number) * c - (v as number) * s, b.y + (u as number) * s + (v as number) * c] as [number, number]);
};

export function boxesOverlap(a: OrientedBox, b: OrientedBox): boolean {
  const ca = corners(a);
  const cb = corners(b);
  for (const base of [a, b]) {
    for (const ang of [base.psi, base.psi + Math.PI / 2]) {
      const ax = Math.cos(ang);
      const ay = Math.sin(ang);
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const [x, y] of ca) {
        const p = x * ax + y * ay;
        minA = Math.min(minA, p);
        maxA = Math.max(maxA, p);
      }
      for (const [x, y] of cb) {
        const p = x * ax + y * ay;
        minB = Math.min(minB, p);
        maxB = Math.max(maxB, p);
      }
      if (maxA < minB || maxB < minA) return false;
    }
  }
  return true;
}

/** Caja del coche a partir de su centro de gravedad y su huella (el centro de la caja se adelanta (front − rear)/2). */
export function boxOfVehicle(x: number, y: number, psi: number, f: { readonly front: number; readonly rear: number; readonly halfWidth: number }): OrientedBox {
  const off = (f.front - f.rear) / 2;
  return { x: x + off * Math.cos(psi), y: y + off * Math.sin(psi), psi, hl: (f.front + f.rear) / 2, hw: f.halfWidth };
}
