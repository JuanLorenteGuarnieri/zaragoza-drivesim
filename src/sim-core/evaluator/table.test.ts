import { describe, expect, it } from 'vitest';
import { DGT_2026_12 } from './dgt-2026-12.ts';
import { F } from './fault-ids.ts';
import { FAULT_TUPLES } from './fault-catalog.ts';
import { validateRuleTable } from './table.ts';
import type { DgtRule, RuleTable } from './types.ts';

const withRules = (rules: readonly DgtRule[]): RuleTable => ({ ...DGT_2026_12, rules });
const first = DGT_2026_12.rules[0] as DgtRule;
const { coverageNote: _omit, ...noNote } = first;
void _omit;
const byId = new Map(DGT_2026_12.rules.map((r) => [r.id, r]));

describe('tabla de criterios dgt-2026-12 (catálogo de la guía: 82 claves, 322 faltas)', () => {
  it('es válida', () => {
    const r = validateRuleTable(DGT_2026_12);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('contiene las 322 faltas de las 82 claves, con ids únicos y las claves ordenadas', () => {
    expect(DGT_2026_12.rules.length).toBe(322);
    expect(FAULT_TUPLES.length).toBe(322);
    expect(new Set(DGT_2026_12.rules.map((r) => r.examKey)).size).toBe(82);
    expect(new Set(DGT_2026_12.rules.map((r) => r.id)).size).toBe(322);
    const keys = DGT_2026_12.rules.map((r) => r.examKey);
    const sorted = [...keys].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    expect(keys).toEqual(sorted);
  });

  it('los recuentos por clave y gravedad coinciden con los del índice de la guía (muestra de claves contrastadas)', () => {
    const count = (k: string, s: string): number => DGT_2026_12.rules.filter((r) => r.examKey === k && r.severity === s).length;
    const expected: Record<string, [number, number, number]> = {
      '4.1': [3, 5, 1], '4.5': [5, 4, 3], '5.3': [5, 2, 0], '7.5': [5, 2, 2], '3.3': [3, 7, 1], '9.4': [4, 6, 11], '11.3': [6, 5, 3], '11.4': [6, 4, 5],
      '13.1.5': [1, 2, 4], '13.1.6': [0, 1, 2], '15.1.4': [1, 1, 0], '6.4.3': [5, 3, 1], '11.5.3': [4, 3, 1],
    };
    for (const [k, [e, d, l]] of Object.entries(expected)) expect([count(k, 'E'), count(k, 'D'), count(k, 'L')], k).toEqual([e, d, l]);
  });

  it('solo son «confirmed» las clasificaciones que coinciden con el documento oficial del proyecto (§3)', () => {
    const confirmed = DGT_2026_12.rules.filter((x) => x.status === 'confirmed').map((x) => `${x.examKey}:${x.severity}:${x.id}`).sort();
    expect(confirmed).toEqual(
      ['4.5:L:4.5-L1', '4.5:D:4.5-D1', '4.5:E:4.5-E3', '11.3:E:11.3-E1', '11.5.2:L:11.5.2-L1', '11.5.2:E:11.5.2-E1', '11.5.2:D:11.5.2-D1', '13.1.5:L:13.1.5-L4', '13.2.1:L:13.2.1-L2', '13.2.2:L:13.2.2-L1', '7.3:E:7.3-E1', '15.1.1:E:15.1.1-E1', '15.2:E:15.2-E1', '15.2:L:15.2-L1', '15.1.2:E:15.1.2-E1', '15.1.4:E:15.1.4-E1'].sort(),
    );
  });

  it('las faltas confirmadas dicen lo mismo en la guía: 4.5 (10/20/30), semáforo rojo, peatones, glorieta, accidente, bordillo', () => {
    const t = (id: string) => (byId.get(id) as DgtRule).title;
    expect(t(F.SPEED_L)).toMatch(/más de 10 km\/h y hasta 20/);
    expect(t(F.SPEED_D)).toMatch(/más de 20 km\/h y hasta 30/);
    expect(t(F.SPEED_E)).toMatch(/más de 30 km\/h/);
    expect(t(F.RED)).toMatch(/rojo/);
    expect(t(F.ROUNDABOUT_WRONG)).toMatch(/glorieta/);
    expect(t(F.CRASH)).toMatch(/Golpear/);
    expect(t(F.CURB_FRONT)).toMatch(/bordillo/);
    expect(t(F.CURB_REAR)).toMatch(/posterior/);
    expect(t(F.PED_E)).toMatch(/peatones o ciclistas/);
  });

  it('TODOS los ids de `F` existen y su descripción es la esperada (si se reordena el catálogo, falla)', () => {
    const EXPECT: Record<string, RegExp> = {
      [F.MIRRORS]: /espejos/, [F.BELT_OFF]: /cinturón/, [F.OBS_INCORP]: /observar/, [F.INCORP_OMIT]: /Omitir señal/, [F.INCORP_CONTRARY]: /al contrario/, [F.INCORP_LATE]: /sin la suficiente antelación/, [F.INCORP_NOEXT]: /No extinguir/,
      [F.OPP_INVASION]: /junto al eje/, [F.TAIL]: /próximo/, [F.CYCLIST_E]: /peligrosamente/, [F.CYCLIST_D]: /notablemente la separación lateral con peatones/, [F.SLOW_D]: /anormalmente reducida.*obstaculizando/, [F.SLOW_L]: /anormalmente reducida.*sin obstaculizar/,
      [F.STOP_UNJUST_E]: /Detenerse innecesariamente, obstaculizando/, [F.STOP_UNJUST_D]: /Detenerse innecesariamente \(sin/, [F.WEATHER_SPEED]: /No moderar la velocidad según/,
      [F.OBS_LATERAL]: /No observar el tráfico/, [F.LC_OMIT]: /Omitir señal/, [F.LC_CONTRARY]: /al contrario/, [F.LC_LATE]: /sin la suficiente antelación/, [F.LC_BEHIND]: /obstaculizando a vehículos que circulan por detrás/, [F.LC_FRONTLAT]: /separación frontolateral/,
      [F.OVT_INTERSECTION]: /intersecciones con vías ciclistas, pasos de peatones/, [F.OVT_ONCOMING]: /sentido contrario/, [F.OBS_INTERSECTION]: /No observar el tráfico/,
      [F.IND_OMIT]: /Omitir/, [F.IND_CONTRARY]: /al contrario/, [F.IND_LATE]: /sin la suficiente antelación/, [F.IND_EARLY]: /excesiva antelación/, [F.IND_NOTKEPT]: /No mantener/, [F.IND_NOEXT]: /No extinguir/,
      [F.TURN_SPEED_L]: /velocidad inadecuada/, [F.TURN_SPEED_E]: /velocidad inadecuada/, [F.BLOCKING]: /obstaculizando la circulación transversal/, [F.ABRUPT_STOP_CONTROL]: /súbitamente/,
      [F.UTURN_BAN_L]: /lugar prohibido/, [F.STOP_PROHIBITED_D]: /obstaculizando/, [F.STOP_PROHIBITED_L]: /sin obstaculizar/,
      [F.PARK_GAP_E]: /sobresale más de su mitad/, [F.PARK_GAP_D]: /menos de su mitad/, [F.DOOR_OBSTRUCT]: /Abrir la puerta.*obstaculizando/, [F.REVERSE_D]: /marcha atrás más de 15 m.*obstaculizando/, [F.REVERSE_L]: /marcha atrás más de 15 m.*sin obstaculizar/,
      [F.PARK_OBLIQUE]: /oblicuo/, [F.LEAVE_BRAKE]: /freno de estacionamiento/, [F.LEAVE_GEAR]: /relación de marcha/, [F.LEAVE_ENGINE]: /funcionamiento del motor/, [F.DOOR_NOLOOK]: /Abrir la puerta.*sin obstaculizar/,
      [F.AGENT_E]: /agentes/, [F.RED]: /rojo/, [F.AMBER]: /amarillo fijo/, [F.GREEN_WAIT_D]: /verde.*obstaculizando/, [F.GREEN_WAIT_L]: /verde.*sin obstaculizar/,
      [F.YIELD]: /CEDA EL PASO, STOP/, [F.NO_ENTRY]: /ENTRADA PROHIBIDA/, [F.MANDATORY]: /OBLIGACIÓN/, [F.OTHER_BAN]: /OTRAS SEÑALES DE PROHIBICIÓN/,
      [F.SOLID_OVT]: /por la izquierda de una o dos líneas/, [F.SOLID_OPP]: /Atravesar una o dos líneas/, [F.SOLID_SAME]: /mismo sentido/, [F.DASHED_L]: /discontinuas.*sin obstaculizar/,
      [F.STOP_LINE]: /línea transversal de detención/, [F.CROSSING_STOPPED]: /sobre un paso/, [F.RESERVED]: /carril reservado/, [F.ARROW]: /FLECHA DE SELECCIÓN/,
      [F.LIGHTS_E]: /sin el alumbrado/, [F.POSITION]: /posición/, [F.LOW_BEAM]: /cruce/, [F.DAZZLE]: /deslumbramiento/, [F.HIGH_URBAN]: /donde está prohibido/, [F.FOG_MISUSE]: /Utilizar la luz trasera/, [F.FOG_MISSING]: /No utilizar la luz antiniebla/, [F.HAZARD]: /emergencia/,
      [F.START_IN_GEAR]: /velocidad seleccionada/, [F.CLUTCH_COAST]: /desembragar sin justificación/, [F.ABRUPT_BRAKE]: /brusca/, [F.THROTTLE_JERK]: /acelerador/, [F.PB_OSTENSIBLE]: /No desactivar el freno de estacionamiento afectando/,
      [F.WRONG_GEAR]: /relación de marcha adecuada en función/, [F.NEUTRAL_BEFORE_STOP]: /punto muerto/, [F.STALL_GEAR]: /Calados del motor por no seleccionar/, [F.PB_DRIVING]: /No desactivar el freno de estacionamiento, aunque/,
      [F.STALL_PB_REPEAT]: /Calados sucesivos/, [F.STALL_PB]: /Calados del motor producidos puntualmente/, [F.ABRUPT_STEER]: /Giro brusco del volante/, [F.LANE_WANDER]: /Ligeras desviaciones/, [F.INEFFICIENT]: /conducción eficiente/,
      [F.CLUTCH_BEFORE_BRAKE]: /embrague antes que el freno/, [F.STALL_BRAKE]: /Calado/, [F.ROLLBACK]: /50 cm/, [F.STALL_START]: /Calado/, [F.REV_IDLE]: /Aceleraciones en vacío/, [F.JERKY_START]: /Arranque brusco/,
      [F.GRIND]: /Rascados/, [F.CLUTCH_TURN_D]: /Desembragar en curva/, [F.CLUTCH_TURN_L]: /Desembragar en curva/, [F.BRAKE_TURN_D]: /Frenar en curva/, [F.BRAKE_TURN_L]: /Frenar en curva/, [F.THROTTLE_SHIFT]: /acelerador mientras se cambia/,
      [F.WIPERS_E]: /limpiaparabrisas/, [F.WIPERS_L]: /limpia\/lavaparabrisas/, [F.HORN_E]: /señales acústicas/, [F.HORN_MISUSE]: /antirreglamentaria/, [F.SAFETY_E]: /seguridad/, [F.DOOR_START]: /puerta abierta/, [F.DEMIST_E]: /visibilidad/, [F.DEMIST_L]: /desempañado/,
      [F.CRASH]: /Golpear/, [F.EVASIVE]: /riesgo cierto/, [F.LOW_VIS]: /reducida visibilidad/, [F.LOSS]: /Perder el dominio/, [F.INTERVENTION]: /Ayudar al aspirante/, [F.CURB_FRONT]: /alguna de las ruedas/, [F.CURB_REAR]: /posterior/, [F.IGNORED_INSTRUCTIONS]: /indicaciones del examinador/, [F.CHECK_FAILED]: /estado general/,
    };
    for (const [id, re] of Object.entries(EXPECT)) {
      const r = byId.get(id);
      expect(r, `falta ${id}`).toBeDefined();
      expect((r as DgtRule).title, id).toMatch(re);
    }
    for (const id of Object.values(F)) expect(byId.has(id), `F contiene ${id}, que no está en el catálogo`).toBe(true);
  });

  it('cobertura: detectadas, dirigidas por eventos, no aplicables al B y sin soportar (con motivo)', () => {
    const c = { detected: 0, 'event-driven': 0, 'not-applicable': 0, unsupported: 0 };
    for (const r of DGT_2026_12.rules) {
      c[r.coverage]++;
      if (r.coverage === 'unsupported') expect(r.coverageNote ?? '', r.id).not.toBe('');
      if (r.coverage === 'not-applicable') expect(r.coverageNote ?? '', r.id).toMatch(/permiso B/);
    }
    expect(c).toEqual({ detected: 120, 'event-driven': 8, 'not-applicable': 26, unsupported: 168 });
  });

  it('huella del PDF oficial presente y transcripción parcial (falta cotejar el resto)', () => {
    expect(DGT_2026_12.source.transcription).toBe('partial');
    expect(DGT_2026_12.source.documentVersion).toMatch(/diciembre de 2026/);
    expect(DGT_2026_12.source.publisher).toMatch(/Dirección General de Tráfico/);
    expect(DGT_2026_12.source.sha256).toBe('d989b9824459c1975999edca5017a9948841c8c02d2ddc8bc04a7fc54ec60dba');
    expect(DGT_2026_12.source.url).toMatch(/dgt\.es/);
    expect(validateRuleTable(DGT_2026_12).warnings.some((w) => w.includes('S-12'))).toBe(false);
  });

  it('rechaza ids duplicados, el grupo 10, gravedades inválidas, estados y coberturas inválidos y faltas sin motivo', () => {
    expect(validateRuleTable(withRules([first, first])).errors.join('|')).toContain('id duplicado');
    expect(validateRuleTable(withRules([{ ...first, examKey: '10.1' }])).errors.join('|')).toContain('grupo 10');
    expect(validateRuleTable(withRules([{ ...first, severity: 'X' as never }])).errors.join('|')).toContain('gravedad inválida');
    expect(validateRuleTable(withRules([{ ...first, status: 'provisional' as never }])).errors.join('|')).toContain('estado inválido');
    expect(validateRuleTable(withRules([{ ...first, coverage: 'x' as never }])).errors.join('|')).toContain('cobertura inválida');
    expect(validateRuleTable(withRules([{ ...noNote, coverage: 'unsupported' }])).errors.join('|')).toContain('debe explicar');
    expect(validateRuleTable(withRules([{ ...first, coverage: 'detected', detector: 'none' }])).errors.join('|')).toContain('sin detector');
    expect(validateRuleTable(withRules([{ ...first, examKey: '4' }])).errors.join('|')).toContain('exacta');
    expect(validateRuleTable({ ...DGT_2026_12, rulesVersion: 'x' }).ok).toBe(false);
    expect(validateRuleTable({ ...DGT_2026_12, source: { ...DGT_2026_12.source, sha256: 'abc' } }).ok).toBe(false);
    expect(validateRuleTable({ ...DGT_2026_12, source: { ...DGT_2026_12.source, transcription: 'complete' } }).errors.join('|')).toContain('transcription');
  });

  it('el baremo y el tiempo mínimo son los del documento', () => {
    expect(DGT_2026_12.baremo).toEqual({ eliminatory: 1, deficient: 2, deficientWithLight: { deficient: 1, light: 5 }, light: 10 });
    expect(DGT_2026_12.minDrivingSeconds).toBe(1500);
  });
});
