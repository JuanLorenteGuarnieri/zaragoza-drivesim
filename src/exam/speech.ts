/** Voz del examinador (S-13). Siempre hay alternativa de texto (RN-06): si no hay voz, `available` es false y el texto se muestra igual. */
export interface SpeechOutput {
  readonly available: boolean;
  speak(text: string): void;
  cancel(): void;
  configure(p: { enabled: boolean; volume: number; rate: number }): void;
}

export class NullSpeech implements SpeechOutput {
  readonly available = false;
  speak(): void {}
  cancel(): void {}
  configure(): void {}
}

export interface VoiceLike { readonly lang: string; readonly name: string }
export interface UtteranceLike { text: string; lang: string; volume: number; rate: number; voice: VoiceLike | null }
export interface SynthLike {
  speak(u: UtteranceLike): void;
  cancel(): void;
  getVoices(): readonly VoiceLike[];
}

/** Prefiere `es-ES`, luego cualquier `es-*`, luego `es`; null si el sistema no tiene voz en español. */
export function pickSpanishVoice(voices: readonly VoiceLike[]): VoiceLike | null {
  const l = (v: VoiceLike): string => v.lang.replace('_', '-').toLowerCase();
  return voices.find((v) => l(v) === 'es-es') ?? voices.find((v) => l(v).startsWith('es-')) ?? voices.find((v) => l(v) === 'es') ?? null;
}

export class BrowserSpeech implements SpeechOutput {
  private enabled = true;
  private volume = 1;
  private rate = 1;
  constructor(private readonly synth: SynthLike, private readonly makeUtterance: (text: string) => UtteranceLike) {}

  get available(): boolean {
    return pickSpanishVoice(this.synth.getVoices()) !== null;
  }
  configure(p: { enabled: boolean; volume: number; rate: number }): void {
    this.enabled = p.enabled;
    this.volume = Math.min(1, Math.max(0, p.volume));
    this.rate = Math.min(2, Math.max(0.5, p.rate));
    if (!this.enabled) this.cancel();
  }
  speak(text: string): void {
    if (!this.enabled || this.volume === 0) return;
    const voice = pickSpanishVoice(this.synth.getVoices());
    if (voice === null) return;
    try {
      const u = this.makeUtterance(text);
      u.lang = voice.lang;
      u.voice = voice;
      u.volume = this.volume;
      u.rate = this.rate;
      this.synth.cancel();
      this.synth.speak(u);
    } catch { /* la voz es opcional */ }
  }
  cancel(): void {
    try { this.synth.cancel(); } catch { /* nada */ }
  }
}

/** Crea la voz del navegador si existe `speechSynthesis`; si no, una voz nula. */
export function createSpeech(win: { speechSynthesis?: unknown; SpeechSynthesisUtterance?: unknown } = globalThis as never): SpeechOutput {
  const synth = win.speechSynthesis as SynthLike | undefined;
  const Ctor = win.SpeechSynthesisUtterance as (new (text: string) => UtteranceLike) | undefined;
  if (synth === undefined || Ctor === undefined) return new NullSpeech();
  return new BrowserSpeech(synth, (t) => new Ctor(t));
}
