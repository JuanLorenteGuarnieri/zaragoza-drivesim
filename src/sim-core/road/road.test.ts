import { describe, expect, it } from 'vitest';
import { angleDiff, arcPoints, bezierBetween, Polyline, segmentIntersection } from './geometry.ts';
import { RoadNetwork } from './network.ts';
import { findRoute, Route } from './route.ts';
import { SignalSystem } from './signal.ts';
import { townWorld } from './testing.ts';
import type { RoadData } from './types.ts';
import { validateRoadData } from './validate.ts';

const { data, net } = townWorld();
const withData = (over: Partial<RoadData>): RoadData => ({ ...data, ...over });
const codes = (d: RoadData): string[] => validateRoadData(d).errors.map((e) => e.code);

describe('geometría', () => {
  const line = new Polyline([[0, 0], [10, 0], [10, 10]]);

  it('longitud, posición y rumbo por distancia', () => {
    expect(line.length).toBe(20);
    expect(line.pointAt(5)).toEqual([5, 0]);
    expect(line.pointAt(15)).toEqual([10, 5]);
    expect(line.headingAt(5)).toBeCloseTo(0, 9);
    expect(line.headingAt(15)).toBeCloseTo(Math.PI / 2, 9);
    expect(line.pointAt(-3)).toEqual([0, 0]); // recorta
    expect(line.pointAt(99)).toEqual([10, 10]);
  });

  it('la proyección da s y d con signo: positivo a la izquierda del sentido de la marcha', () => {
    const left = line.project(5, 2);
    expect(left.s).toBeCloseTo(5, 9);
    expect(left.d).toBeCloseTo(2, 9);
    const right = line.project(5, -2);
    expect(right.d).toBeCloseTo(-2, 9);
    expect(line.project(12, 5).d).toBeCloseTo(-2, 9); // en el tramo vertical (sentido +y) la derecha es +x
  });

  it('rechaza polilíneas degeneradas', () => {
    expect(() => new Polyline([[0, 0]])).toThrow();
    expect(() => new Polyline([[1, 1], [1, 1]])).toThrow();
  });

  it('la Bézier empieza y acaba en los extremos con las tangentes pedidas', () => {
    const b = bezierBetween([0, 0], 0, [10, 10], Math.PI / 2);
    expect(b[0]).toEqual([0, 0]);
    expect(b[b.length - 1]![0]).toBeCloseTo(10, 9);
    expect(b[b.length - 1]![1]).toBeCloseTo(10, 9);
    const h0 = Math.atan2(b[1]![1] - b[0]![1], b[1]![0] - b[0]![0]);
    expect(Math.abs(h0)).toBeLessThan(0.3);
  });

  it('el arco recorre el ángulo pedido a radio constante; la intersección de segmentos y la diferencia angular', () => {
    const a = arcPoints(0, 0, 5, 0, Math.PI / 2, 8);
    for (const [x, y] of a) expect(Math.hypot(x, y)).toBeCloseTo(5, 9);
    expect(segmentIntersection([0, 0], [10, 10], [0, 10], [10, 0])).toEqual({ t: 0.5, u: 0.5 });
    expect(segmentIntersection([0, 0], [1, 0], [0, 1], [1, 1])).toBeNull();
    expect(angleDiff(0.1, -0.1)).toBeCloseTo(0.2, 9);
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2, 9);
  });
});

describe('red de pruebas: estructura', () => {
  it('es JSON puro (ida y vuelta sin pérdida) y su validación es limpia', () => {
    const again = JSON.parse(JSON.stringify(data)) as RoadData;
    expect(again).toEqual(data);
    const r = validateRoadData(again);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.orphanLanes).toBe(0);
    expect(r.stats.signalConflicts).toBe(0);
    expect(r.stats.signsAssigned).toBe(r.stats.signs); // 100 % de las señales asignadas a un carril
    expect(r.stats.connections).toBeGreaterThan(35);
  });

  it('tiene los cinco escenarios: cruce semaforizado (12 movimientos), T con stop, T con ceda, glorieta y cebra', () => {
    const ofJunction = (p: string): number => [...net.connections.keys()].filter((id) => id.startsWith(`${p}_`)).length;
    expect(ofJunction('A')).toBe(12);
    expect(ofJunction('B')).toBe(6);
    expect(ofJunction('C')).toBe(6);
    expect([...net.connections.values()].filter((c) => c.data.control.kind === 'roundabout-entry').length).toBe(4);
    expect(data.crossings.some((c) => c.id === 'zebra' && c.group === undefined)).toBe(true);
    expect(data.crossings.filter((c) => c.group !== undefined).length).toBe(4);
  });
});

describe('red: localización y límites', () => {
  it('locate encuentra el carril, la posición y el desplazamiento', () => {
    const l = net.locate(-50, -1.6, 0)!;
    expect(l.kind).toBe('lane');
    expect(l.id).toBe('M1f');
    expect(l.s).toBeCloseTo(42, 6);
    expect(Math.abs(l.d)).toBeLessThan(1e-9);
    expect(l.headingDiff).toBeCloseTo(0, 9);
  });

  it('con el rumbo contrario sigue siendo ese carril pero con headingDiff ≈ π; en el otro carril, el suyo', () => {
    const wrong = net.locate(-50, -1.6, Math.PI)!;
    expect(wrong.id).toBe('M1f');
    expect(wrong.headingDiff).toBeCloseTo(Math.PI, 9);
    expect(net.locate(-50, 1.6, Math.PI)!.id).toBe('M1b');
  });

  it('en la línea central entre dos sentidos decide el rumbo: hacia el este el carril de ida, hacia el oeste el de vuelta', () => {
    expect(net.locate(-50, 0, 0)!.id).toBe('M1f');
    expect(net.locate(-50, 0, Math.PI)!.id).toBe('M1b');
  });

  it('dentro de un cruce localiza un movimiento; lejos de la red, nada', () => {
    expect(net.locate(0, 0, 0)!.kind).toBe('connection');
    expect(net.locate(1000, 1000, 0)).toBeNull();
    expect(net.locate(-50, 30, 0)).toBeNull(); // entre calles
  });

  it('el límite sale de la arista, de la zona 30 o del último R-301 pasado, y se hereda dentro de la arista', () => {
    expect(net.speedLimitKmh('M0f', 3)).toBe(50);
    expect(net.speedLimitKmh('ASb', 0.5)).toBe(30); // zona 30
    expect(net.speedLimitKmh('M1f', 10, 70)).toBe(70); // arrastrado, sin señal en el carril
    expect(net.speedLimitKmh('ASb', 10, 50)).toBe(30); // el R-301 de ese carril manda sobre lo heredado
  });
});

describe('red: conflictos y prioridades', () => {
  const has = (a: string, b: string): boolean => net.conflicts.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));

  it('los movimientos que se cruzan o confluyen entran en conflicto y los paralelos o divergentes, no', () => {
    expect(has('A_WE', 'A_SN')).toBe(true); // recto este × recto norte: cruce
    expect(has('A_WE', 'A_EW')).toBe(false); // sentidos opuestos, carriles distintos
    expect(has('A_WE', 'A_WN')).toBe(false); // mismo origen: divergen
    expect(net.conflicts.some((c) => c.kind === 'merge')).toBe(true); // confluencias en el carril de destino
    expect(net.conflicts.some((c) => c.kind === 'cross')).toBe(true);
  });

  it('cada conflicto es simétrico en el índice por conexión', () => {
    for (const c of net.conflicts) {
      expect(net.conflictsOf(c.a).some((x) => x.b === c.b && x.kind === c.kind)).toBe(true);
      expect(net.conflictsOf(c.b).some((x) => x.b === c.a && x.kind === c.kind)).toBe(true);
    }
  });

  it('a lo sumo uno de los dos cede en cada conflicto (ninguna pareja se cede mutuamente)', () => {
    for (const c of net.conflicts) {
      const rev = net.conflictsOf(c.b).find((x) => x.b === c.a)!;
      expect(net.mustYield(c) && net.mustYield(rev)).toBe(false);
    }
  });

  it('el STOP cede ante la calle principal y no al revés; la entrada a la glorieta cede al anillo', () => {
    const stop = net.conflictsOf('B_SE').find((c) => c.b === 'B_WE')!;
    expect(net.mustYield(stop)).toBe(true);
    expect(net.mustYield(net.conflictsOf('B_WE').find((c) => c.b === 'B_SE')!)).toBe(false);
    const ring = net.conflictsOf('RB_W_in').find((c) => c.b === 'RB_W_ring1')!;
    expect(net.mustYield(ring)).toBe(true);
    expect(net.mustYield(net.conflictsOf('RB_W_ring1').find((c) => c.b === 'RB_W_in')!)).toBe(false);
  });

  it('el CEDA cede a la calle principal', () => {
    const c = net.conflictsOf('C_NW').find((x) => x.b === 'C_EW')!;
    expect(net.mustYield(c)).toBe(true);
  });

  it('el giro a la izquierda cede al tráfico de frente aunque ambos tengan semáforo en verde', () => {
    const left = net.conflictsOf('A_WN').find((c) => c.b === 'A_EW')!;
    expect(net.mustYield(left)).toBe(true);
    expect(net.mustYield(net.conflictsOf('A_EW').find((c) => c.b === 'A_WN')!)).toBe(false);
  });

  it('en la T con prioridad (control igual) el giro a la izquierda cede al tráfico de frente: solo la regla del giro lo decide', () => {
    const left = net.conflictsOf('C_WN').find((c) => c.b === 'C_EW')!;
    expect(net.staticPriority('C_WN', 'C_EW')).toBe(0); // ambos «priority»: sin jerarquía por control
    expect(net.mustYield(left)).toBe(true);
    expect(net.mustYield(net.conflictsOf('C_EW').find((c) => c.b === 'C_WN')!)).toBe(false);
  });

  it('la regla del giro a la izquierda decide por la etiqueta de maniobra incluso cuando la geometría diría lo contrario', () => {
    // En las T de la red la regla de la derecha coincide siempre con la del giro. Intercambiando las etiquetas de dos movimientos
    // opuestos (C_WN pasa a ser «recto» y C_EW «izquierda») se aísla la regla: manda la etiqueta.
    const swapped: RoadData = withData({
      connections: data.connections.map((c) => (c.id === 'C_WN' ? { ...c, maneuver: 'straight' as const } : c.id === 'C_EW' ? { ...c, maneuver: 'left' as const } : c)),
    });
    const n2 = new RoadNetwork(swapped);
    const geometry = n2.conflictsOf('C_WN').find((c) => c.b === 'C_EW')!;
    expect(n2.aYieldsToRight(geometry)).toBe(true); // por geometría cedería C_WN…
    expect(n2.mustYield(geometry)).toBe(false); // …pero ahora C_WN va «recto» y el otro «gira a la izquierda»: C_WN no cede
    expect(n2.mustYield(n2.conflictsOf('C_EW').find((c) => c.b === 'C_WN')!)).toBe(true);
  });

  it('regla de la derecha: sin jerarquía ni giro a la izquierda, cede el que tiene al otro por su derecha (exactamente uno de los dos)', () => {
    // el mismo cruce sin semáforos ni prioridades: todos los movimientos en 'none'
    const free: RoadData = withData({ connections: data.connections.map((c) => (c.id.startsWith('A_') ? { ...c, control: { kind: 'none' as const } } : c)) });
    const n2 = new RoadNetwork(free);
    const c = n2.conflictsOf('A_WE').find((x) => x.b === 'A_SN')!;
    expect(n2.mustYield(c)).toBe(true); // el que viene del sur llega por la derecha de quien va hacia el este
    expect(n2.mustYield(n2.conflictsOf('A_SN').find((x) => x.b === 'A_WE')!)).toBe(false);
  });

  it('los pasos de peatones se asocian a los movimientos que cruzan (aproximación, interior o salida)', () => {
    const hits = net.crossingsOf('A_WE');
    expect(hits.some((h) => h.crossingId === 'crW' && h.where === 'approach')).toBe(true);
    expect(hits.some((h) => h.crossingId === 'crE' && h.where === 'exit')).toBe(true);
    expect(hits.some((h) => h.crossingId === 'crN' || h.crossingId === 'crS')).toBe(false);
    expect(net.crossingsOf('A_WS').some((h) => h.crossingId === 'crS')).toBe(true); // el giro a la derecha cruza el paso del ramal sur
  });
});

describe('semáforos de tiempo fijo', () => {
  const sig = new SignalSystem(data.signalPlans);

  it('fase 1: A_EW verde 30 s, ámbar 3 s, todo-rojo 2 s; fase 2: A_NS verde 20 s, ámbar 3 s, todo-rojo 2 s; ciclo de 60 s', () => {
    expect(sig.cycleSeconds('planA')).toBe(60);
    expect(sig.stateOf('A_EW', 0)).toBe('green');
    expect(sig.stateOf('A_EW', 29.9)).toBe('green');
    expect(sig.stateOf('A_EW', 30)).toBe('amber');
    expect(sig.stateOf('A_EW', 33)).toBe('red');
    expect(sig.stateOf('A_EW', 59)).toBe('red');
    expect(sig.stateOf('A_NS', 34)).toBe('red');
    expect(sig.stateOf('A_NS', 35)).toBe('green');
    expect(sig.stateOf('A_NS', 54.9)).toBe('green');
    expect(sig.stateOf('A_NS', 55)).toBe('amber');
    expect(sig.stateOf('A_NS', 58)).toBe('red');
    expect(sig.stateOf('A_EW', 60)).toBe('green'); // periódico
    expect(sig.stateOf('A_EW', -60)).toBe('green'); // y también hacia atrás (−60 ≡ 0)
    expect(sig.stateOf('A_NS', -25)).toBe('green'); // −25 ≡ 35
  });

  it('los grupos de calles que se cruzan nunca están a la vez en verde ni en ámbar, durante tres ciclos', () => {
    for (let t = 0; t < 180; t += 0.1) {
      const a = sig.stateOf('A_EW', t);
      const b = sig.stateOf('A_NS', t);
      expect(a !== 'red' && b !== 'red').toBe(false);
    }
  });

  it('los peatones cruzan cuando el tráfico que cortan está en rojo', () => {
    for (let t = 0; t < 120; t += 0.5) {
      if (sig.stateOf('PA_X', t) === 'green') expect(sig.stateOf('A_EW', t)).toBe('red'); // cruzan la calle Mayor
      if (sig.stateOf('PA_Y', t) === 'green') expect(sig.stateOf('A_NS', t)).toBe('red'); // cruzan la calle lateral
    }
  });

  it('timeToChange acierta el próximo cambio y un grupo desconocido figura en rojo', () => {
    expect(sig.timeToChange('A_EW', 10)).toBeCloseTo(20, 1);
    expect(sig.timeToChange('A_EW', 31)).toBeCloseTo(2, 1);
    expect(sig.stateOf('NO_EXISTE', 5)).toBe('red');
    expect(sig.has('A_EW')).toBe(true);
    expect(sig.has('NO_EXISTE')).toBe(false);
  });

  it('el desfase del plan desplaza el ciclo', () => {
    const shifted = new SignalSystem([{ ...data.signalPlans[0]!, offset: 35 }]);
    expect(shifted.stateOf('A_NS', 0)).toBe('green'); // en t = 0 ya van 35 s de ciclo
    expect(shifted.stateOf('A_EW', 0)).toBe('red');
  });
});

describe('validación de la red: detecta los fallos que la Fase 3 prohíbe', () => {
  it('carril huérfano (sin entrada ni salida y sin marcar como extremo)', () => {
    const lane = { id: 'X1', edgeId: 'M0', kind: 'driving' as const, width: 3.2, centerline: [[500, 500], [510, 500]] as [number, number][] };
    expect(codes(withData({ lanes: [...data.lanes, lane] }))).toContain('ORPHAN_LANE');
    expect(codes(withData({ lanes: [...data.lanes, { ...lane, terminal: 'both' as const }] }))).not.toContain('ORPHAN_LANE');
  });

  it('carril con salida pero sin entrada (y sin marcar como origen) también es huérfano', () => {
    const lane = { id: 'X2', edgeId: 'M0', kind: 'driving' as const, width: 3.2, centerline: [[-300, 5], [-290, 5]] as [number, number][] };
    const conn = { id: 'cx2', from: 'X2', to: 'M0b', maneuver: 'straight' as const, control: { kind: 'none' as const } };
    const r = validateRoadData(withData({ lanes: [...data.lanes, lane], connections: [...data.connections, conn] }));
    expect(r.errors.some((e) => e.code === 'ORPHAN_LANE' && e.message.includes('sin entrada'))).toBe(true);
    expect(validateRoadData(withData({ lanes: [...data.lanes, { ...lane, terminal: 'source' as const }], connections: [...data.connections, conn] })).errors.some((e) => e.code === 'ORPHAN_LANE')).toBe(false);
  });

  it('señal sin carril, fuera del carril o R-301 sin valor', () => {
    expect(codes(withData({ signs: [...data.signs, { id: 'bad1', code: 'R-2', laneId: 'NOPE', s: 1 }] }))).toContain('SIGN_LANE');
    expect(codes(withData({ signs: [...data.signs, { id: 'bad2', code: 'R-2', laneId: 'M0f', s: 9999 }] }))).toContain('SIGN_S');
    expect(codes(withData({ signs: [...data.signs, { id: 'bad3', code: 'R-301', laneId: 'M0f', s: 3 }] }))).toContain('SIGN_VALUE');
    expect(validateRoadData(withData({ signs: [...data.signs, { id: 'x', code: 'P-99', laneId: 'M0f', s: 3 }] })).warnings.some((w) => w.code === 'SIGN_CODE')).toBe(true);
  });

  it('ids duplicados y referencias rotas', () => {
    expect(codes(withData({ lanes: [...data.lanes, data.lanes[0]!] }))).toContain('DUP_ID');
    expect(codes(withData({ edges: data.edges.map((e, i) => (i === 0 ? { ...e, from: 'nada' } : e)) }))).toContain('REF_NODE');
    expect(codes(withData({ connections: [...data.connections, { id: 'rota', from: 'M0f', to: 'NOPE', maneuver: 'straight', control: { kind: 'none' } }] }))).toContain('REF_LANE');
    expect(codes(withData({ connections: data.connections.map((c) => (c.id === 'A_WE' ? { ...c, control: { kind: 'signal' as const, group: 'FANTASMA' } } : c)) }))).toContain('REF_GROUP');
  });

  it('fases semafóricas con movimientos en conflicto a la vez en verde', () => {
    const bad = withData({ signalPlans: [{ ...data.signalPlans[0]!, phases: [{ duration: 35, green: ['A_EW', 'A_NS', 'PA_Y'] }, { duration: 25, green: ['PA_X'] }] }] });
    expect(codes(bad)).toContain('SIGNAL_CONFLICT');
    expect(validateRoadData(bad).stats.signalConflicts).toBeGreaterThan(0);
  });

  it('dos movimientos que se cruzan a la vez en verde, sin peatones de por medio', () => {
    const bad = withData({ signalPlans: [{ ...data.signalPlans[0]!, phases: [{ duration: 35, green: ['A_EW', 'A_NS'] }, { duration: 25, green: ['PA_X', 'PA_Y'] }] }] });
    const r = validateRoadData(bad);
    expect(r.errors.some((e) => e.code === 'SIGNAL_CONFLICT' && e.message.includes('los movimientos'))).toBe(true);
    expect(r.errors.every((e) => !e.message.includes('paso de peatones'))).toBe(true);
    expect(r.stats.signalConflicts).toBeGreaterThan(0);
  });

  it('vehículos y peatones a la vez en verde sobre el mismo paso', () => {
    const bad = withData({ signalPlans: [{ ...data.signalPlans[0]!, phases: [{ duration: 35, green: ['A_EW', 'PA_X'] }, { duration: 25, green: ['A_NS', 'PA_Y'] }] }] });
    const r = validateRoadData(bad);
    expect(r.errors.some((e) => e.code === 'SIGNAL_CONFLICT' && e.message.includes('paso de peatones'))).toBe(true);
  });

  it('los giros permisivos pueden coincidir con lo que cruzan (los demás, no)', () => {
    const strict = withData({ connections: data.connections.map((c) => (c.permissive === true ? { ...c, permissive: false } : c)) });
    expect(codes(strict)).toContain('SIGNAL_CONFLICT');
  });

  it('plan con fase demasiado corta y anillo de glorieta abierto', () => {
    expect(codes(withData({ signalPlans: [{ ...data.signalPlans[0]!, phases: [{ duration: 4, green: ['A_EW', 'PA_Y'] }, { duration: 25, green: ['A_NS', 'PA_X'] }] }] }))).toContain('PLAN_TIMING');
    const open = codes(withData({ connections: data.connections.filter((c) => c.id !== 'RB_E_ring2') }));
    expect(open).toContain('RING_OPEN');
  });

  it('conexión que salta cientos de metros y curva propia que no encaja con los carriles', () => {
    expect(codes(withData({ connections: [...data.connections, { id: 'salto', from: 'M0f', to: 'M4b', maneuver: 'straight', control: { kind: 'none' } }] }))).toContain('CONN_GAP');
    expect(codes(withData({ connections: data.connections.map((c) => (c.id === 'A_WE' ? { ...c, curve: [[100, 100], [110, 100]] as [number, number][] } : c)) }))).toContain('CONN_CURVE');
  });

  it('avisos (no errores): control sin línea de detención y STOP sin señal R-2', () => {
    const noLine = validateRoadData(withData({ markings: data.markings.filter((m) => !(m.kind === 'stop-line' && m.laneId === 'BSb')) }));
    expect(noLine.ok).toBe(true);
    expect(noLine.warnings.some((w) => w.code === 'NO_STOP_LINE')).toBe(true);
    const noSign = validateRoadData(withData({ signs: data.signs.filter((s) => s.code !== 'R-2') }));
    expect(noSign.ok).toBe(true);
    expect(noSign.warnings.some((w) => w.code === 'NO_SIGN')).toBe(true);
  });
});

describe('rutas', () => {
  it('encuentra la ruta por el cruce, la T y la glorieta, con movimientos y carriles alternados', () => {
    const r = findRoute(net, 'M0f', 'M4f')!;
    expect(r.ids[0]).toBe('M0f');
    expect(r.ids[r.ids.length - 1]).toBe('M4f');
    expect(r.ids.length % 2).toBe(1);
    for (let i = 0; i < r.ids.length; i++) expect(i % 2 === 0 ? net.lanes.has(r.ids[i]!) : net.connections.has(r.ids[i]!)).toBe(true);
    expect(r.ids).toContain('A_WE');
    expect(r.ids).toContain('RB_W_in');
    expect(r.length).toBeGreaterThan(400);
  });

  it('encuentra la vuelta y no inventa caminos de un sumidero a un origen', () => {
    expect(findRoute(net, 'M4b', 'M0b')).not.toBeNull();
    expect(findRoute(net, 'M0b', 'M0f')).toBeNull();
    expect(findRoute(net, 'nada', 'M0f')).toBeNull();
    expect(findRoute(net, 'M0f', 'M0f')!.ids).toEqual(['M0f']);
  });

  it('la polilínea de la ruta es continua: no hay saltos de más de 1,2 m entre metros consecutivos', () => {
    const r = findRoute(net, 'M0f', 'M4f')!;
    let prev = r.pose(0);
    for (let s = 1; s < r.length; s += 1) {
      const p = r.pose(s);
      expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(1.2);
      prev = p;
    }
  });

  it('startOf da el inicio de cada tramo y rechaza ids que no existen', () => {
    const r = findRoute(net, 'M0f', 'M2f')!;
    expect(r.startOf('M0f')).toBe(0);
    expect(r.startOf('M1f')!).toBeGreaterThan(r.startOf('C_WE')!);
    expect(r.startOf('zzz')).toBeUndefined();
    expect(() => new Route(net, ['zzz'])).toThrow();
  });
});
