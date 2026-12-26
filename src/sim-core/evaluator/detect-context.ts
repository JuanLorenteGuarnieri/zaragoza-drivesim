import { round1, wrapPi } from './detector.ts';
import type { Detector } from './detector.ts';
import { F } from './fault-ids.ts';
import type { EvaluationFrame } from './types.ts';

export const CONTEXT_FAULTS = [
  F.OBS_LATERAL, F.OBS_INTERSECTION, F.OBS_INCORP, F.INCORP_OMIT, F.INCORP_CONTRARY, F.INCORP_LATE, F.INCORP_NOEXT,
  F.IND_OMIT, F.IND_CONTRARY, F.IND_LATE, F.IND_EARLY, F.IND_NOTKEPT, F.IND_NOEXT,
  F.SLOW_D, F.SLOW_L, F.STOP_UNJUST_D, F.STOP_UNJUST_E, F.GREEN_WAIT_D, F.GREEN_WAIT_L,
  F.STOP_INTERSECTION_E, F.STOP_INTERSECTION_D, F.STOP_EARLY, F.REVERSE_D, F.REVERSE_L, F.DOOR_NOLOOK, F.DOOR_OBSTRUCT, F.LEAVE_BRAKE, F.LEAVE_GEAR, F.LEAVE_ENGINE, F.TURN_SPEED_L, F.TURN_SPEED_E,
] as const;

type Side = 'left' | 'right';

/**
 * Contexto de la maniobra: observación con la cabeza (C), incorporación a la circulación, señalización con intermitentes, conducción lenta,
 * paradas sin causa, reanudación ante el verde, marcha atrás, apertura de puerta y velocidad en giros. Todo con umbrales 🟡.
 */
export function contextDetector(): Detector {
  // mirada
  let lookSide: Side | null = null;
  let lookSince = 0;
  const glance = { left: -Infinity, right: -Infinity };
  // intermitente
  let indSide: Side | null = null;
  let indSince = 0;
  let indMovingS = 0;
  let prevInd: string | null | undefined;
  let prevConn: string | null = null;
  let turnReq: Side | null = null;
  let turnKept = true;
  let exitedAt: { t: number; side: Side } | null = null;
  // observación pendiente al activar el intermitente
  let pending: Array<{ side: Side; tOn: number; deadline: number; kind: 'lateral' | 'intersection' }> = [];
  // incorporación
  let movedOnce = false;
  let incorp: { t0: number; checked: boolean; extCheckAt: number; side: Side | null } | null = null;
  // adaptación
  let slowSince: number | null = null;
  // marcha atrás y puerta
  let reverseM = 0;
  let forwardM = 0;
  let prevDoor = false;
  const connSpeedDone = new Set<string>();
  let wasLongStop = false;
  let lastRingT = -Infinity;
  let greenStopSince: number | null = null;

  const behind = (f: EvaluationFrame, maxM: number): boolean =>
    (f.others ?? []).some((o) => Math.hypot(o.x - f.vehicle.x, o.y - f.vehicle.y) < maxM && Math.abs(wrapPi(Math.atan2(o.y - f.vehicle.y, o.x - f.vehicle.x) - f.vehicle.psi)) > 2.2);
  const ahead = (f: EvaluationFrame, maxM: number): boolean =>
    (f.others ?? []).some((o) => Math.hypot(o.x - f.vehicle.x, o.y - f.vehicle.y) < maxM && Math.abs(wrapPi(Math.atan2(o.y - f.vehicle.y, o.x - f.vehicle.x) - f.vehicle.psi)) < 0.5);

  return {
    faults: CONTEXT_FAULTS,
    step(c) {
      const { f, th, raise, dt } = c;
      const v = f.vehicle;
      const r = f.road;
      const ob = th.observation;
      const sg = th.signal;
      const mv = th.maneuver;
      const ad = th.adaptation;
      const kmh = v.speedKmh;
      if (kmh > 3) movedOnce = true;

      // ---------------- mirada
      if (f.lookYawDeg !== undefined) {
        const side: Side | null = f.lookYawDeg >= ob.glanceMinDeg ? 'left' : f.lookYawDeg <= -ob.glanceMinDeg ? 'right' : null;
        if (side === null) lookSide = null;
        else {
          if (lookSide !== side) {
            lookSide = side;
            lookSince = f.t;
          }
          if (f.t - lookSince >= ob.glanceDwellSeconds) glance[side] = f.t;
        }
      } else pending = [];
      const hasLook = f.lookYawDeg !== undefined;

      // ---------------- intermitente
      const ind = v.indicator;
      const cur: Side | null = ind === 'left' || ind === 'right' ? ind : null;
      if (cur !== indSide) {
        indSide = cur;
        indSince = f.t;
        indMovingS = 0;
      }
      if (cur !== null && c.v > 0.5) indMovingS += dt; // la antelación «excesiva» solo cuenta el tiempo EN MARCHA (esperar en un semáforo con el intermitente puesto es normal)
      if (hasLook && cur !== null && prevInd !== cur) {
        const inter = r !== undefined && (r.connectionId !== null || (r.nextControlM !== null && r.nextControlM < ob.intersectionNextControlM));
        pending.push({ side: cur, tOn: f.t, deadline: f.t + ob.afterSeconds, kind: inter ? 'intersection' : 'lateral' });
      }
      prevInd = ind;
      pending = pending.filter((p) => {
        if (f.t < p.deadline) return true;
        if (glance[p.side] < p.tOn - ob.beforeSeconds) {
          raise(p.kind === 'lateral' ? F.OBS_LATERAL : F.OBS_INTERSECTION, 'SAMPLE', [{ kind: 'side', value: p.side }, { kind: 'indicatorAtS', value: round1(p.tOn) }, { kind: 'lastGlanceAgeS', value: Number.isFinite(glance[p.side]) ? round1(p.tOn - glance[p.side]) : 'ninguna' }, { kind: 'windowS', value: `${ob.beforeSeconds} antes + ${ob.afterSeconds} después` }], p.side);
        }
        return false;
      });

      // ---------------- giros: observación a la entrada, señalización y velocidad
      const conn = r?.connectionId ?? null;
      if (r?.onRing === true) lastRingT = f.t;
      const ring = f.t - lastRingT < 3; // dentro de una glorieta o recién salido de ella: la señalización de giro se rige por otras reglas
      const entering = r !== undefined && conn !== null && prevConn === null;
      if (entering && r !== undefined && !ring && (r.maneuver === 'left' || r.maneuver === 'right')) {
        const m = r.maneuver;
        if (hasLook && glance[m] < f.t - ob.turnLookbackSeconds) raise(F.OBS_INTERSECTION, 'SAMPLE', [{ kind: 'side', value: m }, { kind: 'maneuver', value: m }, { kind: 'lastGlanceAgeS', value: Number.isFinite(glance[m]) ? round1(f.t - glance[m]) : 'ninguna' }, { kind: 'windowS', value: ob.turnLookbackSeconds }], m);
        if (ind !== undefined) {
          turnReq = m;
          turnKept = true;
          const lead = f.t - indSince;
          if (cur === null) raise(F.IND_OMIT, 'SAMPLE', [{ kind: 'required', value: m }, { kind: 'indicator', value: 'off' }], conn ?? '');
          else if (cur !== m) raise(F.IND_CONTRARY, 'SAMPLE', [{ kind: 'required', value: m }, { kind: 'indicator', value: cur }], conn ?? '');
          else if (lead < sg.minLeadS) raise(F.IND_LATE, 'SAMPLE', [{ kind: 'leadS', value: round1(lead), threshold: `≥ ${sg.minLeadS}` }], conn ?? '');
          else if (indMovingS > sg.maxLeadS) raise(F.IND_EARLY, 'SAMPLE', [{ kind: 'leadS', value: round1(indMovingS), threshold: `≤ ${sg.maxLeadS} en marcha` }], conn ?? '');
        }
      }
      if (conn !== null && r !== undefined && turnReq !== null) {
        if (cur === null && turnKept && ind !== undefined) {
          turnKept = false;
          raise(F.IND_NOTKEPT, 'SAMPLE', [{ kind: 'required', value: turnReq }, { kind: 'indicator', value: 'off antes de terminar el giro' }], conn);
        }
        if (!connSpeedDone.has(conn) && (r.maneuver === 'left' || r.maneuver === 'right')) {
          if (kmh > mv.turnEliminatoryKmh) {
            connSpeedDone.add(conn);
            raise(F.TURN_SPEED_E, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh), threshold: `> ${mv.turnEliminatoryKmh}` }, { kind: 'maneuver', value: r.maneuver }], conn);
          } else if (kmh > mv.turnLightKmh) raise(F.TURN_SPEED_L, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh), threshold: `> ${mv.turnLightKmh}` }, { kind: 'maneuver', value: r.maneuver }], conn);
        }
      }
      if (prevConn !== null && conn === null && turnReq !== null && !ring) {
        exitedAt = { t: f.t, side: turnReq };
        turnReq = null;
      }
      if (exitedAt !== null && f.t - exitedAt.t >= sg.extinguishS) {
        if (cur === exitedAt.side && conn === null) raise(F.IND_NOEXT, 'SAMPLE', [{ kind: 'side', value: exitedAt.side }, { kind: 'secondsAfterManeuver', value: round1(f.t - exitedAt.t), threshold: `≥ ${sg.extinguishS}` }]);
        exitedAt = null;
      }
      prevConn = conn;

      // ---------------- incorporación a la circulación (arranque tras una parada que no es un control)
      const atControl = r !== undefined && ((r.nextControlM !== null && r.nextControlM < 12) || r.signal === 'red' || r.signal === 'amber' || r.connectionId !== null);
      if (incorp === null && c.stoppedFor === 0 && c.v > 0.8 && wasLongStop && !atControl && r !== undefined) {
        incorp = { t0: f.t, checked: false, extCheckAt: f.t + 8, side: cur };
        if (ind !== undefined) {
          const lead = f.t - indSince;
          if (cur === null) raise(F.INCORP_OMIT, 'SAMPLE', [{ kind: 'indicator', value: 'off' }]);
          else if (cur === 'right') raise(F.INCORP_CONTRARY, 'SAMPLE', [{ kind: 'indicator', value: cur }, { kind: 'required', value: 'left' }]);
          else if (lead < sg.incorporationLeadS) raise(F.INCORP_LATE, 'SAMPLE', [{ kind: 'leadS', value: round1(lead), threshold: `≥ ${sg.incorporationLeadS}` }]);
        }
        if (hasLook && glance.left < f.t - ob.beforeSeconds) raise(F.OBS_INCORP, 'SAMPLE', [{ kind: 'side', value: 'left' }, { kind: 'lastGlanceAgeS', value: Number.isFinite(glance.left) ? round1(f.t - glance.left) : 'ninguna' }, { kind: 'windowS', value: ob.beforeSeconds }]);
      }
      if (incorp !== null && f.t >= incorp.extCheckAt) {
        if (cur !== null && ind !== undefined) raise(F.INCORP_NOEXT, 'SAMPLE', [{ kind: 'side', value: cur }, { kind: 'secondsAfterStart', value: round1(f.t - incorp.t0), threshold: '≥ 8' }]);
        incorp = null;
      }
      wasLongStop = c.stoppedFor >= 3 || (wasLongStop && c.v <= 0.8);

      // ---------------- adaptación: conducción lenta, paradas sin causa, reanudación
      const justified = conn !== null || (r !== undefined && ((r.nextControlM !== null && r.nextControlM < 45) || r.signal === 'red' || r.signal === 'amber')) || ahead(f, ad.justifiedAheadM);
      if (r !== undefined && kmh > 3 && kmh < ad.slowShare * r.limitKmh && !justified) {
        slowSince ??= f.t;
        if (f.t - slowSince >= ad.slowHoldS) raise(behind(f, ad.behindM) ? F.SLOW_D : F.SLOW_L, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh) }, { kind: 'limitKmh', value: r.limitKmh }, { kind: 'seconds', value: round1(f.t - slowSince), threshold: `≥ ${ad.slowHoldS}` }]);
      } else slowSince = null;
      if (r !== undefined && movedOnce && c.stoppedFor >= ad.stopHoldS && v.running && !justified) raise(behind(f, ad.behindStopM) ? F.STOP_UNJUST_E : F.STOP_UNJUST_D, 'SAMPLE', [{ kind: 'stoppedSeconds', value: round1(c.stoppedFor), threshold: `≥ ${ad.stopHoldS}` }]);
      // el tiempo se cuenta desde que el semáforo se pone en verde con el coche parado (no desde que se paró, que pudo ser en rojo)
      if (r !== undefined && r.signal === 'green' && r.nextControlM !== null && r.nextControlM < 10 && c.stoppedFor > 0) {
        greenStopSince ??= f.t;
        if (f.t - greenStopSince >= ad.greenWaitS) raise(behind(f, ad.behindStopM) ? F.GREEN_WAIT_D : F.GREEN_WAIT_L, 'SAMPLE', [{ kind: 'greenSeconds', value: round1(f.t - greenStopSince), threshold: `≥ ${ad.greenWaitS}` }, { kind: 'signal', value: 'verde' }]);
      } else greenStopSince = null;

      // ---------------- paradas dentro del cruce y antes de la línea en un STOP / ceda
      if (r !== undefined && conn !== null && movedOnce && c.stoppedFor >= 3 && r.signal !== 'red') raise(behind(f, ad.behindStopM) ? F.STOP_INTERSECTION_E : F.STOP_INTERSECTION_D, 'SAMPLE', [{ kind: 'stoppedSeconds', value: round1(c.stoppedFor), threshold: '≥ 3' }, { kind: 'connection', value: conn }], conn);
      if (r !== undefined && conn === null && (r.control === 'stop' || r.control === 'yield') && r.nextControlM !== null && r.nextControlM > 6 && r.nextControlM < 25 && c.stoppedFor >= 1.5 && movedOnce) raise(F.STOP_EARLY, 'SAMPLE', [{ kind: 'distanceToLineM', value: round1(r.nextControlM), threshold: '> 6' }, { kind: 'control', value: r.control }]);

      // ---------------- marcha atrás larga
      if (v.longSpeed !== undefined) {
        if (v.longSpeed < -0.3) {
          reverseM += -v.longSpeed * dt;
          forwardM = 0;
          if (reverseM > mv.reverseM) raise(behind(f, ad.behindStopM) ? F.REVERSE_D : F.REVERSE_L, 'SAMPLE', [{ kind: 'reverseM', value: round1(reverseM), threshold: `> ${mv.reverseM}` }]);
        } else if (v.longSpeed > 0.3) {
          forwardM += v.longSpeed * dt;
          if (forwardM > 5) reverseM = 0;
        }
      }

      // ---------------- puerta: al abrirla parado se comprueban freno, marcha, motor y observación
      const door = f.installation?.doorOpen ?? false;
      if (door && !prevDoor && kmh < 1) {
        const ev = (what: string) => [{ kind: 'puerta', value: what }];
        if (!v.parkingBrake) raise(F.LEAVE_BRAKE, 'SAMPLE', ev('abierta sin freno de estacionamiento'));
        if (v.gear === 0) raise(F.LEAVE_GEAR, 'SAMPLE', ev('abierta con punto muerto'));
        if (v.running) raise(F.LEAVE_ENGINE, 'SAMPLE', ev('abierta con el motor en marcha'));
        const passing = (f.others ?? []).some((o) => Math.hypot(o.x - v.x, o.y - v.y) < mv.doorBehindM + 2 && o.speed > 1);
        if (passing) raise(F.DOOR_OBSTRUCT, 'SAMPLE', [{ kind: 'puerta', value: 'abierta con un vehículo pasando' }]);
        else if (hasLook && glance.left < f.t - mv.doorLookbackS) raise(F.DOOR_NOLOOK, 'SAMPLE', [{ kind: 'lastGlanceAgeS', value: Number.isFinite(glance.left) ? round1(f.t - glance.left) : 'ninguna' }, { kind: 'windowS', value: mv.doorLookbackS }]);
      }
      prevDoor = door;
    },
  };
}
