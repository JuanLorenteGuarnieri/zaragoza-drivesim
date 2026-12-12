import type { DriverControls } from '../sim-core/index.ts';

/** Acciones de teclado del banco de pruebas. Se usa `KeyboardEvent.code` (independiente de la distribución). */
export type KeyAction =
  | { readonly type: 'throttle' }
  | { readonly type: 'brake' }
  | { readonly type: 'clutch' }
  | { readonly type: 'starter' }
  | { readonly type: 'steerLeft' }
  | { readonly type: 'steerRight' }
  | { readonly type: 'parkingBrake' }
  | { readonly type: 'gear'; readonly gear: number }
  | { readonly type: 'gearUp' }
  | { readonly type: 'gearDown' };

const MAP: Readonly<Record<string, KeyAction>> = {
  ArrowUp: { type: 'throttle' },
  KeyW: { type: 'throttle' },
  ArrowDown: { type: 'brake' },
  ArrowLeft: { type: 'steerLeft' },
  KeyA: { type: 'steerLeft' },
  ArrowRight: { type: 'steerRight' },
  KeyD: { type: 'steerRight' },
  KeyS: { type: 'brake' },
  ShiftLeft: { type: 'clutch' },
  ShiftRight: { type: 'clutch' },
  KeyC: { type: 'clutch' },
  Enter: { type: 'starter' },
  NumpadEnter: { type: 'starter' },
  KeyI: { type: 'starter' },
  Space: { type: 'parkingBrake' },
  KeyE: { type: 'gearUp' },
  KeyQ: { type: 'gearDown' },
  KeyN: { type: 'gear', gear: 0 },
  Digit0: { type: 'gear', gear: 0 },
  Numpad0: { type: 'gear', gear: 0 },
  KeyR: { type: 'gear', gear: -1 },
  Digit1: { type: 'gear', gear: 1 },
  Digit2: { type: 'gear', gear: 2 },
  Digit3: { type: 'gear', gear: 3 },
  Digit4: { type: 'gear', gear: 4 },
  Digit5: { type: 'gear', gear: 5 },
  Numpad1: { type: 'gear', gear: 1 },
  Numpad2: { type: 'gear', gear: 2 },
  Numpad3: { type: 'gear', gear: 3 },
  Numpad4: { type: 'gear', gear: 4 },
  Numpad5: { type: 'gear', gear: 5 },
};

export function actionForCode(code: string): KeyAction | null {
  return MAP[code] ?? null;
}

export interface AnalogOverrides {
  readonly throttle: number | null;
  readonly brake: number | null;
  readonly clutch: number | null;
  /** −1..1, positivo = izquierda. Opcional para no romper a quien no lo use. */
  readonly steer?: number | null;
}

export const NO_ANALOG: AnalogOverrides = { throttle: null, brake: null, clutch: null, steer: null };

/** Controles mantenidos (pedales y arranque) a partir de las teclas pulsadas y los deslizadores. */
export function controlsFromHeldKeys(held: ReadonlySet<string>, analog: AnalogOverrides): DriverControls {
  const has = (type: KeyAction['type']): boolean => {
    for (const code of held) if (actionForCode(code)?.type === type) return true;
    return false;
  };
  return {
    throttleKey: has('throttle'),
    brakeKey: has('brake'),
    clutchKey: has('clutch'),
    throttleAnalog: analog.throttle,
    brakeAnalog: analog.brake,
    clutchAnalog: analog.clutch,
    starter: has('starter'),
    steerLeftKey: has('steerLeft'),
    steerRightKey: has('steerRight'),
    steerAnalog: analog.steer ?? null,
  };
}

/** Texto de ayuda para la interfaz. */
export const KEY_HELP: ReadonlyArray<readonly [keys: string, what: string]> = [
  ['↑ / W', 'Acelerador'],
  ['↓ / S', 'Freno (con ABS)'],
  ['← → / A D', 'Dirección (menos giro a más velocidad)'],
  ['Shift izq. / C', 'Embrague (al soltar, sube al ritmo configurado)'],
  ['1–5, N, R', 'Marchas, punto muerto, marcha atrás'],
  ['E / Q', 'Subir / bajar marcha (secuencial)'],
  ['Intro / I', 'Arranque (mantener, en punto muerto o con embrague pisado)'],
  ['Espacio', 'Freno de mano (alterna)'],
];
