import type { Maneuver } from './types.ts';
import { SIGN_CODES } from './types.ts';

/**
 * Catálogo de señales COMO DATOS: qué efecto normativo tiene cada código. El motor de reglas lee este efecto, nunca el código, de modo que
 * si la reforma de 2025 (RD 465/2025) renumera una señal basta con editar esta tabla. 🟡 Los códigos son los del catálogo anterior y no se
 * han contrastado con el anexo I consolidado (ver `SIGN_CODES` en `types.ts`).
 */
export type SignEffect =
  | { readonly kind: 'speed-limit' }
  | { readonly kind: 'yield' }
  | { readonly kind: 'stop' }
  | { readonly kind: 'roundabout' }
  | { readonly kind: 'crossing-ahead' }
  | { readonly kind: 'zone30-start' }
  | { readonly kind: 'zone30-end' }
  /** Prohibido entrar en el carril donde está la señal. */
  | { readonly kind: 'no-entry' }
  /** Prohibido el movimiento indicado en la intersección a la que llega este carril. */
  | { readonly kind: 'no-turn'; readonly maneuver: Maneuver }
  | { readonly kind: 'no-overtaking' }
  /** `parking: false` = parada y estacionamiento prohibidos (R-307); `true` = solo estacionamiento (R-308). */
  | { readonly kind: 'no-stopping'; readonly parkingOnly: boolean }
  /** Dirección(es) obligatoria(s) en la intersección a la que llega este carril. */
  | { readonly kind: 'mandatory'; readonly maneuvers: readonly Maneuver[] }
  | { readonly kind: 'end-all' }
  | { readonly kind: 'end-speed-limit' }
  | { readonly kind: 'end-no-overtaking' };

export const SIGN_EFFECTS: Readonly<Record<string, SignEffect>> = {
  [SIGN_CODES.SPEED_LIMIT]: { kind: 'speed-limit' },
  [SIGN_CODES.YIELD]: { kind: 'yield' },
  [SIGN_CODES.STOP]: { kind: 'stop' },
  [SIGN_CODES.ROUNDABOUT]: { kind: 'roundabout' },
  [SIGN_CODES.PEDESTRIAN_CROSSING]: { kind: 'crossing-ahead' },
  [SIGN_CODES.ZONE_30_START]: { kind: 'zone30-start' },
  [SIGN_CODES.ZONE_30_END]: { kind: 'zone30-end' },
  [SIGN_CODES.NO_ENTRY_ALL]: { kind: 'no-entry' },
  [SIGN_CODES.NO_ENTRY]: { kind: 'no-entry' },
  [SIGN_CODES.NO_RIGHT_TURN]: { kind: 'no-turn', maneuver: 'right' },
  [SIGN_CODES.NO_LEFT_TURN]: { kind: 'no-turn', maneuver: 'left' },
  [SIGN_CODES.NO_U_TURN]: { kind: 'no-turn', maneuver: 'uturn' },
  [SIGN_CODES.NO_OVERTAKING]: { kind: 'no-overtaking' },
  [SIGN_CODES.NO_STOPPING]: { kind: 'no-stopping', parkingOnly: false },
  [SIGN_CODES.NO_PARKING]: { kind: 'no-stopping', parkingOnly: true },
  [SIGN_CODES.MANDATORY_RIGHT]: { kind: 'mandatory', maneuvers: ['right'] },
  [SIGN_CODES.MANDATORY_LEFT]: { kind: 'mandatory', maneuvers: ['left'] },
  [SIGN_CODES.MANDATORY_STRAIGHT]: { kind: 'mandatory', maneuvers: ['straight'] },
  [SIGN_CODES.END_ALL]: { kind: 'end-all' },
  [SIGN_CODES.END_SPEED_LIMIT]: { kind: 'end-speed-limit' },
  [SIGN_CODES.END_NO_OVERTAKING]: { kind: 'end-no-overtaking' },
};

export function signEffect(code: string): SignEffect | undefined {
  return SIGN_EFFECTS[code];
}
