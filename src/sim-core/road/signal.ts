import type { SignalPlanData } from './types.ts';

export type SignalColor = 'green' | 'amber' | 'red';

interface PlanTiming {
  readonly data: SignalPlanData;
  readonly cycle: number;
  /** Instante de inicio de cada fase dentro del ciclo. */
  readonly starts: readonly number[];
}

/**
 * Controladores de semáforos de TIEMPO FIJO (los planes reales de Zaragoza no se han localizado: G-12 en DATA_SOURCES.md; se sintetizan).
 * Cada plan es una secuencia de fases; en cada fase están en verde sus grupos y al final hay ámbar y todo-rojo. Un grupo que no está en
 * la fase en curso está en rojo. Puro y determinista: el estado depende solo del tiempo.
 */
export class SignalSystem {
  private readonly plans = new Map<string, PlanTiming>();
  private readonly planOf = new Map<string, PlanTiming>();

  constructor(plans: readonly SignalPlanData[]) {
    for (const p of plans) {
      if (p.phases.length === 0) throw new Error(`El plan ${p.id} no tiene fases`);
      const starts: number[] = [];
      let t = 0;
      for (const ph of p.phases) {
        starts.push(t);
        t += ph.duration;
      }
      const timing: PlanTiming = { data: p, cycle: t, starts };
      this.plans.set(p.id, timing);
      for (const ph of p.phases) for (const g of ph.green) this.planOf.set(g, timing);
    }
  }

  has(group: string): boolean {
    return this.planOf.has(group);
  }

  cycleSeconds(planId: string): number {
    return this.plans.get(planId)?.cycle ?? 0;
  }

  /** ¿Parpadea el grupo en ámbar intermitente? (plan con `mode: 'flashing-amber'`). Entonces `stateOf` devuelve `amber` y no hay cambio de fase. */
  isFlashing(group: string): boolean {
    return this.planOf.get(group)?.data.mode === 'flashing-amber';
  }

  /** Estado del grupo en el instante `t` (s). Un grupo desconocido figura en rojo (lo más prudente). */
  stateOf(group: string, t: number): SignalColor {
    const plan = this.planOf.get(group);
    if (plan === undefined) return 'red';
    if (plan.data.mode === 'flashing-amber') return 'amber';
    const { phase, tIn } = this.locate(plan, t);
    const ph = plan.data.phases[phase] as SignalPlanData['phases'][number];
    if (!ph.green.includes(group)) return 'red';
    const greenEnd = ph.duration - plan.data.amberSeconds - plan.data.allRedSeconds;
    if (tIn < greenEnd) return 'green';
    if (tIn < ph.duration - plan.data.allRedSeconds) return 'amber';
    return 'red';
  }

  /** Segundos hasta que el grupo cambie de color (para anticipar el ámbar). */
  timeToChange(group: string, t: number): number {
    const plan = this.planOf.get(group);
    if (plan === undefined) return Infinity;
    const now = this.stateOf(group, t);
    let dt = 0.05;
    for (let k = 0; k < Math.ceil(plan.cycle / 0.05) + 1; k++, dt += 0.05) if (this.stateOf(group, t + dt) !== now) return dt;
    return Infinity;
  }

  /** Fase en curso y tiempo dentro de ella. */
  private locate(plan: PlanTiming, t: number): { phase: number; tIn: number } {
    const tt = (((t + (plan.data.offset ?? 0)) % plan.cycle) + plan.cycle) % plan.cycle;
    let i = plan.starts.length - 1;
    while (i > 0 && (plan.starts[i] as number) > tt) i--;
    return { phase: i, tIn: tt - (plan.starts[i] as number) };
  }

  /** Índice de la fase en curso del plan (para depuración y para los paneles del laboratorio). */
  phaseOf(planId: string, t: number): number {
    const plan = this.plans.get(planId);
    return plan === undefined ? -1 : this.locate(plan, t).phase;
  }
}
