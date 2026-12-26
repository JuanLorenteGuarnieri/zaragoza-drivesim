#!/usr/bin/env node
/**
 * Mutaciones deliberadas del evaluador (Fase 5): rompe un detector cada vez y comprueba que las pruebas lo detectan.
 *
 *   npm run evaluator:mutate
 *
 * Restaura siempre el fichero original. Sale con código 1 si alguna mutación SOBREVIVE (las pruebas no la notan).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const EV = 'src/sim-core/evaluator/detect-events.ts';
const CTL = 'src/sim-core/evaluator/detect-controls.ts';
const CTX = 'src/sim-core/evaluator/detect-context.ts';
const ENV = 'src/sim-core/evaluator/detect-environment.ts';
const CORE = 'src/sim-core/evaluator/evaluator.ts';
const BA = 'src/sim-core/evaluator/baremo.ts';
const TB = 'src/sim-core/evaluator/dgt-2026-12.ts';
const M = [
  [EV, 'x > th.speedLightAboveKmh', 'x >= th.speedLightAboveKmh', 'exceso: «más de 10» pasa a «10 o más»'],
  [EV, 'x > th.speedDeficientAboveKmh', 'x >= th.speedDeficientAboveKmh', 'exceso: «más de 20» pasa a «20 o más»'],
  [EV, 'x > th.speedEliminatoryAboveKmh', 'x >= th.speedEliminatoryAboveKmh', 'exceso: «más de 30» pasa a «30 o más»'],
  [EV, 'lon < 0 ? F.CURB_REAR', 'lon > 0 ? F.CURB_REAR', 'bordillo: rueda trasera/delantera invertida'],
  [EV, 'k.speed < th.minContactSpeed', 'k.speed > th.minContactSpeed', 'colisión: umbral de roce invertido'],
  [EV, 'other.accel > -o.decel', 'other.accel < -o.decel', 'evasiva: frenada invertida'],
  [EV, 'bearing > (o.coneDeg * Math.PI) / 180', 'bearing < (o.coneDeg * Math.PI) / 180', 'evasiva: cono invertido'],
  [EV, 'Math.abs(slip) >= (l.slipDeg * Math.PI) / 180', 'Math.abs(slip) <= (l.slipDeg * Math.PI) / 180', 'pérdida de dominio: umbral invertido'],
  [EV, 'pbMeters >= p.ostensibleM ? F.PB_OSTENSIBLE : F.PB_DRIVING', 'pbMeters >= p.ostensibleM ? F.PB_DRIVING : F.PB_OSTENSIBLE', 'freno de mano: L/D invertidas'],
  [EV, "case 'RED_LIGHT': return [[F.RED, conn]];", "case 'RED_LIGHT': return [[F.AMBER, conn]];", 'semáforo rojo mapeado a ámbar'],
  [EV, "const repeat = f.t - lastPbStall <= 20;", "const repeat = f.t - lastPbStall > 20;", 'calados sucesivos con freno de mano invertidos'],
  [EV, "else if (v.gear >= 3 && v.speedKmh < 15)", "else if (v.gear >= 3 && v.speedKmh > 15)", 'calado por marcha inadecuada invertido'],
  [EV, "n('sameDirection') === 1 ? F.SOLID_SAME : F.SOLID_OPP", "n('sameDirection') === 1 ? F.SOLID_OPP : F.SOLID_SAME", 'línea continua: mismo sentido/contrario invertidos'],
  [EV, "n('gapM') < 1 && n('speedKmh') > 25 ? F.CYCLIST_E : F.CYCLIST_D", "n('gapM') < 1 && n('speedKmh') > 25 ? F.CYCLIST_D : F.CYCLIST_E", 'ciclista: E/D invertidas'],
  [CTL, 'v.clutch > 0.8 && kmh > k.clutchCoastKmh', 'v.clutch > 0.8 && kmh < k.clutchCoastKmh', 'embrague pisado rodando: velocidad invertida'],
  [CTL, 'c.accel <= -k.abruptDecel', 'c.accel >= -k.abruptDecel', 'frenada brusca invertida'],
  [CTL, "near ? F.ABRUPT_STOP_CONTROL : F.ABRUPT_BRAKE", "near ? F.ABRUPT_BRAKE : F.ABRUPT_STOP_CONTROL", 'frenada brusca: control cercano invertido'],
  [CTL, 'rollback > k.rollbackM', 'rollback < k.rollbackM', 'retroceso: umbral invertido'],
  [CTL, 'kmh > k.clutchTurnHardKmh ? F.CLUTCH_TURN_D : F.CLUTCH_TURN_L', 'kmh > k.clutchTurnHardKmh ? F.CLUTCH_TURN_L : F.CLUTCH_TURN_D', 'embrague en curva: D/L invertidas'],
  [CTL, 'kmh > k.brakeTurnHardKmh ? F.BRAKE_TURN_D : F.BRAKE_TURN_L', 'kmh > k.brakeTurnHardKmh ? F.BRAKE_TURN_L : F.BRAKE_TURN_D', 'freno en curva: D/L invertidas'],
  [CTL, "s.kind !== 'ok'", "s.kind === 'ok'", 'rascadas: resultado invertido'],
  [CTL, 'v.rpm > k.highRpm && kmh > 5', 'v.rpm < k.highRpm && kmh > 5', 'régimen alto invertido'],
  [CTX, 'glance[p.side] < p.tOn - ob.beforeSeconds', 'glance[p.side] < p.tOn + ob.beforeSeconds', 'observación: ventana previa invertida'],
  [CTX, "f.lookYawDeg >= ob.glanceMinDeg ? 'left' : f.lookYawDeg <= -ob.glanceMinDeg ? 'right' : null", "f.lookYawDeg >= ob.glanceMinDeg ? 'right' : f.lookYawDeg <= -ob.glanceMinDeg ? 'left' : null", 'observación: lados intercambiados'],
  [CTX, "else if (cur !== m) raise(F.IND_CONTRARY", "else if (cur === m) raise(F.IND_CONTRARY", 'intermitente contrario invertido'],
  [CTX, 'if (lead < sg.minLeadS)', 'if (lead > sg.minLeadS)', 'intermitente tardío invertido'],
  [CTX, 'else if (lead > sg.maxLeadS)', 'else if (lead < sg.maxLeadS)', 'intermitente con exceso de antelación invertido'],
  [CTX, 'kmh > mv.turnEliminatoryKmh', 'kmh < mv.turnEliminatoryKmh', 'velocidad en giro invertida'],
  [CTX, "behind(f, ad.behindM) ? F.SLOW_D : F.SLOW_L", "behind(f, ad.behindM) ? F.SLOW_L : F.SLOW_D", 'conducción lenta: obstaculiza invertido'],
  [CTX, "if (door && !prevDoor && kmh < 1)", "if (door && !prevDoor && kmh > 1)", 'puerta: solo detenido invertido'],
  [CTX, 'if (reverseM > mv.reverseM)', 'if (reverseM < mv.reverseM)', 'marcha atrás larga invertida'],
  [ENV, "i.seatbelt === 'off'", "i.seatbelt === 'ok'", 'cinturón invertido'],
  [ENV, 'since[key] ??= t;', 'since[key] = t;', 'accesorios: el temporizador se reinicia siempre'],
  [ENV, "if (s >= e.graceS + e.escalateS) c.raise(heavy", "if (s >= e.graceS + e.escalateS) c.raise(light", 'escalada a eliminatoria por accesorios rota'],
  [ENV, "ignored >= 3", "ignored >= 4", 'indicaciones ignoradas: umbral 3→4'],
  [CORE, 'f.t - open.lastSimTime <= rule.mergeSeconds', 'f.t - open.lastSimTime > rule.mergeSeconds', 'fusión de repeticiones invertida'],
  [CORE, 'ORDER[rule.severity] > ORDER[open.severity]', 'ORDER[rule.severity] < ORDER[open.severity]', 'escalada de gravedad invertida'],
  [BA, 'c.L >= b.light', 'c.L > b.light', 'baremo: 10 leves pasa a 11'],
  [BA, 'c.D >= b.deficientWithLight.deficient && c.L >= b.deficientWithLight.light', 'c.D >= b.deficientWithLight.deficient && c.L > b.deficientWithLight.light', 'baremo: 1 D + 5 L pasa a 6 L'],
  [BA, 'c.D >= b.deficient)', 'c.D > b.deficient)', 'baremo: 2 deficientes pasa a 3'],
];

let survived = 0;
for (const [file, from, to, name] of M) {
  const orig = readFileSync(file, 'utf8');
  if (!orig.includes(from)) {
    console.log(`ERROR  no se encuentra el fragmento: ${name}`);
    survived++;
    continue;
  }
  writeFileSync(file, orig.replace(from, to));
  try {
    const r = spawnSync('npx', ['vitest', 'run', 'src/sim-core/evaluator', 'src/report', '--reporter=dot'], { encoding: 'utf8' });
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${killed ? 'detectada ' : 'SOBREVIVE '} ${name}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(`\n${M.length - survived} de ${M.length} mutaciones detectadas`);
process.exitCode = survived === 0 ? 0 : 1;
