/**
 * Gobernador de rendimiento (Fase 4, ADR-0014): escala de degradación del tráfico y los peatones. Mide el coste de cada paso con una media
 * móvil y, si supera el presupuesto de forma sostenida, baja de nivel (menos agentes, sin cambios de carril, menor radio de detalle); cuando hay
 * holgura sostenida, sube. Con histéresis y enfriamiento para no oscilar. El orden de renuncias sigue `PERFORMANCE.md`: primero lo menos visible.
 */
export interface DegradationLevel {
  readonly name: string;
  /** Fracción del objetivo de vehículos y de peatones que se mantiene. */
  readonly traffic: number;
  readonly pedestrians: number;
  /** ¿Se evalúan cambios de carril (MOBIL)? */
  readonly mobil: boolean;
  /** Radio (m) del nivel de detalle completo. */
  readonly lodNearM: number;
}

export const DEGRADATION_LEVELS: readonly DegradationLevel[] = [
  { name: 'completo', traffic: 1, pedestrians: 1, mobil: true, lodNearM: 150 },
  { name: 'peatones reducidos', traffic: 1, pedestrians: 0.7, mobil: true, lodNearM: 120 },
  { name: 'tráfico al 75 %', traffic: 0.75, pedestrians: 0.5, mobil: true, lodNearM: 100 },
  { name: 'tráfico al 50 %, sin cambios de carril', traffic: 0.5, pedestrians: 0.3, mobil: false, lodNearM: 80 },
  { name: 'mínimo', traffic: 0.25, pedestrians: 0.1, mobil: false, lodNearM: 60 },
];

export interface GovernorConfig {
  /** Presupuesto (ms) de coste por paso de tráfico + peatones. 🟡 S-08: ≤ 3 ms tráfico + ≤ 1 ms peatones. */
  readonly budgetMs: number;
  /** Pasos consecutivos por encima del presupuesto para bajar de nivel, y por debajo del 60 % para subir. */
  readonly downAfter: number;
  readonly upAfter: number;
  /** Pasos sin cambiar de nivel tras un cambio. */
  readonly cooldown: number;
  /** Peso de la media móvil exponencial. */
  readonly alpha: number;
}

export const DEFAULT_GOVERNOR: GovernorConfig = { budgetMs: 4, downAfter: 20, upAfter: 200, cooldown: 40, alpha: 0.1 };

export class PerformanceGovernor {
  readonly cfg: GovernorConfig;
  private idx = 0;
  private ema = 0;
  private seeded = false;
  private over = 0;
  private under = 0;
  private cool = 0;
  /** Cambios de nivel realizados (diagnóstico). */
  changes = 0;

  constructor(cfg: Partial<GovernorConfig> = {}) {
    this.cfg = { ...DEFAULT_GOVERNOR, ...cfg };
  }

  get level(): number {
    return this.idx;
  }

  get current(): DegradationLevel {
    return DEGRADATION_LEVELS[this.idx] as DegradationLevel;
  }

  get averageMs(): number {
    return this.ema;
  }

  /** Registra el coste (ms) de un paso. Devuelve true si ha cambiado de nivel. */
  record(costMs: number): boolean {
    if (!this.seeded) {
      this.ema = costMs;
      this.seeded = true;
    } else this.ema += this.cfg.alpha * (costMs - this.ema);
    if (this.cool > 0) {
      this.cool--;
      return false;
    }
    if (this.ema > this.cfg.budgetMs) {
      this.over++;
      this.under = 0;
    } else if (this.ema < this.cfg.budgetMs * 0.6) {
      this.under++;
      this.over = 0;
    } else {
      this.over = 0;
      this.under = 0;
    }
    if (this.over >= this.cfg.downAfter && this.idx < DEGRADATION_LEVELS.length - 1) return this.move(1);
    if (this.under >= this.cfg.upAfter && this.idx > 0) return this.move(-1);
    return false;
  }

  private move(d: number): boolean {
    this.idx += d;
    this.over = 0;
    this.under = 0;
    this.cool = this.cfg.cooldown;
    this.changes++;
    return true;
  }
}
