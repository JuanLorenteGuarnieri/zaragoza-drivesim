import { Builder, BOX, LANE_W } from './synthetic.ts';
import type { LaneData, LaneNeighbor, LaneKind, MarkingData, RoadData, Vec2 } from './types.ts';
import { SIGN_CODES } from './types.ts';

/**
 * Red SINTÉTICA de la Fase 3b: cuatro tiras independientes (separadas 100 m en y) que ejercitan las reglas que el pueblo de la Fase 3 no puede.
 * Mismo formato que producirá el pipeline con datos reales; no es Zaragoza.
 *
 *   y =   0  AVENIDA (x 0→280, 2 carriles por sentido, línea central continua, línea discontinua entre carriles) que se estrecha
 *            a CARRETERA (x 280→560, 1 carril por sentido): el carril exterior de ida se INCORPORA al interior (ceda), la línea central es
 *            discontinua hasta x = 430 y continua después; R-305 entre x = 340 y x = 420; R-307 en el carril exterior de ida desde x = 40;
 *            R-308 en el carril exterior de vuelta desde x = 240.
 *   y = 100  CRUCE de 4 ramales con señales: R-303 y R-304 en el ramal oeste, flechas (recto/derecha) en el este, R-302 en el norte y
 *            R-400b (solo izquierda) en el sur. Más un giro de 180° oeste→oeste.
 *   y = 300  CARRILES ESPECIALES (x 0→200): calzada, bus, bici y aparcamiento contiguos; parada de autobús en x = 100–130.
 *   y = 250  Carril con R-101 (entrada prohibida) en x = 20.
 *
 * Circulación por la derecha. Convención de ids: las del `Builder` (`${calle}f` = a→b, `${calle}b` = b→a).
 */
export const AVENUE_BAY_Y = { avenue: 0, crossing: 100, noEntry: 250, special: 300 } as const;

interface LaneOpts {
  readonly kind?: LaneKind;
  readonly width?: number;
  readonly terminal?: LaneData['terminal'];
  readonly left?: LaneNeighbor;
  readonly right?: LaneNeighbor;
}

export function buildTestAvenue(): RoadData {
  const t = new Builder();
  const lane = (id: string, edgeId: string, pts: Vec2[], o: LaneOpts = {}): void => {
    const neighbors = o.left !== undefined || o.right !== undefined ? { neighbors: { ...(o.left !== undefined ? { left: o.left } : {}), ...(o.right !== undefined ? { right: o.right } : {}) } } : {};
    t.lanes.push({ id, edgeId, kind: o.kind ?? 'driving', width: o.width ?? LANE_W, centerline: pts, ...(o.terminal !== undefined ? { terminal: o.terminal } : {}), ...neighbors });
  };
  let nMk = 0;
  const line = (laneId: string, side: 'left' | 'right', kind: 'solid-line' | 'dashed-line', s0: number, s1: number | undefined, geometry: Vec2[]): void => {
    const m: MarkingData = { id: `ln${++nMk}`, kind, laneId, side, s: s0, ...(s1 !== undefined ? { s1 } : {}), geometry };
    t.markings.push(m);
  };
  const same = (laneId: string): LaneNeighbor => ({ laneId, sameDirection: true });
  const opp = (laneId: string): LaneNeighbor => ({ laneId, sameDirection: false });

  // ================= (1) AVENIDA → CARRETERA, y = 0
  t.node('nA0', 0, 0, 'end');
  t.node('nA1', 280, 0);
  t.node('nA2', 560, 0, 'end');
  t.edge('A', 'Avenida', 'nA0', 'nA1', 'primary', 50);
  t.edge('B', 'Carretera', 'nA1', 'nA2', 'secondary', 50);
  // ida (→, +x): el carril exterior está a la derecha (y menor)
  lane('AE1', 'A', [[0, -4.8], [280, -4.8]], { terminal: 'source', left: same('AE2') });
  lane('AE2', 'A', [[0, -1.6], [280, -1.6]], { terminal: 'source', right: same('AE1'), left: opp('AW2') });
  // vuelta (←, −x): su derecha es y mayor
  lane('AW2', 'A', [[280, 1.6], [0, 1.6]], { terminal: 'sink', left: opp('AE2'), right: same('AW1') });
  lane('AW1', 'A', [[280, 4.8], [0, 4.8]], { terminal: 'both', left: same('AW2') });
  lane('BE', 'B', [[280, -1.6], [560, -1.6]], { terminal: 'sink', left: opp('BW') });
  lane('BW', 'B', [[560, 1.6], [280, 1.6]], { terminal: 'source', left: opp('BE') });
  // líneas: central continua en la avenida; discontinua entre carriles del mismo sentido
  line('AE2', 'left', 'solid-line', 0, undefined, [[0, 0], [280, 0]]);
  line('AW2', 'left', 'solid-line', 0, undefined, [[280, 0], [0, 0]]);
  line('AE1', 'left', 'dashed-line', 0, undefined, [[0, -3.2], [280, -3.2]]);
  line('AE2', 'right', 'dashed-line', 0, undefined, [[0, -3.2], [280, -3.2]]);
  line('AW2', 'right', 'dashed-line', 0, undefined, [[280, 3.2], [0, 3.2]]);
  line('AW1', 'left', 'dashed-line', 0, undefined, [[280, 3.2], [0, 3.2]]);
  // carretera: línea central discontinua en x ∈ [280, 430] y continua en [430, 560]
  line('BE', 'left', 'dashed-line', 0, 150, [[280, 0], [430, 0]]);
  line('BE', 'left', 'solid-line', 150, undefined, [[430, 0], [560, 0]]);
  line('BW', 'left', 'solid-line', 0, 130, [[560, 0], [430, 0]]);
  line('BW', 'left', 'dashed-line', 130, undefined, [[430, 0], [280, 0]]);
  // incorporación: el carril exterior cede al interior (ceda); el interior sigue
  t.connect('LD_1', 'AE1', 'BE', 'straight', { kind: 'yield' });
  t.connect('LD_2', 'AE2', 'BE', 'straight', { kind: 'priority' });
  t.connect('LD_W', 'BW', 'AW2', 'straight', { kind: 'priority' });
  t.stopLineBefore('AE1', 1.5);
  t.sign(SIGN_CODES.YIELD, 'AE1', t.laneLength('AE1') - 6);
  // señales de reglamentación
  t.sign(SIGN_CODES.SPEED_LIMIT, 'AE1', 5, 50);
  t.sign(SIGN_CODES.NO_STOPPING, 'AE1', 40);
  t.sign(SIGN_CODES.NO_PARKING, 'AW1', 40);
  t.sign(SIGN_CODES.NO_OVERTAKING, 'BE', 60);
  t.sign(SIGN_CODES.END_NO_OVERTAKING, 'BE', 140);

  // ================= (2) CRUCE con señales, centro (0, 100)
  const cy = AVENUE_BAY_Y.crossing;
  t.node('nXW', -100, cy, 'end');
  t.node('nXC', 0, cy);
  t.node('nXE', 100, cy, 'end');
  t.node('nXN', 0, cy + 100, 'end');
  t.node('nXS', 0, cy - 60, 'end');
  const W = t.street('X_W', 'Cruce oeste', 'nXW', 'nXC', [-100, cy], [-BOX, cy], 50, { terminalA: true });
  const E = t.street('X_E', 'Cruce este', 'nXC', 'nXE', [BOX, cy], [100, cy], 50, { terminalB: true });
  const N = t.street('X_N', 'Cruce norte', 'nXC', 'nXN', [0, cy + BOX], [0, cy + 100], 50, { terminalB: true });
  const S = t.street('X_S', 'Cruce sur', 'nXC', 'nXS', [0, cy - BOX], [0, cy - 60], 50, { terminalB: true });
  t.junction(0, cy, { W: { arr: W.f, dep: W.b }, E: { arr: E.b, dep: E.f }, N: { arr: N.b, dep: N.f }, S: { arr: S.b, dep: S.f } }, (from) => (from === 'W' || from === 'E' ? { control: { kind: 'priority' } } : { control: { kind: 'yield' } }), 'X');
  t.connect('X_WW', W.f, W.b, 'uturn', { kind: 'none' });
  for (const l of [N.b, S.b]) {
    t.stopLineBefore(l, 1.5);
    t.sign(SIGN_CODES.YIELD, l, t.laneLength(l) - 6);
  }
  t.sign(SIGN_CODES.NO_LEFT_TURN, W.f, t.laneLength(W.f) - 10);
  t.sign(SIGN_CODES.NO_U_TURN, W.f, t.laneLength(W.f) - 10);
  t.sign(SIGN_CODES.NO_RIGHT_TURN, N.b, t.laneLength(N.b) - 10);
  t.sign(SIGN_CODES.MANDATORY_LEFT, S.b, t.laneLength(S.b) - 10);
  // flecha de selección en el ramal este: solo recto o derecha (el giro a la izquierda, hacia el sur, no está permitido)
  t.markings.push({ id: `ar${++nMk}`, kind: 'arrow', laneId: E.b, s: t.laneLength(E.b) - 12, maneuvers: ['straight', 'right'], geometry: [[BOX + 12, cy + 1.6]] });

  // ================= (3) carril con ENTRADA PROHIBIDA, y = 250
  t.node('nN0', 0, AVENUE_BAY_Y.noEntry, 'end');
  t.node('nN1', 100, AVENUE_BAY_Y.noEntry, 'end');
  t.edge('NE', 'Calle peatonal', 'nN0', 'nN1', 'service', 20);
  lane('NE1', 'NE', [[0, AVENUE_BAY_Y.noEntry], [100, AVENUE_BAY_Y.noEntry]], { terminal: 'both' });
  t.sign(SIGN_CODES.NO_ENTRY, 'NE1', 20);

  // ================= (4) CARRILES ESPECIALES, y = 300: de izquierda a derecha → calzada, bus, bici, aparcamiento
  const y0 = AVENUE_BAY_Y.special;
  t.node('nR0', 0, y0, 'end');
  t.node('nR1', 200, y0, 'end');
  t.edge('R', 'Calle con carriles especiales', 'nR0', 'nR1', 'secondary', 50);
  const yBus = y0 - 3.2;
  const yBike = yBus - 1.6 - 0.9;
  const yPark = yBike - 0.9 - 1.1;
  lane('RD', 'R', [[0, y0], [200, y0]], { terminal: 'both', right: same('RB') });
  lane('RB', 'R', [[0, yBus], [200, yBus]], { kind: 'bus', terminal: 'both', left: same('RD'), right: same('RK') });
  lane('RK', 'R', [[0, yBike], [200, yBike]], { kind: 'bike', width: 1.8, terminal: 'both', left: same('RB'), right: same('RP') });
  lane('RP', 'R', [[0, yPark], [200, yPark]], { kind: 'parking', width: 2.2, terminal: 'both', left: same('RK') });
  line('RD', 'right', 'solid-line', 0, undefined, [[0, y0 - 1.6], [200, y0 - 1.6]]);
  line('RB', 'left', 'solid-line', 0, undefined, [[0, y0 - 1.6], [200, y0 - 1.6]]);
  line('RB', 'right', 'solid-line', 0, undefined, [[0, yBus - 1.6], [200, yBus - 1.6]]);
  line('RK', 'left', 'solid-line', 0, undefined, [[0, yBus - 1.6], [200, yBus - 1.6]]);
  t.markings.push({ id: `bs${++nMk}`, kind: 'bus-stop', laneId: 'RP', s: 100, s1: 130, geometry: [[100, yPark], [130, yPark]] });
  t.markings.push({ id: `bs${++nMk}`, kind: 'bus-stop', laneId: 'RB', s: 100, s1: 130, geometry: [[100, yBus], [130, yBus]] });

  return t.build('Avenida sintética de pruebas (Fase 3b)');
}
