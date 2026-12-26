/**
 * MOBIL (Minimizing Overall Braking Induced by Lane changes; Kesting, Treiber, Helbing): decide un cambio de carril con
 * criterio de SEGURIDAD (el nuevo seguidor no debe frenar más de `bSafe`) y de INCENTIVO (ganancia propia más cortesía `p` por la de los vecinos),
 * con un sesgo a mantenerse a la derecha. Parámetros de partida de `docs/modules/traffic-pedestrians.md` §2.2 (🟡 a calibrar).
 */
export interface MobilParams {
  readonly politeness: number;
  /** Deceleración máxima admisible (m/s², > 0) para el nuevo seguidor y para uno mismo tras el cambio. */
  readonly bSafe: number;
  /** Ganancia mínima (m/s²) para cambiar. */
  readonly threshold: number;
  /** Sesgo (m/s²): se resta al incentivo de ir a la izquierda y se suma al de volver a la derecha. */
  readonly biasRight: number;
}

export const DEFAULT_MOBIL: MobilParams = { politeness: 0.2, bSafe: 3, threshold: 0.2, biasRight: 0.15 };

export interface MobilAccels {
  /** Aceleración propia antes y después del cambio. */
  readonly meOld: number;
  readonly meNew: number;
  /** Nuevo seguidor (en el carril de destino): antes y después de que yo me interponga. */
  readonly newFollowerOld: number;
  readonly newFollowerNew: number;
  /** Antiguo seguidor (en mi carril): antes y después de que yo me vaya. */
  readonly oldFollowerOld: number;
  readonly oldFollowerNew: number;
}

/** ¿Es seguro? Ni el nuevo seguidor ni uno mismo frenan más de `bSafe`. */
export function mobilSafe(p: MobilParams, a: Pick<MobilAccels, 'meNew' | 'newFollowerNew'>): boolean {
  return a.newFollowerNew >= -p.bSafe && a.meNew >= -p.bSafe;
}

/** Ganancia MOBIL (positiva = conviene). `toRight` aplica el sesgo a la derecha. */
export function mobilGain(p: MobilParams, a: MobilAccels, toRight: boolean): number {
  const others = a.newFollowerNew - a.newFollowerOld + (a.oldFollowerNew - a.oldFollowerOld);
  return a.meNew - a.meOld + p.politeness * others + (toRight ? p.biasRight : -p.biasRight);
}

export function mobilDecision(p: MobilParams, a: MobilAccels, toRight: boolean): boolean {
  return mobilSafe(p, a) && mobilGain(p, a, toRight) > p.threshold;
}
