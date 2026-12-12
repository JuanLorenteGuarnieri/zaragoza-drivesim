/**
 * Reloj de paso fijo con acumulador (ADR-0004). La simulación avanza en pasos de `stepSeconds`
 * independientemente de los fps; `alpha` permite interpolar el render entre dos estados.
 */
export class FixedStepClock {
  readonly stepSeconds: number;
  readonly maxStepsPerFrame: number;
  private accumulator = 0;
  /** Segundos de simulación descartados por superar `maxStepsPerFrame` (espiral de la muerte). */
  droppedSeconds = 0;

  constructor(stepSeconds: number, maxStepsPerFrame = 8) {
    if (!(stepSeconds > 0)) throw new Error('stepSeconds debe ser > 0');
    this.stepSeconds = stepSeconds;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  /** Registra un fotograma de `frameSeconds` y devuelve cuántos pasos fijos hay que ejecutar. */
  advance(frameSeconds: number): number {
    // NaN, negativos o infinitos no deben envenenar el acumulador; el tope cubre pestaña en segundo plano, depuración, etc.
    const frame = Number.isFinite(frameSeconds) ? Math.min(Math.max(frameSeconds, 0), 0.25) : 0;
    this.accumulator += frame;
    let steps = 0;
    while (this.accumulator >= this.stepSeconds - 1e-12 && steps < this.maxStepsPerFrame) {
      this.accumulator -= this.stepSeconds;
      steps++;
    }
    if (this.accumulator >= this.stepSeconds) {
      this.droppedSeconds += this.accumulator;
      this.accumulator = 0;
    }
    if (this.accumulator < 0) this.accumulator = 0;
    return steps;
  }

  /** Fracción (0..1) del paso siguiente ya consumida, para interpolar el render. */
  get alpha(): number {
    return this.accumulator / this.stepSeconds;
  }

  reset(): void {
    this.accumulator = 0;
    this.droppedSeconds = 0;
  }
}
