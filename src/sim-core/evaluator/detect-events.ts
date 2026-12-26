import type { RuleEvent } from '../road/rules-types.ts';
import { round1, wrapPi } from './detector.ts';
import type { Detector, DetectorCtx, Raise } from './detector.ts';
import { F } from './fault-ids.ts';
import type { Evidence, EvaluationFrame } from './types.ts';

const toEvidence = (e: Readonly<Record<string, number | string>>): Evidence[] => Object.entries(e).map(([kind, value]) => ({ kind, value }));

/** Visibilidad reducida: niebla (la noche sola no cuenta). */
export const lowVisibility = (f: EvaluationFrame): boolean => f.environment?.weather === 'fog';

export const EVENT_FAULTS = [
  F.SPEED_L, F.SPEED_D, F.SPEED_E, F.RED, F.AMBER, F.STOP_LINE, F.YIELD, F.NO_ENTRY, F.ROUNDABOUT_WRONG, F.PED_E, F.PED_D, F.CROSSING_STOPPED,
  F.SOLID_OPP, F.SOLID_SAME, F.SOLID_OVT, F.DASHED_L, F.OPP_INVASION, F.LANE_WANDER, F.LC_OMIT, F.LC_CONTRARY, F.LC_LATE, F.LC_BEHIND, F.LC_FRONTLAT,
  F.OVT_ONCOMING, F.OVT_INTERSECTION, F.OTHER_BAN, F.LOW_VIS, F.TAIL, F.CYCLIST_E, F.CYCLIST_D, F.IND_OMIT, F.IND_CONTRARY, F.IND_LATE, F.BLOCKING,
  F.STOP_PROHIBITED_D, F.STOP_PROHIBITED_L, F.PARK_OBLIQUE, F.PARK_GAP_D, F.PARK_GAP_E, F.RESERVED, F.MANDATORY, F.ARROW, F.UTURN_BAN_L,
  F.CRASH, F.CURB_FRONT, F.CURB_REAR, F.STALL_START, F.STALL_BRAKE, F.STALL_GEAR, F.STALL_PB, F.STALL_PB_REPEAT, F.START_IN_GEAR,
] as const;

/** Un evento del motor de reglas → (falta, discriminador) o null. Exhaustivo: un tipo nuevo no compila sin tratarlo. */
function mapRuleEvent(e: RuleEvent, f: EvaluationFrame, th: DetectorCtx['th']): readonly [string, string][] {
  const ev = e.evidence;
  const conn = e.connectionId ?? '';
  const s = (k: string): string => String(ev[k] ?? '');
  const n = (k: string): number => Number(ev[k]);
  switch (e.type) {
    case 'SPEED_EXCESS': {
      const x = n('excessKmh');
      return x > th.speedEliminatoryAboveKmh ? [[F.SPEED_E, '']] : x > th.speedDeficientAboveKmh ? [[F.SPEED_D, '']] : x > th.speedLightAboveKmh ? [[F.SPEED_L, '']] : [];
    }
    case 'RED_LIGHT': return [[F.RED, conn]];
    case 'AMBER_RUN': return [[F.AMBER, conn]];
    case 'STOP_NOT_STOPPED': return [[F.STOP_LINE, conn]];
    case 'YIELD_FAILED': return [[F.YIELD, conn]];
    case 'WRONG_WAY': return [[F.NO_ENTRY, '']];
    case 'ROUNDABOUT_WRONG_WAY': return [[F.ROUNDABOUT_WRONG, '']];
    case 'PEDESTRIAN_PRIORITY':
    case 'CYCLIST_PRIORITY': return [[F.PED_E, s('crossing')]];
    case 'PEDESTRIAN_WAITING': return [[F.PED_D, s('crossing')]];
    case 'SOLID_LINE_CROSSED': return [[n('sameDirection') === 1 ? F.SOLID_SAME : F.SOLID_OPP, '']];
    case 'LANE_KEEPING': return [[s('line') === 'dashed' ? F.DASHED_L : s('side') === 'left' ? F.OPP_INVASION : F.LANE_WANDER, '']];
    case 'LANE_CHANGE_NO_SIGNAL': {
      const ind = s('indicator');
      const side = s('side');
      return [[ind === 'left' || ind === 'right' ? (ind === side ? F.LC_LATE : F.LC_CONTRARY) : F.LC_OMIT, '']];
    }
    case 'LANE_CHANGE_UNSAFE': return [[s('where') === 'behind' ? F.LC_BEHIND : F.LC_FRONTLAT, '']];
    case 'OVERTAKE_FORBIDDEN': {
      const r = s('reasons');
      return [[r.includes('línea continua') ? F.SOLID_OVT : r.includes('señal') ? F.OTHER_BAN : F.OVT_INTERSECTION, '']];
    }
    case 'OVERTAKE_ONCOMING': return [[lowVisibility(f) ? F.LOW_VIS : F.OVT_ONCOMING, '']];
    case 'OPPOSITE_LANE_INVASION': return [[lowVisibility(f) ? F.LOW_VIS : F.OPP_INVASION, '']];
    case 'TAILGATING': return [[F.TAIL, '']];
    case 'INDICATOR_MISSING': {
      const ind = s('indicator');
      const req = s('required');
      return [[ind === 'left' || ind === 'right' ? (ind === req ? F.IND_LATE : F.IND_CONTRARY) : F.IND_OMIT, conn]];
    }
    case 'BLOCKING_INTERSECTION': return [[F.BLOCKING, '']];
    case 'STOPPED_PROHIBITED': {
      const w = s('where');
      return [w === 'paso de peatones' ? [F.CROSSING_STOPPED, s('crossing')] : w === 'carril bus' || w === 'parada de autobús' ? [F.STOP_PROHIBITED_D, ''] : [F.STOP_PROHIBITED_L, '']];
    }
    case 'PARKED_PROHIBITED': return [[s('where') === 'carril de circulación' ? F.STOP_PROHIBITED_D : F.STOP_PROHIBITED_L, '']];
    case 'PARKING_POSITION': {
      const out: [string, string][] = [];
      if (n('headingDeg') > n('maxHeadingDeg')) out.push([F.PARK_OBLIQUE, '']);
      if (n('kerbGapM') > n('maxKerbGapM')) out.push([n('kerbGapM') > 0.9 ? F.PARK_GAP_E : F.PARK_GAP_D, '']);
      return out;
    }
    case 'RESERVED_LANE_USE': return [[F.RESERVED, '']];
    case 'PROHIBITED_ENTRY': return [[F.NO_ENTRY, '']];
    case 'PROHIBITED_TURN': return [[s('maneuver') === 'uturn' ? F.UTURN_BAN_L : F.OTHER_BAN, conn]];
    case 'MANDATORY_DIRECTION': return [[F.MANDATORY, conn]];
    case 'LANE_ARROW_VIOLATION': return [[F.ARROW, conn]];
    case 'CYCLIST_CLEARANCE': return [[n('gapM') < 1 && n('speedKmh') > 25 ? F.CYCLIST_E : F.CYCLIST_D, '']];
    default: {
      const never: never = e.type;
      throw new Error(`Evento del motor de reglas sin tratar en el evaluador: ${String(never)}`);
    }
  }
}

/** Eventos del motor de reglas, del tren motriz y de las colisiones. */
export function eventsDetector(): Detector {
  let lastPbStall = -Infinity;
  return {
    faults: EVENT_FAULTS,
    step(c) {
      const { f, th, raise } = c;
      const v = f.vehicle;
      for (const e of f.ruleEvents ?? []) {
        for (const [id, disc] of mapRuleEvent(e, f, th)) {
          const ev = toEvidence(e.evidence);
          raise(id, e.type, id === F.SPEED_L || id === F.SPEED_D || id === F.SPEED_E ? ev.map((x) => (x.kind === 'excessKmh' ? { ...x, threshold: `> ${id === F.SPEED_E ? th.speedEliminatoryAboveKmh : id === F.SPEED_D ? th.speedDeficientAboveKmh : th.speedLightAboveKmh}` } : x)) : ev, disc);
        }
      }
      for (const p of f.powertrainEvents ?? []) {
        if (p.type === 'ENGINE_STALL') {
          const base: Evidence[] = [{ kind: 'rpm', value: Math.round(v.rpm) }, { kind: 'gear', value: v.gear }, { kind: 'clutch', value: Math.round(v.clutch * 100) / 100 }, { kind: 'speedKmh', value: round1(v.speedKmh) }];
          if (v.parkingBrake) {
            const repeat = f.t - lastPbStall <= 20;
            lastPbStall = f.t;
            raise(repeat ? F.STALL_PB_REPEAT : F.STALL_PB, 'ENGINE_STALL', [...base, { kind: 'cause', value: 'freno de estacionamiento puesto' }]);
          } else if (v.brake > 0.1 && v.clutch < 0.5) raise(F.STALL_BRAKE, 'ENGINE_STALL', [...base, { kind: 'cause', value: 'frenar sin pisar el embrague' }]);
          else if (v.gear >= 3 && v.speedKmh < 15) raise(F.STALL_GEAR, 'ENGINE_STALL', [...base, { kind: 'cause', value: 'marcha inadecuada' }]);
          else raise(F.STALL_START, 'ENGINE_STALL', [...base, { kind: 'cause', value: 'arranque / coordinación embrague-acelerador' }]);
        } else if (p.type === 'ENGINE_START' && v.gear !== 0 && v.clutch < 0.5) {
          raise(F.START_IN_GEAR, 'ENGINE_START', [{ kind: 'gear', value: v.gear }, { kind: 'clutch', value: Math.round(v.clutch * 100) / 100 }]);
        }
      }
      for (const k of f.contacts ?? []) {
        const kmh = round1(k.speed * 3.6);
        if (k.kind !== 'pedestrian' && k.speed < th.minContactSpeed) continue;
        if (k.kind === 'curb') {
          const lon = (k.x - v.x) * Math.cos(v.psi) + (k.y - v.y) * Math.sin(v.psi);
          raise(lon < 0 ? F.CURB_REAR : F.CURB_FRONT, k.type, [{ kind: 'speedKmh', value: kmh }, { kind: 'contactLongitudinalM', value: round1(lon) }, { kind: 'wheel', value: lon < 0 ? 'trasera' : 'delantera' }], String(k.obstacleId));
        } else raise(F.CRASH, k.type, [{ kind: 'obstacle', value: k.kind }, { kind: 'speedKmh', value: kmh }], `${k.kind}:${k.obstacleId}`);
      }
    },
  };
}

export const HEURISTIC_FAULTS = [F.EVASIVE, F.LOSS, F.PB_DRIVING, F.PB_OSTENSIBLE] as const;

/** Heurísticos (B): maniobra evasiva ajena, pérdida de dominio y freno de estacionamiento puesto. */
export function heuristicsDetector(): Detector {
  let lossSince: number | null = null;
  let pbSince: number | null = null;
  let pbMeters = 0;
  return {
    faults: HEURISTIC_FAULTS,
    step(c) {
      const { f, th, raise } = c;
      const v = f.vehicle;
      const l = th.loss;
      const slip = v.slipAngle;
      if (slip !== undefined && Math.abs(slip) >= (l.slipDeg * Math.PI) / 180 && v.speedKmh > l.minSpeedKmh) {
        lossSince ??= f.t;
        if (f.t - lossSince >= l.holdSeconds) raise(F.LOSS, 'SAMPLE', [{ kind: 'slipAngleDeg', value: round1((Math.abs(slip) * 180) / Math.PI), threshold: `≥ ${l.slipDeg}` }, { kind: 'speedKmh', value: round1(v.speedKmh) }]);
      } else lossSince = null;

      const p = th.parkingBrake;
      if (v.parkingBrake && v.speedKmh > p.minSpeedKmh) {
        pbSince ??= f.t;
        pbMeters += c.v * c.dt;
        if (f.t - pbSince >= p.holdSeconds) {
          const ev: Evidence[] = [{ kind: 'speedKmh', value: round1(v.speedKmh), threshold: `> ${p.minSpeedKmh}` }, { kind: 'seconds', value: round1(f.t - pbSince), threshold: `≥ ${p.holdSeconds}` }, { kind: 'metres', value: round1(pbMeters) }];
          raise(pbMeters >= p.ostensibleM ? F.PB_OSTENSIBLE : F.PB_DRIVING, 'SAMPLE', ev);
        }
      } else {
        pbSince = null;
        pbMeters = 0;
      }

      const o = th.evasive;
      if (f.others !== undefined && v.speedKmh / 3.6 >= o.minPlayerSpeed) {
        for (const other of f.others) {
          if (other.accel > -o.decel || other.speed < o.minOtherSpeed) continue;
          const dist = Math.hypot(v.x - other.x, v.y - other.y);
          if (dist > o.maxDistanceM) continue;
          const bearing = Math.abs(wrapPi(Math.atan2(v.y - other.y, v.x - other.x) - other.psi));
          if (bearing > (o.coneDeg * Math.PI) / 180) continue;
          raise(F.EVASIVE, 'SAMPLE', [{ kind: 'other', value: other.id }, { kind: 'decelMs2', value: round1(-other.accel), threshold: `≥ ${o.decel}` }, { kind: 'distanceM', value: round1(dist), threshold: `< ${o.maxDistanceM}` }, { kind: 'bearingDeg', value: Math.round((bearing * 180) / Math.PI) }], other.id);
        }
      }
    },
  };
}

export type { Raise };
