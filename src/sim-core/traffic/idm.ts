import type { Rng } from './rng.ts';

/**
 * Modelo de seguimiento IDM (Intelligent Driver Model; Treiber et al.): a = a_max · [1 − (v/v0)^δ − (sStar/s)²],
 * con sStar = s0 + v·T + v·Δv / (2·√(a_max·b)). Parámetros de partida de `docs/modules/traffic-pedestrians.md` §2.1 (🟡 a calibrar).
 */
export interface IdmParams {
  /** Factor sobre el límite de la vía (heterogeneidad entre conductores). */
  readonly speedFactor: number;
  /** Tiempo de avance deseado (s). */
  readonly T: number;
  /** Distancia mínima parado (m). */
  readonly s0: number;
  /** Aceleración máxima (m/s²) y deceleración cómoda (m/s²). */
  readonly a: number;
  readonly b: number;
}

export const IDM_DELTA = 4;
/** Deceleración máxima física (frenada de emergencia, m/s²). */
export const MAX_BRAKE = 6.5;
/** Deceleración «cómoda» usada para decidir si se puede parar (m/s²). */
export const COMFORT_BRAKE = 3;

/** Conductor tipo con heterogeneidad. `speedFactor` ≤ 1,0 para no generar excesos de velocidad (RuleEngine avisa a partir de +5 km/h). */
export function sampleIdm(rng: Rng): IdmParams {
  return { speedFactor: rng.range(0.85, 1), T: rng.range(1.3, 1.7), s0: 2, a: rng.range(1.1, 1.5), b: rng.range(1.5, 2) };
}

/** Aceleración en vía libre. */
export function idmFree(p: IdmParams, v: number, v0: number): number {
  return p.a * (1 - Math.pow(v / Math.max(v0, 0.1), IDM_DELTA));
}

/** Aceleración con un obstáculo a `gap` m (parachoques a parachoques) que se mueve a `vLead`. `gap ≤ 0` → frenada máxima. */
export function idmAccel(p: IdmParams, v: number, v0: number, gap: number, vLead: number): number {
  if (gap <= 0.05) return -MAX_BRAKE;
  const dv = v - vLead;
  const sStar = p.s0 + Math.max(0, v * p.T + (v * dv) / (2 * Math.sqrt(p.a * p.b)));
  const a = idmFree(p, v, v0) - p.a * (sStar / gap) * (sStar / gap);
  return a < -MAX_BRAKE ? -MAX_BRAKE : a;
}

/** Distancia (m) para detenerse desde `v` con deceleración `decel` y un tiempo de reacción `reaction` (s). */
export function stoppingDistance(v: number, decel = COMFORT_BRAKE, reaction = 0.5): number {
  return v * reaction + (v * v) / (2 * decel);
}
