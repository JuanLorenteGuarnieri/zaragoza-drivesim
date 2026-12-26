import { EVALUATOR_THRESHOLDS, round1 } from './detector.ts';
import type { Detector } from './detector.ts';
import { F } from './fault-ids.ts';

export const CONTROL_FAULTS = [
  F.CLUTCH_COAST, F.ABRUPT_BRAKE, F.ABRUPT_STOP_CONTROL, F.THROTTLE_JERK, F.WRONG_GEAR, F.NEUTRAL_BEFORE_STOP, F.ABRUPT_STEER, F.INEFFICIENT,
  F.CLUTCH_BEFORE_BRAKE, F.ROLLBACK, F.REV_IDLE, F.JERKY_START, F.GRIND, F.CLUTCH_TURN_D, F.CLUTCH_TURN_L, F.BRAKE_TURN_D, F.BRAKE_TURN_L, F.THROTTLE_SHIFT,
] as const;

/**
 * Manejo de mandos (sección 13): pedales, caja de cambios y dirección. Todo son HEURÍSTICOS (🟡) sobre el estado del coche; necesitan que el
 * integrador informe de acelerador, dirección, guiñada y velocidad con signo (si faltan, el detector correspondiente no se evalúa).
 */
export function controlsDetector(): Detector {
  let coastSince: number | null = null;
  const jerks: number[] = [];
  let prevThrottle = 0;
  let prevThrottleT = 0;
  let rpmSince: { high: number | null; low: number | null } = { high: null, low: null };
  let neutralSince: number | null = null;
  let prevSteer: number | null = null;
  let prevBrake = 0;
  let clutchPressedAt = -Infinity;
  let rollback = 0;
  let launchStart: number | null = null;
  let launchPeak = 0;
  let revSince: number | null = null;
  let turnClutchSince: number | null = null;
  let turnBrakeSince: number | null = null;
  let lastGear = 0;
  let lastGearChange = -Infinity;
  let movingSeconds = 0;
  let inefficientSeconds = 0;
  let wasStopped = true;

  return {
    faults: CONTROL_FAULTS,
    step(c) {
      const { f, th, raise, dt } = c;
      const v = f.vehicle;
      const k = th.controls;
      const kmh = v.speedKmh;
      const near = f.road?.nextControlM !== null && f.road?.nextControlM !== undefined && f.road.nextControlM < k.controlNearM;
      if (v.gear !== lastGear) {
        lastGear = v.gear;
        lastGearChange = f.t;
      }
      const shifting = f.t - lastGearChange < k.shiftWindowS || (f.shifts?.length ?? 0) > 0;

      // 13.1.2 · desembragar sin justificación (rodar con el embrague pisado)
      if (v.clutch > 0.8 && kmh > k.clutchCoastKmh && v.brake < 0.05 && (v.throttle ?? 0) < 0.05 && !shifting) {
        coastSince ??= f.t;
        if (f.t - coastSince >= k.clutchCoastSeconds) raise(F.CLUTCH_COAST, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh) }, { kind: 'seconds', value: round1(f.t - coastSince), threshold: `≥ ${k.clutchCoastSeconds}` }]);
      } else coastSince = null;

      // 13.1.3 / 7.5-L1 · frenada brusca (la causa es un control cercano → 7.5)
      if (v.brake > 0.6 && c.accel <= -k.abruptDecel && kmh + (c.accel * -dt * 3.6) >= k.abruptMinKmh) {
        const hazard = (f.others ?? []).some((o) => Math.hypot(o.x - v.x, o.y - v.y) < 25 && Math.abs(Math.atan2(o.y - v.y, o.x - v.x) - v.psi) < 0.5 && o.accel <= -k.abruptDecel / 2);
        if (!hazard) raise(near ? F.ABRUPT_STOP_CONTROL : F.ABRUPT_BRAKE, 'SAMPLE', [{ kind: 'decelMs2', value: round1(-c.accel), threshold: `≥ ${k.abruptDecel}` }, { kind: 'speedKmh', value: round1(kmh) }, ...(near ? [{ kind: 'nextControlM', value: round1(f.road?.nextControlM ?? 0) }] : [])]);
      }

      // 13.1.4 · acelerador sin progresividad: varios golpes bruscos seguidos
      if (v.throttle !== undefined) {
        if (Math.abs(v.throttle - prevThrottle) >= k.throttleJerk.delta && f.t - prevThrottleT <= k.throttleJerk.withinS) jerks.push(f.t);
        while (jerks.length > 0 && f.t - (jerks[0] as number) > k.throttleJerk.windowS) jerks.shift();
        if (jerks.length >= k.throttleJerk.count) raise(F.THROTTLE_JERK, 'SAMPLE', [{ kind: 'jerks', value: jerks.length, threshold: `≥ ${k.throttleJerk.count} en ${k.throttleJerk.windowS} s` }]);
        prevThrottle = v.throttle;
        prevThrottleT = f.t;
      }

      // 13.1.5 · marcha inadecuada (regimen muy alto o motor "arrastrando") y punto muerto antes de detenerse
      const high = v.rpm > k.highRpm && kmh > 5 && !shifting;
      const low = v.rpm < k.lowRpm && v.gear >= 2 && kmh > 10 && (v.throttle ?? 0) > 0.4 && !shifting;
      rpmSince = { high: high ? (rpmSince.high ?? f.t) : null, low: low ? (rpmSince.low ?? f.t) : null };
      if (rpmSince.high !== null && f.t - rpmSince.high >= k.rpmHoldS) raise(F.WRONG_GEAR, 'SAMPLE', [{ kind: 'rpm', value: Math.round(v.rpm), threshold: `> ${k.highRpm}` }, { kind: 'gear', value: v.gear }]);
      if (rpmSince.low !== null && f.t - rpmSince.low >= k.rpmHoldS) raise(F.WRONG_GEAR, 'SAMPLE', [{ kind: 'rpm', value: Math.round(v.rpm), threshold: `< ${k.lowRpm}` }, { kind: 'gear', value: v.gear }]);
      if (v.gear === 0 && kmh > k.neutralKmh && v.brake > 0.1) {
        neutralSince ??= f.t;
        if (f.t - neutralSince >= k.neutralHoldS) raise(F.NEUTRAL_BEFORE_STOP, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh), threshold: `> ${k.neutralKmh}` }]);
      } else neutralSince = null;

      // 13.1.7 · giro brusco del volante
      if (v.steer !== undefined) {
        if (prevSteer !== null && dt > 0 && kmh > k.steerMinKmh && Math.abs(v.steer - prevSteer) / dt > k.steerRate) raise(F.ABRUPT_STEER, 'SAMPLE', [{ kind: 'steerRatePerS', value: round1(Math.abs(v.steer - prevSteer) / dt), threshold: `> ${k.steerRate}` }, { kind: 'speedKmh', value: round1(kmh) }]);
        prevSteer = v.steer;
      }

      // 13.2.1 · embrague antes que el freno
      if (v.clutch > 0.5 && kmh >= k.clutchBeforeBrakeKmh) clutchPressedAt = clutchPressedAt === -Infinity ? f.t : clutchPressedAt;
      else if (v.clutch <= 0.5) clutchPressedAt = -Infinity;
      if (prevBrake < 0.05 && v.brake >= 0.1 && kmh >= k.clutchBeforeBrakeKmh && v.clutch > 0.5 && f.t - clutchPressedAt >= k.clutchLeadS && v.gear !== 0) raise(F.CLUTCH_BEFORE_BRAKE, 'SAMPLE', [{ kind: 'clutchLeadS', value: round1(f.t - clutchPressedAt), threshold: `≥ ${k.clutchLeadS}` }, { kind: 'speedKmh', value: round1(kmh) }]);
      prevBrake = v.brake;

      // 13.2.2 · dejar caer el coche hacia atrás (> 0,5 m) y arranque a saltos / aceleraciones en vacío
      if (v.longSpeed !== undefined) {
        if (v.longSpeed < -0.05 && v.gear >= 0) {
          rollback += -v.longSpeed * dt;
          if (rollback > k.rollbackM) raise(F.ROLLBACK, 'SAMPLE', [{ kind: 'rollbackM', value: round1(rollback * 10) / 10, threshold: `> ${k.rollbackM}` }]);
        } else if (v.longSpeed > 0.3) rollback = 0;
      }
      const stopped = kmh < 1;
      if (wasStopped && !stopped) {
        launchStart = f.t;
        launchPeak = 0;
      }
      wasStopped = stopped;
      if (launchStart !== null) {
        if (f.t - launchStart <= k.launchWindowS && kmh <= k.launchMaxKmh) {
          launchPeak = Math.max(launchPeak, Math.abs(c.accel));
          if (launchPeak >= k.launchAccel) raise(F.JERKY_START, 'SAMPLE', [{ kind: 'accelMs2', value: round1(launchPeak), threshold: `≥ ${k.launchAccel}` }]);
        } else launchStart = null;
      }
      if (v.rpm > k.revRpm && (v.gear === 0 || v.clutch > 0.8) && kmh < 5) {
        revSince ??= f.t;
        if (f.t - revSince >= k.revHoldS) raise(F.REV_IDLE, 'SAMPLE', [{ kind: 'rpm', value: Math.round(v.rpm), threshold: `> ${k.revRpm}` }]);
      } else revSince = null;

      // 13.2.3 · rascadas
      for (const s of f.shifts ?? []) if (s.kind !== 'ok') raise(F.GRIND, 'SHIFT', [{ kind: 'shift', value: `${s.from}→${s.to}` }, { kind: 'result', value: s.kind === 'grind' ? 'rascada' : 'no entra' }]);

      // 13.2.6 · acelerador pisado mientras se cambia de marcha
      if (shifting && v.clutch > 0.6 && (v.throttle ?? 0) > 0.3) raise(F.THROTTLE_SHIFT, 'SAMPLE', [{ kind: 'throttle', value: round1((v.throttle ?? 0) * 100) / 100 }, { kind: 'clutch', value: round1(v.clutch * 100) / 100 }]);

      // 13.2.4 / 13.2.5 · embrague o freno en curva
      const yaw = Math.abs(v.yawRate ?? 0);
      if (v.yawRate !== undefined && yaw > k.turnYawRate && v.clutch > 0.5 && kmh > k.clutchTurnKmh && !shifting) {
        turnClutchSince ??= f.t;
        if (f.t - turnClutchSince >= 0.5) raise(kmh > k.clutchTurnHardKmh ? F.CLUTCH_TURN_D : F.CLUTCH_TURN_L, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh) }, { kind: 'yawRate', value: round1(yaw * 100) / 100 }]);
      } else turnClutchSince = null;
      if (v.yawRate !== undefined && yaw > k.brakeTurnYawRate && v.brake > 0.35 && kmh > k.brakeTurnMinKmh && !near) {
        turnBrakeSince ??= f.t;
        if (f.t - turnBrakeSince >= 0.3) raise(kmh > k.brakeTurnHardKmh ? F.BRAKE_TURN_D : F.BRAKE_TURN_L, 'SAMPLE', [{ kind: 'speedKmh', value: round1(kmh) }, { kind: 'yawRate', value: round1(yaw * 100) / 100 }]);
      } else turnBrakeSince = null;

      // 13.1.8 · conducción eficiente (se anota una sola vez al final)
      if (kmh > 5) {
        movingSeconds += dt;
        if (v.rpm > k.efficientRpm || (v.gear >= 1 && v.gear <= 2 && kmh > 40)) inefficientSeconds += dt;
      }
    },
    finish(t, raise) {
      const k = EVALUATOR_THRESHOLDS.controls;
      if (movingSeconds >= 60 && inefficientSeconds / movingSeconds > k.efficientShare) raise(F.INEFFICIENT, 'FINISH', [{ kind: 'shareInefficient', value: Math.round((inefficientSeconds / movingSeconds) * 100) / 100, threshold: `> ${k.efficientShare}` }, { kind: 'movingSeconds', value: Math.round(movingSeconds) }]);
      void t;
    },
  };
}
