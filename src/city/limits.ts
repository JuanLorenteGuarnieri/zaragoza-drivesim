/** Límite de una vía: el etiquetado en OSM o, si falta, el genérico urbano del art. 50 RGC (marcado como inferido). */
export function speedLimit(r: { type: string; maxspeed?: string; lanes?: number; oneway?: string }): { kmh: number; inferred: boolean } {
  const tagged = Number(r.maxspeed);
  if (tagged) return { kmh: tagged, inferred: false };
  if (/^(motorway|trunk)|_link$|^service$/.test(r.type)) return { kmh: 0, inferred: true }; // sin genérico fiable
  if (r.type === 'living_street') return { kmh: 20, inferred: true };
  const perDirection = (r.lanes ?? 1) / (r.oneway === 'yes' || r.oneway === '-1' || !r.lanes ? 1 : 2);
  return { kmh: perDirection >= 2 ? 50 : 30, inferred: true };
}
