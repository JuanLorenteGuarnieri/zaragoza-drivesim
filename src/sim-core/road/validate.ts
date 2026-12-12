import { RoadNetwork } from './network.ts';
import { SIGN_CODES } from './types.ts';
import type { RoadData } from './types.ts';

export interface Issue {
  readonly code: string;
  readonly message: string;
  /** Id del elemento afectado. */
  readonly ref?: string;
}

export interface ValidationReport {
  readonly ok: boolean;
  readonly errors: readonly Issue[];
  readonly warnings: readonly Issue[];
  readonly stats: {
    readonly nodes: number;
    readonly edges: number;
    readonly lanes: number;
    readonly connections: number;
    readonly conflicts: number;
    readonly signs: number;
    readonly signsAssigned: number;
    readonly orphanLanes: number;
    readonly signalConflicts: number;
  };
}

const KNOWN_SIGNS = new Set<string>(Object.values(SIGN_CODES));
const MAX_CONNECTION_GAP_M = 60;
const CURVE_END_TOLERANCE_M = 1;

/**
 * Validación de topología y de coherencia de la red (criterios de la Fase 3): sin carriles huérfanos, 100 % de señales asignadas a un
 * carril, fases semafóricas sin conflictos simultáneos. Pensada para ejecutarse en el pipeline (S8) y en las pruebas, con el mismo código.
 */
export function validateRoadData(data: RoadData): ValidationReport {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (code: string, message: string, ref?: string): void => void errors.push({ code, message, ...(ref !== undefined ? { ref } : {}) });
  const warn = (code: string, message: string, ref?: string): void => void warnings.push({ code, message, ...(ref !== undefined ? { ref } : {}) });

  // ---- identificadores únicos y referencias
  const ids = <T extends { id: string }>(label: string, list: readonly T[]): Set<string> => {
    const seen = new Set<string>();
    for (const x of list) {
      if (seen.has(x.id)) err('DUP_ID', `${label}: id duplicado ${x.id}`, x.id);
      seen.add(x.id);
    }
    return seen;
  };
  const nodeIds = ids('nodo', data.nodes);
  const edgeIds = ids('arista', data.edges);
  const laneIds = ids('carril', data.lanes);
  const connIds = ids('conexión', data.connections);
  ids('señal', data.signs);
  ids('marca', data.markings);
  ids('paso de peatones', data.crossings);
  ids('plan semafórico', data.signalPlans);

  for (const e of data.edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) err('REF_NODE', `La arista ${e.id} apunta a un nodo inexistente`, e.id);
    if (!(e.limitKmh >= 5 && e.limitKmh <= 120)) err('LIMIT_RANGE', `La arista ${e.id} tiene un límite fuera de rango (${e.limitKmh} km/h)`, e.id);
  }
  for (const l of data.lanes) {
    if (!edgeIds.has(l.edgeId)) err('REF_EDGE', `El carril ${l.id} apunta a una arista inexistente`, l.id);
    if (!(l.width > 0 && l.width <= 6)) err('LANE_WIDTH', `El carril ${l.id} tiene un ancho inválido (${l.width} m)`, l.id);
    if (l.centerline.length < 2) err('LANE_GEOM', `El carril ${l.id} tiene menos de 2 puntos`, l.id);
    if (l.ringOf !== undefined && !nodeIds.has(l.ringOf)) err('REF_RING', `El carril ${l.id} apunta a una glorieta inexistente`, l.id);
  }
  for (const c of data.connections) {
    if (!laneIds.has(c.from) || !laneIds.has(c.to)) err('REF_LANE', `La conexión ${c.id} apunta a un carril inexistente`, c.id);
  }
  const groups = new Set<string>();
  for (const p of data.signalPlans) {
    if (p.phases.length === 0) err('PLAN_EMPTY', `El plan ${p.id} no tiene fases`, p.id);
    for (const ph of p.phases) {
      for (const g of ph.green) groups.add(g);
      if (ph.duration <= p.amberSeconds + p.allRedSeconds) err('PLAN_TIMING', `En el plan ${p.id} una fase dura ${ph.duration} s, no más que su ámbar + todo-rojo (${p.amberSeconds + p.allRedSeconds} s)`, p.id);
    }
  }
  for (const c of data.connections) {
    if (c.control.kind === 'signal' && !groups.has(c.control.group)) err('REF_GROUP', `La conexión ${c.id} usa el grupo semafórico ${c.control.group}, que no está en ningún plan`, c.id);
  }
  for (const cr of data.crossings) {
    if (cr.group !== undefined && !groups.has(cr.group)) err('REF_GROUP', `El paso ${cr.id} usa el grupo ${cr.group}, que no está en ningún plan`, cr.id);
  }

  // ---- señales: todas asignadas a un carril y con sentido
  let signsAssigned = 0;
  for (const s of data.signs) {
    const lane = data.lanes.find((l) => l.id === s.laneId);
    if (lane === undefined) {
      err('SIGN_LANE', `La señal ${s.id} (${s.code}) no está asignada a ningún carril`, s.id);
      continue;
    }
    signsAssigned++;
    if (lane.centerline.length >= 2) {
      let len = 0;
      for (let i = 1; i < lane.centerline.length; i++) len += Math.hypot(lane.centerline[i]![0] - lane.centerline[i - 1]![0], lane.centerline[i]![1] - lane.centerline[i - 1]![1]);
      if (s.s < 0 || s.s > len + 0.01) err('SIGN_S', `La señal ${s.id} está en s = ${s.s} m, fuera del carril ${lane.id} (${len.toFixed(1)} m)`, s.id);
    }
    if (!KNOWN_SIGNS.has(s.code)) warn('SIGN_CODE', `La señal ${s.id} usa el código ${s.code}, no incluido en el catálogo de la v1`, s.id);
    if (s.code === SIGN_CODES.SPEED_LIMIT && !(s.value !== undefined && s.value >= 5 && s.value <= 120)) err('SIGN_VALUE', `La señal ${s.id} (R-301) necesita un valor entre 5 y 120`, s.id);
  }

  // ---- el resto necesita una red construible
  let conflicts = 0;
  let orphans = 0;
  let signalConflicts = 0;
  if (errors.length === 0 || errors.every((e) => e.code === 'SIGN_LANE' || e.code === 'SIGN_S' || e.code === 'SIGN_VALUE' || e.code === 'PLAN_TIMING')) {
    let net: RoadNetwork | null = null;
    try {
      net = new RoadNetwork(data);
    } catch (e) {
      err('BUILD', `No se pudo construir la red: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (net !== null) {
      // carriles huérfanos
      for (const lane of net.lanes.values()) {
        const t = lane.data.terminal;
        const noOut = net.connectionsFrom(lane.data.id).length === 0;
        const noIn = net.connectionsTo(lane.data.id).length === 0;
        if ((noOut && t !== 'sink' && t !== 'both') || (noIn && t !== 'source' && t !== 'both')) {
          orphans++;
          err('ORPHAN_LANE', `El carril ${lane.data.id} es huérfano: ${noOut ? 'sin salida' : ''}${noOut && noIn ? ' y ' : ''}${noIn ? 'sin entrada' : ''} y no está marcado como extremo`, lane.data.id);
        }
        if (lane.data.ringOf !== undefined) {
          const next = net.connectionsFrom(lane.data.id).some((c) => c.toLane.data.ringOf === lane.data.ringOf);
          if (!next) err('RING_OPEN', `El carril ${lane.data.id} del anillo de ${lane.data.ringOf} no continúa en otro carril del anillo`, lane.data.id);
        }
      }
      // conexiones
      for (const c of net.connections.values()) {
        const a = c.fromLane.line.pointAt(c.fromLane.line.length);
        const b = c.toLane.line.pointAt(0);
        const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (gap > MAX_CONNECTION_GAP_M) err('CONN_GAP', `La conexión ${c.data.id} salta ${gap.toFixed(0)} m entre el final del origen y el inicio del destino`, c.data.id);
        if (c.data.curve !== undefined) {
          const p0 = c.data.curve[0]!;
          const p1 = c.data.curve[c.data.curve.length - 1]!;
          if (Math.hypot(p0[0] - a[0], p0[1] - a[1]) > CURVE_END_TOLERANCE_M || Math.hypot(p1[0] - b[0], p1[1] - b[1]) > CURVE_END_TOLERANCE_M) {
            err('CONN_CURVE', `La curva de la conexión ${c.data.id} no empieza o no acaba en los extremos de sus carriles`, c.data.id);
          }
        }
        const k = c.data.control.kind;
        if ((k === 'stop' || k === 'yield' || k === 'signal') && !data.markings.some((m) => m.kind === 'stop-line' && m.laneId === c.data.from)) {
          warn('NO_STOP_LINE', `La conexión ${c.data.id} tiene control (${k}) pero el carril ${c.data.from} no tiene línea de detención; se usará el final del carril`, c.data.id);
        }
        const needSign = k === 'stop' ? SIGN_CODES.STOP : k === 'yield' ? SIGN_CODES.YIELD : null;
        if (needSign !== null && !net.signsOnLane(c.data.from).some((s) => s.code === needSign)) warn('NO_SIGN', `La conexión ${c.data.id} es ${k} pero el carril ${c.data.from} no tiene la señal ${needSign}`, c.data.id);
      }
      conflicts = net.conflicts.length;

      // fases semafóricas sin conflictos simultáneos
      const bySignal = new Map<string, string[]>();
      for (const c of net.connections.values()) {
        if (c.data.control.kind === 'signal') {
          const list = bySignal.get(c.data.control.group);
          if (list === undefined) bySignal.set(c.data.control.group, [c.data.id]);
          else list.push(c.data.id);
        }
      }
      const used = new Set<string>(bySignal.keys());
      for (const cr of data.crossings) if (cr.group !== undefined) used.add(cr.group);
      for (const plan of data.signalPlans) {
        for (let pi = 0; pi < plan.phases.length; pi++) {
          const open = new Set(plan.phases[pi]!.green);
          const conns = [...open].flatMap((g) => bySignal.get(g) ?? []);
          for (let i = 0; i < conns.length; i++) {
            for (let j = i + 1; j < conns.length; j++) {
              const x = conns[i] as string;
              const y = conns[j] as string;
              const cf = net.conflicts.find((c) => (c.a === x && c.b === y) || (c.a === y && c.b === x));
              if (cf === undefined) continue;
              if (net.connections.get(x)!.data.permissive === true || net.connections.get(y)!.data.permissive === true) continue;
              signalConflicts++;
              err('SIGNAL_CONFLICT', `Plan ${plan.id}, fase ${pi + 1}: los movimientos ${x} e ${y} están a la vez en verde y entran en conflicto (${cf.kind})`, plan.id);
            }
          }
          // vehículos frente a peatones
          for (const cr of data.crossings) {
            if (cr.group === undefined || !open.has(cr.group)) continue;
            for (const c of conns) {
              if (net.connections.get(c)!.data.permissive === true) continue;
              if (net.crossingsOf(c).some((h) => h.crossingId === cr.id)) {
                signalConflicts++;
                err('SIGNAL_CONFLICT', `Plan ${plan.id}, fase ${pi + 1}: el movimiento ${c} y el paso de peatones ${cr.id} están a la vez en verde`, plan.id);
              }
            }
          }
        }
      }
      for (const plan of data.signalPlans) for (const ph of plan.phases) for (const g of ph.green) if (!used.has(g)) warn('GROUP_UNUSED', `El grupo ${g} del plan ${plan.id} no lo usa ningún movimiento ni paso`, g);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      nodes: data.nodes.length,
      edges: data.edges.length,
      lanes: data.lanes.length,
      connections: data.connections.length,
      conflicts,
      signs: data.signs.length,
      signsAssigned,
      orphanLanes: orphans,
      signalConflicts,
    },
  };
}
