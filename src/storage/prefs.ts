/** Preferencias pequeñas en LocalStorage (`zgz:prefs`). Con `storage` inyectable y a prueba de entornos sin LocalStorage (modo privado, SSR). */
export interface Prefs {
  readonly speech: boolean;
  /** 0..1 */
  readonly volume: number;
  /** 0.5..2 */
  readonly speechRate: number;
  readonly showTextInstructions: boolean;
  readonly lastRoute: string;
}

export const PREFS_KEY = 'zgz:prefs';
export const DEFAULT_PREFS: Prefs = { speech: true, volume: 1, speechRate: 1, showTextInstructions: true, lastRoute: 'grid-a' };

export interface KeyValueStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const clamp = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);

export function sanitizePrefs(x: unknown): Prefs {
  const o = typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {};
  return {
    speech: typeof o['speech'] === 'boolean' ? o['speech'] : DEFAULT_PREFS.speech,
    volume: clamp(o['volume'], 0, 1, DEFAULT_PREFS.volume),
    speechRate: clamp(o['speechRate'], 0.5, 2, DEFAULT_PREFS.speechRate),
    showTextInstructions: typeof o['showTextInstructions'] === 'boolean' ? o['showTextInstructions'] : DEFAULT_PREFS.showTextInstructions,
    lastRoute: typeof o['lastRoute'] === 'string' && /^[a-z0-9-]{1,40}$/.test(o['lastRoute']) ? o['lastRoute'] : DEFAULT_PREFS.lastRoute,
  };
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadPrefs(storage: KeyValueStorage | null = defaultStorage()): Prefs {
  try {
    const raw = storage?.getItem(PREFS_KEY);
    return raw === null || raw === undefined ? DEFAULT_PREFS : sanitizePrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Guarda y devuelve las preferencias saneadas; `false` si no se pudo guardar (cuota, modo privado). */
export function savePrefs(p: Partial<Prefs>, storage: KeyValueStorage | null = defaultStorage()): { prefs: Prefs; saved: boolean } {
  const prefs = sanitizePrefs({ ...loadPrefs(storage), ...p });
  try {
    if (storage === null) return { prefs, saved: false };
    storage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return { prefs, saved: true };
  } catch {
    return { prefs, saved: false };
  }
}
