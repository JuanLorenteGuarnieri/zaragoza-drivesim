import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import './lab.css';
import { actionForCode, controlsFromHeldKeys, KEY_HELP, NO_ANALOG } from './keys.ts';
import type { AnalogOverrides } from './keys.ts';
import { LabSession } from './session.ts';
import type { HudSnapshot, LabSettings } from './session.ts';

const MAX_RPM = 7000;
const REDLINE = 6500;
const STALL_RPM = 500;
const SWEEP = 240; // grados del arco del cuentarrevoluciones

const DEFAULT_SETTINGS: LabSettings = { clutchReleaseSeconds: 1.5, requireClutchToShift: true, antiStall: false, gradePercent: 0 };

/** Punto del arco: 0° apunta arriba, sentido horario. */
function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}
const rpmToDeg = (rpm: number): number => -SWEEP / 2 + (Math.min(Math.max(rpm, 0), MAX_RPM) / MAX_RPM) * SWEEP;
function arcPoints(cx: number, cy: number, r: number, fromRpm: number, toRpm: number): string {
  const pts: string[] = [];
  const steps = Math.max(2, Math.ceil(((toRpm - fromRpm) / MAX_RPM) * 60));
  for (let k = 0; k <= steps; k++) {
    const p = polar(cx, cy, r, rpmToDeg(fromRpm + ((toRpm - fromRpm) * k) / steps));
    pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function Gauge({ rpm }: { rpm: number }) {
  const cx = 110;
  const cy = 105;
  const r = 78;
  const ticks = [0, 1, 2, 3, 4, 5, 6, 7];
  const needle = polar(cx, cy, r - 6, rpmToDeg(rpm));
  return (
    <svg className="gauge" viewBox="0 0 220 170" role="img" aria-label={`Cuentarrevoluciones: ${Math.round(rpm / 10) * 10} rpm`}>
      <polyline className="gauge-track" points={arcPoints(cx, cy, r, 0, MAX_RPM)} />
      <polyline className="gauge-stall" points={arcPoints(cx, cy, r, 0, STALL_RPM)} />
      <polyline className="gauge-red" points={arcPoints(cx, cy, r, REDLINE, MAX_RPM)} />
      {ticks.map((t) => {
        const p = polar(cx, cy, r - 16, rpmToDeg(t * 1000));
        return (
          <text key={t} className="gauge-text" x={p.x} y={p.y + 3}>
            {t}
          </text>
        );
      })}
      <line className="gauge-needle" x1={cx} y1={cy} x2={needle.x} y2={needle.y} />
      <circle cx={cx} cy={cy} r={5} fill="currentColor" />
      <text className="gauge-rpm" x={cx} y={150}>
        {Math.round(rpm / 10) * 10}
      </text>
      <text className="gauge-text" x={cx} y={163}>
        rpm ×1
      </text>
    </svg>
  );
}

interface PedalProps {
  label: string;
  value: number;
  assist?: number;
  bite?: { from: number; to: number };
  onAnalog: (value: number | null) => void;
}

function PedalBar({ label, value, assist = 0, bite, onAnalog }: PedalProps) {
  const dragging = useRef(false);
  const read = (e: FormEvent<HTMLInputElement>): number => e.currentTarget.valueAsNumber / 100;
  return (
    <div className="pedal">
      <div className="pedal-head">
        <span>{label}</span>
        <span className="lab-big">{Math.round(value * 100)} %</span>
      </div>
      <div className="pedal-track">
        <div className="pedal-fill" style={{ width: `${value * 100}%` }} />
        {assist > value && <div className="pedal-fill assist" style={{ width: `${assist * 100}%`, opacity: 0.45 }} />}
        {bite && <div className="pedal-bite" style={{ left: `${bite.from * 100}%`, width: `${(bite.to - bite.from) * 100}%` }} title="Zona de contacto: el embrague empieza a transmitir par" />}
        <input
          className="pedal-slider"
          type="range"
          min={0}
          max={100}
          step={1}
          defaultValue={0}
          aria-label={`${label} (arrastra para controlarlo con el ratón)`}
          onPointerDown={() => {
            dragging.current = true; // el valor llega con el primer evento `input` (no se usa el valor anterior del deslizador)
          }}
          onInput={(e) => {
            if (dragging.current) onAnalog(read(e));
          }}
          onPointerUp={() => {
            dragging.current = false;
            onAnalog(null);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            onAnalog(null);
          }}
        />
      </div>
      <div className="pedal-scale">
        <span>suelto</span>
        <span>pisado</span>
      </div>
    </div>
  );
}

function Badge({ children, tone }: { children: string; tone?: 'ok' | 'warn' | 'bad' }) {
  return <span className={`lab-badge ${tone ?? ''}`}>{children}</span>;
}

export default function LabPage() {
  const sessionRef = useRef<LabSession | null>(null);
  if (sessionRef.current === null) sessionRef.current = new LabSession();
  const heldRef = useRef<Set<string>>(new Set());
  const analogRef = useRef<AnalogOverrides>(NO_ANALOG);
  const settingsRef = useRef<LabSettings>(DEFAULT_SETTINGS);

  const [settings, setSettings] = useState<LabSettings>(DEFAULT_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(() => (sessionRef.current as LabSession).snapshot());
  const [report, setReport] = useState<string>('');
  const [feel, setFeel] = useState({ clutch: '', throttleBrake: '', overall: '', notes: '' });

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Teclado: pedales por teclas mantenidas; marchas y freno de mano por pulsación.
  useEffect(() => {
    const session = sessionRef.current as LabSession;
    const held = heldRef.current;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      const action = actionForCode(e.code);
      if (action === null) return;
      e.preventDefault();
      held.add(e.code);
      if (e.repeat) return;
      if (action.type === 'gear') session.requestGear(action.gear);
      else if (action.type === 'gearUp') session.shiftSequential(1);
      else if (action.type === 'gearDown') session.shiftSequential(-1);
      else if (action.type === 'parkingBrake') session.toggleParkingBrake();
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      held.delete(e.code);
    };
    const releaseAll = (): void => {
      held.clear();
      analogRef.current = NO_ANALOG;
    };
    const releaseAnalog = (): void => {
      analogRef.current = NO_ANALOG;
    };
    const onVisibility = (): void => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    window.addEventListener('blur', releaseAll);
    window.addEventListener('pointerup', releaseAnalog);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
      window.removeEventListener('blur', releaseAll);
      window.removeEventListener('pointerup', releaseAnalog);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Bucle: un fotograma de simulación por requestAnimationFrame; HUD a ~20 Hz.
  useEffect(() => {
    const session = sessionRef.current as LabSession;
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    const tick = (now: number): void => {
      const dt = (now - last) / 1000;
      last = now;
      session.frame(dt, controlsFromHeldKeys(heldRef.current, analogRef.current), settingsRef.current);
      if (now - lastHud > 50) {
        lastHud = now;
        setHud(session.snapshot());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const setAnalog = (pedal: keyof AnalogOverrides) => (value: number | null) => {
    analogRef.current = { ...analogRef.current, [pedal]: value };
  };

  const session = sessionRef.current as LabSession;
  const buildReport = (): void => {
    const summary = session.summary();
    const payload = {
      ...summary,
      date: new Date().toISOString(),
      environment: {
        userAgent: navigator.userAgent,
        hardwareConcurrency: navigator.hardwareConcurrency,
        devicePixelRatio: window.devicePixelRatio,
        screen: `${window.screen.width}x${window.screen.height}`,
      },
      feel,
    };
    const text = JSON.stringify(payload, null, 2);
    setReport(text);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };

  const s = hud;
  const tone = (ok: boolean): 'ok' | undefined => (ok ? 'ok' : undefined);

  return (
    <main className="lab">
      <div className="lab-top">
        <div>
          <h1>Banco de pruebas de conducción · S-06</h1>
          <span className="lab-unit">Solo tren motriz longitudinal: sin dirección, neumáticos ni ciudad. Parámetros de referencia sin calibrar.</span>
        </div>
        <a href="#/">← Portada y sondeo</a>
      </div>

      <div className="lab-grid">
        <section className="lab-card" aria-label="Cuadro de mandos">
          <h2>Cuadro</h2>
          <div className="lab-dash">
            <Gauge rpm={s.rpm} />
            <div>
              <div className="lab-gear lab-big" aria-label={`Marcha ${s.gearLabel}`}>{s.gearLabel}</div>
              <div className="lab-speed lab-big">
                {Math.round(s.speedKmh)} <span className="lab-unit">km/h</span>
              </div>
            </div>
          </div>
          <div className="lab-hint" aria-live="polite">{s.hint ?? ''}</div>
          <div className="lab-badges">
            <Badge tone={s.running ? 'ok' : 'bad'}>{s.running ? 'Motor en marcha' : 'MOTOR PARADO'}</Badge>
            <Badge tone={s.gear === 0 ? undefined : s.locked ? 'ok' : 'warn'}>{s.gear === 0 ? 'Punto muerto' : s.locked ? 'Embrague acoplado' : 'Embrague deslizando'}</Badge>
            <Badge tone={s.parkingBrake ? 'warn' : undefined}>{s.parkingBrake ? 'Freno de mano' : 'Sin freno de mano'}</Badge>
            {s.revLimiting && <Badge tone="warn">Limitador</Badge>}
            {s.antiStallActive && <Badge tone="warn">Ayuda anticalado</Badge>}
          </div>
        </section>

        <section className="lab-card" aria-label="Pedales">
          <h2>Pedales</h2>
          <PedalBar label="Acelerador" value={s.throttle} onAnalog={setAnalog('throttle')} />
          <PedalBar label="Freno" value={s.brake} onAnalog={setAnalog('brake')} />
          <PedalBar label="Embrague" value={s.clutch} assist={s.clutchEffective} bite={s.clutchBite} onAnalog={setAnalog('clutch')} />
          <table>
            <tbody>
              <tr><td>Deslizamiento motor−caja</td><td>{Math.round(s.slipRpm)} rpm</td></tr>
              <tr><td>Par transmitido por el embrague</td><td>{Math.round(s.clutchTorque)} N·m</td></tr>
            </tbody>
          </table>
          <p className="lab-unit">Arrastra sobre la barra para usar el ratón como pedal analógico (útil para mantener el punto de contacto, zona rayada).</p>
        </section>

        <section className="lab-card" aria-label="Ajustes">
          <h2>Ajustes y escenario</h2>
          <label className="lab-row">
            <span>Suelta del embrague con tecla: {settings.clutchReleaseSeconds.toFixed(1)} s</span>
            <input type="range" min={0.5} max={4} step={0.1} value={settings.clutchReleaseSeconds} onChange={(e) => setSettings({ ...settings, clutchReleaseSeconds: e.currentTarget.valueAsNumber })} />
          </label>
          <label className="lab-row">
            <span>Pendiente: {settings.gradePercent > 0 ? '+' : ''}{settings.gradePercent} %</span>
            <input type="range" min={-15} max={15} step={1} value={settings.gradePercent} onChange={(e) => setSettings({ ...settings, gradePercent: e.currentTarget.valueAsNumber })} />
          </label>
          <label className="lab-row">
            <span>Exigir embrague para cambiar de marcha</span>
            <input type="checkbox" checked={settings.requireClutchToShift} onChange={(e) => setSettings({ ...settings, requireClutchToShift: e.currentTarget.checked })} />
          </label>
          <label className="lab-row">
            <span>Ayuda anticalado (pisa el embrague si caen las rpm)</span>
            <input type="checkbox" checked={settings.antiStall} onChange={(e) => setSettings({ ...settings, antiStall: e.currentTarget.checked })} />
          </label>
          <div className="lab-row">
            <button type="button" className="primary" onClick={() => session.reset(true)}>Reiniciar (motor al ralentí)</button>
            <button type="button" onClick={() => session.reset(false)}>Reiniciar (motor parado)</button>
          </div>
          <h2 style={{ marginTop: 12 }}>Controles</h2>
          <table>
            <tbody>
              {KEY_HELP.map(([keys, what]) => (
                <tr key={keys}><td><kbd>{keys}</kbd></td><td style={{ textAlign: 'left' }}>{what}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="lab-card" aria-label="Sesión">
          <h2>Sesión</h2>
          <table>
            <tbody>
              <tr><td>Tiempo simulado</td><td>{s.time.toFixed(1)} s</td></tr>
              <tr><td>Calados</td><td>{s.stalls}</td></tr>
              <tr><td>Arranques del motor</td><td>{s.starts}</td></tr>
              <tr><td>Retroceso acumulado</td><td>{s.rollbackM.toFixed(2)} m</td></tr>
              <tr><td>Distancia</td><td>{s.position.toFixed(1)} m</td></tr>
            </tbody>
          </table>
          <h2 style={{ marginTop: 12 }}>Registro</h2>
          <ul className="lab-log">
            {s.log.map((entry, k) => (
              <li key={`${entry.t}-${k}`} className={entry.level}>[{entry.t.toFixed(1)} s] {entry.text}</li>
            ))}
          </ul>
        </section>

        <section className="lab-card" aria-label="Tu evaluación">
          <h2>Tu evaluación (para cerrar S-06)</h2>
          {(
            [
              ['clutch', 'Sensación del embrague (1 = imposible, 5 = natural)'],
              ['throttleBrake', 'Acelerador y freno con teclado'],
              ['overall', '¿Se puede aprender a salir sin calar?'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="lab-row">
              <span>{label}</span>
              <select value={feel[key]} onChange={(e) => setFeel({ ...feel, [key]: e.currentTarget.value })} style={{ width: 80 }}>
                <option value="">–</option>
                {[1, 2, 3, 4, 5].map((n) => (<option key={n} value={String(n)}>{n}</option>))}
              </select>
            </label>
          ))}
          <label>
            <span className="lab-unit">Notas (qué falla, qué se siente raro)</span>
            <textarea rows={3} value={feel.notes} onChange={(e) => setFeel({ ...feel, notes: e.currentTarget.value })} />
          </label>
          <div className="lab-row">
            <button type="button" className="primary" onClick={buildReport}>Generar y copiar resumen</button>
          </div>
          {report !== '' && <textarea readOnly rows={10} value={report} onFocus={(e) => e.currentTarget.select()} aria-label="Resumen para pegar en el chat" />}
        </section>
      </div>
    </main>
  );
}
