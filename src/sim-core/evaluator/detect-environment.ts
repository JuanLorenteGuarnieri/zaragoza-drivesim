import { round1 } from './detector.ts';
import type { Detector, DetectorCtx } from './detector.ts';
import { F } from './fault-ids.ts';

export const INSTALLATION_FAULTS = [F.MIRRORS, F.BELT_OFF, F.BELT_LOOSE, F.DOOR_START] as const;

/** Instalación en el vehículo (sección 2) y puerta (14.3): al iniciar la marcha. Se anota una vez por puesta en marcha. */
export function installationDetector(): Detector {
  let movingSince: number | null = null;
  return {
    faults: INSTALLATION_FAULTS,
    step(c) {
      const { f, raise } = c;
      const i = f.installation;
      if (i === undefined) return;
      const moving = f.vehicle.speedKmh > 3;
      if (!moving) {
        movingSince = null;
        return;
      }
      movingSince ??= f.t;
      const kmh = round1(f.vehicle.speedKmh);
      if (i.seatbelt === 'off') raise(F.BELT_OFF, 'SAMPLE', [{ kind: 'seatbelt', value: 'sin abrochar' }, { kind: 'speedKmh', value: kmh }]);
      else if (i.seatbelt === 'loose') raise(F.BELT_LOOSE, 'SAMPLE', [{ kind: 'seatbelt', value: 'mal ajustado' }, { kind: 'speedKmh', value: kmh }]);
      if (!i.mirrorsAdjusted) raise(F.MIRRORS, 'SAMPLE', [{ kind: 'mirrors', value: 'sin regular' }, { kind: 'speedKmh', value: kmh }]);
      if (i.doorOpen) raise(F.DOOR_START, 'SAMPLE', [{ kind: 'door', value: 'abierta o mal cerrada' }, { kind: 'speedKmh', value: kmh }]);
    },
  };
}

export const EQUIPMENT_FAULTS = [F.LIGHTS_E, F.POSITION, F.LOW_BEAM, F.DAZZLE, F.HIGH_URBAN, F.FOG_MISUSE, F.FOG_MISSING, F.HAZARD, F.WIPERS_L, F.WIPERS_E, F.HORN_MISUSE, F.DEMIST_L, F.DEMIST_E, F.WEATHER_SPEED] as const;

/**
 * Luces y accesorios según el entorno (secciones 12 y 14). Tiempo de gracia (`graceS`) antes de calificar la falta leve y, si sigue sin
 * corregirse `escalateS` después, eliminatoria por «desconocimiento del mando» (en el examen real es el examinador quien indica que lo active).
 */
export function equipmentDetector(): Detector {
  const since: Record<string, number | null> = { lights: null, wipers: null, demist: null, fog: null, fogOn: null, hazard: null, weather: null };
  let horn = false;
  const hold = (key: string, on: boolean, t: number): number => {
    if (!on) {
      since[key] = null;
      return 0;
    }
    since[key] ??= t;
    return t - (since[key] as number);
  };
  const pair = (c: DetectorCtx, key: string, on: boolean, light: string, heavy: string, what: string): void => {
    const e = c.th.equipment;
    const s = hold(key, on, c.f.t);
    if (s >= e.graceS) c.raise(light, 'SAMPLE', [{ kind: 'mando', value: what }, { kind: 'seconds', value: round1(s), threshold: `≥ ${e.graceS}` }]);
    if (s >= e.graceS + e.escalateS) c.raise(heavy, 'SAMPLE', [{ kind: 'mando', value: what }, { kind: 'seconds', value: round1(s), threshold: `≥ ${e.graceS + e.escalateS}` }]);
  };
  return {
    faults: EQUIPMENT_FAULTS,
    step(c) {
      const { f, th, raise } = c;
      const env = f.environment;
      const eq = f.equipment;
      const v = f.vehicle;
      const e = th.equipment;
      if (eq === undefined) return;
      const moving = v.speedKmh > 5;
      if (env !== undefined) {
        const needLights = (env.light === 'night' || env.tunnel === true) && moving;
        const s = hold('lights', needLights && (eq.lights === 'off' || eq.lights === 'position'), f.t);
        if (s >= e.graceS) raise(eq.lights === 'off' ? F.POSITION : F.LOW_BEAM, 'SAMPLE', [{ kind: 'alumbrado', value: eq.lights }, { kind: 'entorno', value: env.tunnel === true ? 'túnel' : 'noche' }, { kind: 'seconds', value: round1(s), threshold: `≥ ${e.graceS}` }]);
        if (s >= e.graceS + e.escalateS) raise(F.LIGHTS_E, 'SAMPLE', [{ kind: 'alumbrado', value: eq.lights }, { kind: 'seconds', value: round1(s), threshold: `≥ ${e.graceS + e.escalateS}` }]);
        pair(c, 'wipers', env.weather === 'rain' && moving && !eq.wipers, F.WIPERS_L, F.WIPERS_E, 'limpiaparabrisas');
        pair(c, 'demist', (env.weather === 'mist' || env.weather === 'sun') && moving && !(env.weather === 'mist' ? eq.demist : eq.visor), F.DEMIST_L, F.DEMIST_E, env.weather === 'mist' ? 'desempañado' : 'parasol');
        const fogNeeded = env.weather === 'fog' && moving;
        const sf = hold('fog', fogNeeded && !eq.fogLight, f.t);
        if (sf >= e.graceS) raise(F.FOG_MISSING, 'SAMPLE', [{ kind: 'antiniebla', value: 'apagada con niebla' }, { kind: 'seconds', value: round1(sf), threshold: `≥ ${e.graceS}` }]);
        const sm = hold('fogOn', eq.fogLight && env.weather !== 'fog' && moving, f.t);
        if (sm >= e.graceS) raise(F.FOG_MISUSE, 'SAMPLE', [{ kind: 'antiniebla', value: 'encendida sin niebla' }, { kind: 'seconds', value: round1(sm), threshold: `≥ ${e.graceS}` }]);
        const slow = hold('weather', (env.weather === 'rain' || env.weather === 'fog') && f.road !== undefined && v.speedKmh >= f.road.limitKmh - th.maneuver.rainMarginKmh, f.t);
        if (slow >= th.maneuver.weatherHoldS) raise(F.WEATHER_SPEED, 'SAMPLE', [{ kind: 'meteo', value: env.weather }, { kind: 'speedKmh', value: round1(v.speedKmh) }, { kind: 'limitKmh', value: f.road?.limitKmh ?? 0 }]);
      }
      // luces de carretera: deslumbramiento (E) y uso en poblado (L)
      if (eq.lights === 'high') {
        const oncoming = (f.others ?? []).find((o) => {
          const d = Math.hypot(o.x - v.x, o.y - v.y);
          const facing = Math.abs(Math.atan2(Math.sin(o.psi - v.psi - Math.PI), Math.cos(o.psi - v.psi - Math.PI)));
          const ahead = Math.abs(Math.atan2(Math.sin(Math.atan2(o.y - v.y, o.x - v.x) - v.psi), Math.cos(Math.atan2(o.y - v.y, o.x - v.x) - v.psi)));
          return d < e.dazzleM && facing < 0.5 && ahead < 0.5;
        });
        if (oncoming !== undefined) raise(F.DAZZLE, 'SAMPLE', [{ kind: 'other', value: oncoming.id }, { kind: 'alumbrado', value: 'carretera' }], oncoming.id);
        if (f.road !== undefined && f.road.limitKmh <= e.urbanLimitKmh && moving) raise(F.HIGH_URBAN, 'SAMPLE', [{ kind: 'alumbrado', value: 'carretera' }, { kind: 'limitKmh', value: f.road.limitKmh, threshold: `≤ ${e.urbanLimitKmh}` }]);
      }
      // emergencia en marcha
      const sh = hold('hazard', eq.hazard && v.speedKmh > e.hazardKmh, f.t);
      if (sh >= e.hazardHoldS) raise(F.HAZARD, 'SAMPLE', [{ kind: 'emergencia', value: 'encendidas en marcha' }, { kind: 'speedKmh', value: round1(v.speedKmh), threshold: `> ${e.hazardKmh}` }]);
      // claxon sin motivo: nadie cerca
      if (eq.horn && !horn) {
        const someone = (f.others ?? []).some((o) => Math.hypot(o.x - v.x, o.y - v.y) < 30) || (f.road?.connectionId ?? null) !== null;
        if (!someone) raise(F.HORN_MISUSE, 'SAMPLE', [{ kind: 'claxon', value: 'sin vehículos ni peatones cerca' }]);
      }
      horn = eq.horn;
    },
  };
}

export const EXAMINER_FAULTS = [F.CHECK_FAILED, F.INTERVENTION, F.IGNORED_INSTRUCTIONS, F.AGENT_E, F.AGENT_D, F.AGENT_L, F.LIGHTS_E, F.WIPERS_E, F.HORN_E, F.SAFETY_E, F.DEMIST_E] as const;

/** Eventos del examinador virtual y de los agentes (Fase 6): aquí solo se califican; la fuente llega después. */
export function examinerDetector(): Detector {
  let ignored = 0;
  const CONTROL: Record<string, string> = { lights: F.LIGHTS_E, wipers: F.WIPERS_E, horn: F.HORN_E, safety: F.SAFETY_E, visibility: F.DEMIST_E };
  return {
    faults: EXAMINER_FAULTS,
    eventDriven: true,
    step(c) {
      for (const x of c.f.examiner ?? []) {
        if (x.type === 'check-failed') c.raise(F.CHECK_FAILED, 'EXAMINER', [{ kind: 'evento', value: 'comprobación previa incorrecta' }]);
        else if (x.type === 'intervention') c.raise(F.INTERVENTION, 'EXAMINER', [{ kind: 'evento', value: 'intervención del examinador o del frenado de emergencia' }]);
        else if (x.type === 'instruction-ignored') {
          ignored++;
          if (ignored >= 3) c.raise(F.IGNORED_INSTRUCTIONS, 'EXAMINER', [{ kind: 'indicaciones ignoradas', value: ignored, threshold: '≥ 3' }], String(Math.floor(ignored / 3)));
        } else if (x.type === 'unknown-control') c.raise(CONTROL[x.control] as string, 'EXAMINER', [{ kind: 'desconocimiento del mando', value: x.control }]);
        else c.raise(x.response === 'ignored' ? F.AGENT_E : x.response === 'delayed-obstructing' ? F.AGENT_D : F.AGENT_L, 'EXAMINER', [{ kind: 'agente', value: x.response }]);
      }
    },
  };
}
