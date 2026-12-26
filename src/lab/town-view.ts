import { buildTestGrid, buildTestTown, RoadNetwork, SIGN_CODES } from '../sim-core/index.ts';
import type { RoadData } from '../sim-core/index.ts';

/**
 * Geometría de dibujo del pueblo de pruebas para la vista cenital del laboratorio (sin React: se prueba en Node).
 * Derivada de la MISMA red que usa el motor de reglas, para que lo que se ve sea lo que se evalúa.
 */
export interface TownView {
  readonly data: RoadData;
  readonly network: RoadNetwork;
  readonly lanes: ReadonlyArray<{ readonly id: string; readonly pts: ReadonlyArray<readonly [number, number]>; readonly width: number }>;
  readonly connections: ReadonlyArray<{ readonly id: string; readonly pts: ReadonlyArray<readonly [number, number]>; readonly width: number }>;
  /** Líneas de detención y, si el movimiento va con semáforo, su grupo (para pintar la luz en la línea). */
  readonly stopLines: ReadonlyArray<{ readonly a: readonly [number, number]; readonly b: readonly [number, number]; readonly group: string | null }>;
  readonly crossings: ReadonlyArray<{ readonly id: string; readonly a: readonly [number, number]; readonly b: readonly [number, number]; readonly width: number; readonly group: string | null }>;
  readonly signs: ReadonlyArray<{ readonly x: number; readonly y: number; readonly code: string; readonly value: number | null }>;
  /** Posición de salida del coche en el pueblo: carril de ida de la calle Mayor, en el extremo oeste. */
  readonly start: { readonly x: number; readonly y: number; readonly psi: number };
}

/** Vista de una red cualquiera (el pueblo por defecto); `start` es el carril y la posición de salida del coche. */
export function buildTownView(data: RoadData = buildTestTown(), start: { readonly laneId: string; readonly s: number } = { laneId: 'M0f', s: 8 }): TownView {
  const network = new RoadNetwork(data);
  const lanes = [...network.lanes.values()].map((l) => ({ id: l.data.id, pts: l.line.pts, width: l.data.width }));
  const connections = [...network.connections.values()].map((c) => ({ id: c.data.id, pts: c.line.pts, width: c.width }));
  const stopLines = data.markings
    .filter((m) => m.kind === 'stop-line' && m.laneId !== undefined)
    .map((m) => {
      const ctl = network.connectionsFrom(m.laneId as string).find((c) => c.data.control.kind === 'signal');
      return { a: m.geometry[0] as readonly [number, number], b: m.geometry[m.geometry.length - 1] as readonly [number, number], group: ctl !== undefined && ctl.data.control.kind === 'signal' ? ctl.data.control.group : null };
    });
  const crossings = data.crossings.map((c) => ({ id: c.id, a: c.geometry[0] as readonly [number, number], b: c.geometry[c.geometry.length - 1] as readonly [number, number], width: c.width, group: c.group ?? null }));
  const signs = data.signs.map((s) => {
    const lane = network.lanes.get(s.laneId)!;
    const p = lane.line.pointAt(s.s);
    const h = lane.line.headingAt(s.s);
    const off = lane.data.width / 2 + 1.2; // a la derecha del carril
    return { x: p[0] + Math.sin(h) * off, y: p[1] - Math.cos(h) * off, code: s.code, value: s.value ?? null };
  });
  const m0 = network.lanes.get(start.laneId)!;
  const p0 = m0.line.pointAt(start.s);
  return { data, network, lanes, connections, stopLines, crossings, signs, start: { x: p0[0], y: p0[1], psi: m0.line.headingAt(start.s) } };
}

/** Malla sintética 6×5 de la Fase 4 (con tráfico y peatones): el coche sale en el carril de ida de la fila central. */
export function buildGridView(): TownView {
  return buildTownView(buildTestGrid(), { laneId: 'H1_2f', s: 20 });
}

/** Texto corto de un código de señal para dibujarlo en el mapa. */
export function signLabel(code: string, value: number | null): string {
  switch (code) {
    case SIGN_CODES.STOP:
      return 'STOP';
    case SIGN_CODES.YIELD:
      return 'CEDA';
    case SIGN_CODES.SPEED_LIMIT:
      return value === null ? 'R-301' : String(value);
    case SIGN_CODES.ROUNDABOUT:
      return '⟳';
    case SIGN_CODES.PEDESTRIAN_CROSSING:
      return '🚶';
    case SIGN_CODES.ZONE_30_START:
      return 'Z30';
    case SIGN_CODES.ZONE_30_END:
      return 'Z30✕';
    default:
      return code;
  }
}
