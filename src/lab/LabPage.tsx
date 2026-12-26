import { memo, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FormEvent } from 'react';
import './lab.css';
import { IBIZA_FOOTPRINT, LAB_TRACK, ZGZ_START } from '../sim-core/index.ts';
import { signLabel } from './town-view.ts';
import { downloadReportJson, openReportWindow } from '../report/open-report.ts';
import { ExamPanel } from './ExamPanel.tsx';
import { actionForCode, controlsFromHeldKeys, hornFromHeld, KEY_HELP, lookYawFromHeld, NO_ANALOG } from './keys.ts';
import type { AnalogOverrides } from './keys.ts';
import { LabSession, townViewAssets } from './session.ts';
import type { HudSnapshot, LabSettings } from './session.ts';

const MAX_RPM = 7000;
const REDLINE = 6500;
const STALL_RPM = 500;
const SWEEP = 240; // grados del arco del cuentarrevoluciones

const DEFAULT_SETTINGS: LabSettings = { clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5, takeOffAssist: true, requireClutchToShift: true, antiStall: false, gradePercent: 0, circuit: false, abs: true };

const DEG = 180 / Math.PI;
const KIND_FILL: Record<string, string> = { building: '#8a8f98', wall: '#5b616b', curb: '#c9a227' };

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

interface TrailPoint {
  x: number;
  y: number;
}

/** Capa fija de la vía (calzadas, pasos, líneas y señales): no cambia entre fotogramas, así que no se vuelve a pintar. */
const RoadStatic = memo(function RoadStatic({ grid }: { grid: boolean }) {
  const v = townViewAssets(grid);
  const pts = (a: ReadonlyArray<readonly [number, number]>): string => a.map(([px, py]) => `${px.toFixed(2)},${(-py).toFixed(2)}`).join(' ');
  return (
    <g>
      {v.lanes.map((l) => <polyline key={l.id} points={pts(l.pts)} fill="none" stroke="#6b7280" strokeWidth={l.width} strokeLinejoin="round" />)}
      {v.connections.map((c) => <polyline key={c.id} points={pts(c.pts)} fill="none" stroke="#6b7280" strokeWidth={c.width} strokeLinejoin="round" />)}
      {v.crossings.map((c) => <line key={c.id} x1={c.a[0]} y1={-c.a[1]} x2={c.b[0]} y2={-c.b[1]} stroke="#f8f9fa" strokeWidth={c.width} strokeDasharray="0.6 0.6" />)}
      {v.stopLines.map((l, i) => <line key={i} x1={l.a[0]} y1={-l.a[1]} x2={l.b[0]} y2={-l.b[1]} stroke="#f8f9fa" strokeWidth={0.4} />)}
      {v.signs.map((sg, i) => (
        <g key={`s${i}`}>
          <circle cx={sg.x} cy={-sg.y} r={1.1} fill="#fff" stroke={sg.code === 'R-301' ? '#e03131' : '#364fc7'} strokeWidth={0.2} />
          <text x={sg.x} y={-sg.y + 0.45} fontSize={1.1} textAnchor="middle" fill="#111">{signLabel(sg.code, sg.value)}</text>
        </g>
      ))}
    </g>
  );
});

/** Vista cenital (norte arriba, y hacia arriba): la cámara sigue al coche; se dibuja el circuito y el rastro. */
function MapView({ hud, trail }: { hud: HudSnapshot; trail: readonly TrailPoint[] }) {
  const W = 96;
  const H = 64;
  const { x, y, psi } = hud.pose;
  const poly = (pts: ReadonlyArray<readonly [number, number]>): string => pts.map(([px, py]) => `${px.toFixed(2)},${(-py).toFixed(2)}`).join(' ');
  const f = IBIZA_FOOTPRINT;
  const steerDeg = hud.steerAngle * DEG;
  const wheel = (lx: number, ly: number, steer: number) => (
    <line key={`${lx}${ly}`} x1={lx - 0.35} y1={-ly} x2={lx + 0.35} y2={-ly} stroke="#111" strokeWidth={0.28} transform={`rotate(${-steer} ${lx} ${-ly})`} />
  );
  return (
    <svg className="lab-map" viewBox={`${(x - W / 2).toFixed(2)} ${(-y - H / 2).toFixed(2)} ${W} ${H}`} role="img" aria-label={`Vista cenital: coche en x ${x.toFixed(0)} y ${y.toFixed(0)} metros`}>
      <rect x={-400} y={-600} width={1400} height={1400} fill="#e9ecef" />
      {hud.town && (
        <g>
          <RoadStatic grid={hud.grid} />
          {townViewAssets(hud.grid).stopLines.filter((l) => l.group !== null).map((l, i) => {
            const color = hud.signals[l.group as string];
            return <circle key={`l${i}`} cx={(l.a[0] + l.b[0]) / 2} cy={-(l.a[1] + l.b[1]) / 2} r={0.9} fill={color === 'green' ? '#2f9e44' : color === 'amber' ? '#f59f00' : '#e03131'} stroke="#111" strokeWidth={0.15} />;
          })}
          {townViewAssets(hud.grid).crossings.filter((c) => c.group !== null).map((c) => {
            const color = hud.signals[c.group as string];
            return <circle key={`p${c.id}`} cx={(c.a[0] + c.b[0]) / 2 + 3} cy={-(c.a[1] + c.b[1]) / 2} r={0.6} fill={color === 'green' ? '#2f9e44' : color === 'amber' ? '#f59f00' : '#e03131'} />;
          })}
          /** Repetidores ("minisemaforos"): luz duplicada a mitad de la calle, visible aunque el semáforo principal quede oculto por un vehículo delante. */
          {townViewAssets(hud.grid).signalRepeaters.map((r, i) => {
            const color = hud.signals[r.group];
            const c = color === 'green' ? '#2f9e44' : color === 'amber' ? '#f59f00' : '#e03131';
            return <circle key={`rp${i}`} cx={r.x} cy={-r.y} r={0.85} fill={c} stroke="#111" strokeWidth={0.12} opacity={color === undefined ? 0.35 : 1} />;
          })}
          {hud.agents.map((a, i) => (
            <g key={`a${i}`} transform={`translate(${a.x.toFixed(2)} ${(-a.y).toFixed(2)}) rotate(${(-a.psi * DEG).toFixed(1)})`}>
              <rect x={-a.length / 2} y={-0.85} width={a.length} height={1.7} rx={0.4} fill={a.braking ? '#c92a2a' : '#868e96'} />
              {a.indicator !== 0 && <circle cx={-a.length / 2 + 0.2} cy={a.indicator === 1 ? -0.8 : 0.8} r={0.3} fill="#f59f00" />}
            </g>
          ))}
          {hud.peds.map((p, i) => <circle key={`d${i}`} cx={p.x} cy={-p.y} r={0.5} fill={p.state === 2 ? '#e8590c' : p.state === 1 ? '#f59f00' : '#1c7ed6'} />)}
        </g>
      )}
      {hud.circuit && (
        <g opacity={0.35}>
          <rect x={20} y={-60} width={30} height={100} fill="#d9480f" />
          <rect x={70} y={-60} width={30} height={100} fill="#1971c2" />
          <rect x={-40} y={-60} width={200} height={20} fill="#2f9e44" />
        </g>
      )}
      {hud.circuit && LAB_TRACK.map((p, i) => <polygon key={i} points={poly(p.points)} fill={KIND_FILL[p.kind]} stroke="#222" strokeWidth={0.1} />)}
      {trail.length > 1 && <polyline points={trail.map((t) => `${t.x.toFixed(2)},${(-t.y).toFixed(2)}`).join(' ')} fill="none" stroke="#e8590c" strokeWidth={0.3} opacity={0.6} />}
      <g transform={`translate(${x.toFixed(3)} ${(-y).toFixed(3)}) rotate(${(-psi * DEG).toFixed(2)})`}>
        <rect x={-f.rear} y={-f.halfWidth} width={f.front + f.rear} height={2 * f.halfWidth} rx={0.5} fill="#364fc7" opacity={0.9} />
        <polygon points={`${f.front},0 ${f.front - 0.9},-0.7 ${f.front - 0.9},0.7`} fill="#fff" />
        {wheel(1.0, 0.8, steerDeg)}
        {wheel(1.0, -0.8, steerDeg)}
        {wheel(-1.56, 0.8, 0)}
        {wheel(-1.56, -0.8, 0)}
      </g>
    </svg>
  );
}

/** Círculo de fricción: el punto es la aceleración (lateral en horizontal, longitudinal en vertical); el aro marca 1 g. */
function GMeter({ gLong, gLat }: { gLong: number; gLat: number }) {
  const cx = 60;
  const cy = 60;
  const k = 42; // px por g
  const dx = Math.max(-1.4, Math.min(1.4, -gLat)) * k; // izquierda del coche = izquierda de la pantalla
  const dy = Math.max(-1.4, Math.min(1.4, -gLong)) * k; // acelerar = arriba
  return (
    <svg className="lab-gmeter" viewBox="0 0 120 120" role="img" aria-label={`Aceleración: ${gLong.toFixed(2)} g longitudinal, ${gLat.toFixed(2)} g lateral`}>
      <circle cx={cx} cy={cy} r={k} fill="none" stroke="currentColor" opacity={0.4} />
      <circle cx={cx} cy={cy} r={k / 2} fill="none" stroke="currentColor" opacity={0.2} />
      <line x1={cx - k} y1={cy} x2={cx + k} y2={cy} stroke="currentColor" opacity={0.2} />
      <line x1={cx} y1={cy - k} x2={cx} y2={cy + k} stroke="currentColor" opacity={0.2} />
      <circle cx={cx + dx} cy={cy + dy} r={5} fill="#e8590c" />
    </svg>
  );
}

/** Volante analógico con el ratón (−100 derecha … +100 izquierda) con el mismo patrón que los pedales. */
function SteerBar({ value, onAnalog }: { value: number; onAnalog: (value: number | null) => void }) {
  const dragging = useRef(false);
  return (
    <div className="pedal">
      <div className="pedal-head">
        <span>Dirección</span>
        <span className="lab-big">{value === 0 ? 'recto' : `${Math.abs(Math.round(value * 100))} % ${value > 0 ? 'izq.' : 'dcha.'}`}</span>
      </div>
      <input
        className="pedal-slider"
        style={{ position: 'static', opacity: 1, width: '100%' }}
        type="range"
        min={-100}
        max={100}
        step={1}
        value={Math.round(-value * 100)}
        aria-label="Dirección (arrastra para girar con el ratón; al soltar vuelve al centro)"
        onPointerDown={() => {
          dragging.current = true;
        }}
        onInput={(e) => {
          if (dragging.current) onAnalog(-e.currentTarget.valueAsNumber / 100);
        }}
        onChange={() => undefined}
        onPointerUp={() => {
          dragging.current = false;
          onAnalog(null);
        }}
        onPointerCancel={() => {
          dragging.current = false;
          onAnalog(null);
        }}
      />
      <div className="pedal-scale">
        <span>← izquierda</span>
        <span>derecha →</span>
      </div>
    </div>
  );
}

function Badge({ children, tone }: { children: string; tone?: 'ok' | 'warn' | 'bad' }) {
  return <span className={`lab-badge ${tone ?? ''}`}>{children}</span>;
}

/**
 * Punto de enganche de los modos examen y prácticas (Fase 6): fuerza ajustes, añade un panel y recibe el control en cada fotograma. El banco de
 * pruebas normal (`#/lab`) no pasa extensión.
 */
export interface DriveExtension {
  readonly title?: string;
  /** Ajustes forzados (escenario, tráfico, entorno, pendiente…). */
  readonly settings?: Partial<LabSettings>;
  /** Oculta las faltas en tiempo real (en el examen no se ven hasta el informe). */
  readonly hideEvaluation?: boolean;
  readonly hideSettings?: boolean;
  readonly panel?: ReactNode;
  attach?(session: LabSession): void;
  onFrame?(session: LabSession): void;
}

export default function LabPage({ extension }: { extension?: DriveExtension } = {}) {
  const sessionRef = useRef<LabSession | null>(null);
  if (sessionRef.current === null) sessionRef.current = new LabSession({ startPosition: ZGZ_START });
  const extRef = useRef<DriveExtension | undefined>(extension);
  extRef.current = extension;
  useEffect(() => {
    extRef.current?.attach?.(sessionRef.current as LabSession);
  }, []);
  const heldRef = useRef<Set<string>>(new Set());
  const analogRef = useRef<AnalogOverrides>(NO_ANALOG);
  const settingsRef = useRef<LabSettings>(DEFAULT_SETTINGS);
  const trailRef = useRef<TrailPoint[]>([]);

  const [settings, setSettings] = useState<LabSettings>(DEFAULT_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(() => (sessionRef.current as LabSession).snapshot());
  const [report, setReport] = useState<string>('');
  const [feel, setFeel] = useState({ clutch: '', throttleBrake: '', steering: '', overall: '', notes: '' });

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
      else if (action.type === 'indicator') session.toggleIndicator(action.side);
      else if (action.type === 'equipment') {
        if (action.item === 'lights') session.cycleLights();
        else session.toggleEquipment(action.item);
      } else if (action.type === 'installation') session.toggleInstallation(action.item);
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
      session.setLookYaw(lookYawFromHeld(heldRef.current));
      session.setHorn(hornFromHeld(heldRef.current));
      session.frame(dt, controlsFromHeldKeys(heldRef.current, analogRef.current), { ...settingsRef.current, ...(extRef.current?.settings ?? {}) });
      extRef.current?.onFrame?.(session);
      if (now - lastHud > 50) {
        lastHud = now;
        const snap = session.snapshot();
        const trail = trailRef.current;
        const lastPoint = trail[trail.length - 1];
        if (lastPoint === undefined || Math.hypot(snap.pose.x - lastPoint.x, snap.pose.y - lastPoint.y) > 0.5) {
          trail.push({ x: snap.pose.x, y: snap.pose.y });
          if (trail.length > 400) trail.shift();
        }
        setHud(snap);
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
          <h1>{extension?.title ?? 'Banco de pruebas de conducción · Fases 2–5'}</h1>
          <span className="lab-unit">Referencia: {hud.carName}. Vehículo acoplado: motor, embrague, caja, neumáticos, dirección, ABS, pendiente y colisiones. Mundo sintético (pueblo y malla con tráfico y peatones) con motor de reglas y evaluador de conducción; sin Zaragoza real todavía.</span>
        </div>
        <a href="#/">← Portada y sondeo</a>
      </div>

      <div className="lab-grid">
        {extension?.panel !== undefined && <div style={{ gridColumn: '1 / -1' }}>{extension.panel}</div>}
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
            {s.absActive && <Badge tone="warn">ABS actuando</Badge>}
            {s.held && <Badge>Coche retenido</Badge>}
          </div>
        </section>

        {s.town && s.road !== null && (
          <section className="lab-card" aria-label="Vía y reglas" style={{ display: extension?.hideEvaluation === true ? 'none' : undefined }}>
            <h2>Vía y reglas</h2>
            <div className="lab-row">
              <div className="lab-limit" aria-label={`Límite en vigor: ${s.road.limitKmh} km/h`}>{s.road.limitKmh}</div>
              <div>
                <div>{s.road.zone30 ? 'Zona 30' : 'Vía'}{s.road.onRing ? ' · en la glorieta' : ''}</div>
                <div>{s.road.next ?? 'Sin control próximo'}</div>
                {s.road.nextColor !== null && <Badge tone={s.road.nextColor === 'green' ? 'ok' : s.road.nextColor === 'amber' ? 'warn' : 'bad'}>{s.road.nextColor === 'green' ? 'Verde' : s.road.nextColor === 'amber' ? 'Ámbar' : 'Rojo'}</Badge>}
              </div>
            </div>
            <table>
              <tbody>
                <tr><td>Excesos de velocidad</td><td>{s.rules.speedExcess}</td></tr>
                <tr><td>Semáforos en rojo</td><td>{s.rules.redLight}</td></tr>
                <tr><td>STOP sin detención</td><td>{s.rules.stopNotStopped}</td></tr>
                <tr><td>Sentido contrario</td><td>{s.rules.wrongWay}</td></tr>
              </tbody>
            </table>
            <p className="lab-unit">Contadores rápidos del motor de reglas. En el «Pueblo» no hay otros vehículos ni peatones (no se evalúan ceda ni pasos con peatón); en la «Malla con tráfico» sí. La evaluación completa está en el panel de abajo.</p>
          </section>
        )}

        {s.exam !== null && extension?.hideEvaluation !== true && (
          <ExamPanel
            exam={s.exam}
            indicator={s.indicator}
            lookYawDeg={s.lookYawDeg}
            equipment={s.equipment}
            installation={s.installation}
            onReport={() => {
              const rep = session.finishReport();
              if (rep !== null) openReportWindow(rep);
            }}
            onDownload={() => {
              const rep = session.finishReport();
              if (rep !== null) downloadReportJson(rep);
            }}
            onRestart={() => session.restartEvaluation()}
          />
        )}

        <section className="lab-card" aria-label="Vista cenital" style={{ gridColumn: '1 / -1' }}>
          <h2>Vista cenital {s.circuit ? '· circuito' : '· llano'}</h2>
          <MapView hud={s} trail={trailRef.current} />
          <div className="lab-row">
            <GMeter gLong={s.gLong} gLat={s.gLat} />
            <table>
              <tbody>
                <tr><td>Ruedas delanteras</td><td>{(s.steerAngle * DEG).toFixed(1)}° {s.steerAngle > 0.001 ? '(izq.)' : s.steerAngle < -0.001 ? '(dcha.)' : ''}</td></tr>
                <tr><td>Aceleración longitudinal</td><td>{s.gLong.toFixed(2)} g</td></tr>
                <tr><td>Aceleración lateral</td><td>{s.gLat.toFixed(2)} g</td></tr>
                <tr><td>Cabeceo / balanceo (visual)</td><td>{(s.pose.pitch * DEG).toFixed(1)}° / {(s.pose.roll * DEG).toFixed(1)}°</td></tr>
                <tr><td>Posición</td><td>x {s.pose.x.toFixed(1)} m · y {s.pose.y.toFixed(1)} m · rumbo {(s.pose.psi * DEG).toFixed(0)}°</td></tr>
                <tr><td>Contactos</td><td>{s.collisions}</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="lab-card" aria-label="Pedales">
          <h2>Pedales</h2>
          <PedalBar label="Acelerador" value={s.throttle} onAnalog={setAnalog('throttle')} />
          <PedalBar label="Freno" value={s.brake} onAnalog={setAnalog('brake')} />
          <PedalBar label="Embrague" value={s.clutch} assist={s.clutchEffective} bite={s.clutchBite} onAnalog={setAnalog('clutch')} />
          <SteerBar value={s.steerWheel} onAnalog={setAnalog('steer')} />
          <table>
            <tbody>
              <tr><td>Deslizamiento motor−caja</td><td>{Math.round(s.slipRpm)} rpm</td></tr>
              <tr><td>Par transmitido por el embrague</td><td>{Math.round(s.clutchTorque)} N·m</td></tr>
            </tbody>
          </table>
          <p className="lab-unit">Arrastra sobre la barra para usar el ratón como pedal analógico (útil para mantener el punto de contacto, zona rayada).</p>
        </section>

        {extension?.hideSettings !== true && (
        <section className="lab-card" aria-label="Ajustes">
          <h2>Ajustes y escenario</h2>
          <label className="lab-row">
            <span>Suelta con tecla, fuera del contacto: {settings.clutchReleaseSeconds.toFixed(1)} s</span>
            <input type="range" min={0.3} max={3} step={0.1} value={settings.clutchReleaseSeconds} onChange={(e) => setSettings({ ...settings, clutchReleaseSeconds: e.currentTarget.valueAsNumber })} />
          </label>
          <label className="lab-row">
            <span>Paso por la zona de contacto: {settings.clutchBiteSeconds.toFixed(1)} s</span>
            <input type="range" min={0.5} max={6} step={0.1} value={settings.clutchBiteSeconds} onChange={(e) => setSettings({ ...settings, clutchBiteSeconds: e.currentTarget.valueAsNumber })} />
          </label>
          <label className="lab-row">
            <span>Ayuda de arranque de la centralita (sube las rpm al despegar)</span>
            <input type="checkbox" checked={settings.takeOffAssist} onChange={(e) => setSettings({ ...settings, takeOffAssist: e.currentTarget.checked })} />
          </label>
          <div className="lab-row" role="radiogroup" aria-label="Escenario">
            <span>Escenario</span>
            {([['flat', 'Llano (pendiente manual)'], ['circuit', 'Circuito (muros, bordillo, edificios, conos, colinas)'], ['town', 'Pueblo (calles, semáforos, STOP, ceda, glorieta, cebra; con motor de reglas y evaluador)'], ['grid', 'Malla con tráfico y peatones (Fase 4) · reglas y evaluador']] as const).map(([id, label]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="scenario"
                  checked={(settings.grid === true ? 'grid' : settings.town === true ? 'town' : settings.circuit === true ? 'circuit' : 'flat') === id}
                  onChange={() => setSettings({ ...settings, circuit: id === 'circuit', town: id === 'town', grid: id === 'grid' })}
                />{' '}
                {label}
              </label>
            ))}
          </div>
          {(settings.town === true || settings.grid === true) && (
            <label className="lab-row">
              <span>Entorno (lo ve el evaluador; no hay render):</span>
              <select value={settings.environment ?? 'day'} onChange={(e) => setSettings({ ...settings, environment: e.currentTarget.value as NonNullable<typeof settings.environment> })}>
                <option value="day">Día despejado</option>
                <option value="night">Noche (pide luces de cruce)</option>
                <option value="rain">Lluvia (pide limpiaparabrisas)</option>
                <option value="fog">Niebla (pide antiniebla)</option>
                <option value="mist">Cristales empañados (pide desempañado)</option>
                <option value="sun">Sol de cara (pide parasol)</option>
              </select>
            </label>
          )}
          {settings.grid === true && (
            <>
              <label className="lab-row">
                <span>Vehículos autónomos: {settings.trafficVehicles ?? 60}</span>
                <input type="range" min={0} max={200} step={10} value={settings.trafficVehicles ?? 60} onChange={(e) => setSettings({ ...settings, trafficVehicles: e.currentTarget.valueAsNumber })} />
              </label>
              <label className="lab-row">
                <span>Peatones: {settings.trafficPedestrians ?? 30}</span>
                <input type="range" min={0} max={100} step={10} value={settings.trafficPedestrians ?? 30} onChange={(e) => setSettings({ ...settings, trafficPedestrians: e.currentTarget.valueAsNumber })} />
              </label>
            </>
          )}
          <label className="lab-row">
            <span>ABS (evita que las ruedas se bloqueen al frenar a fondo)</span>
            <input type="checkbox" checked={settings.abs !== false} onChange={(e) => setSettings({ ...settings, abs: e.currentTarget.checked })} />
          </label>
          <label className="lab-row">
            <span>Pendiente manual: {settings.gradePercent > 0 ? '+' : ''}{settings.gradePercent} %{settings.circuit === true ? ' (el circuito usa su propio terreno)' : settings.town === true ? ' (el pueblo es llano)' : ''}</span>
            <input type="range" min={-15} max={15} step={1} value={settings.gradePercent} disabled={settings.circuit === true || settings.town === true} onChange={(e) => setSettings({ ...settings, gradePercent: e.currentTarget.valueAsNumber })} />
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
            <button type="button" className="primary" onClick={() => { trailRef.current = []; session.reset(true); }}>Reiniciar (motor al ralentí)</button>
            <button type="button" onClick={() => { trailRef.current = []; session.reset(false); }}>Reiniciar (motor parado)</button>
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

        )}

        <section className="lab-card" aria-label="Sesión">
          <h2>Sesión</h2>
          <table>
            <tbody>
              <tr><td>Tiempo simulado</td><td>{s.time.toFixed(1)} s</td></tr>
              <tr><td>Calados</td><td>{s.stalls}</td></tr>
              <tr><td>Arranques del motor</td><td>{s.starts}</td></tr>
              <tr><td>Retroceso acumulado</td><td>{s.rollbackM.toFixed(2)} m</td></tr>
              <tr><td>Distancia</td><td>{s.position.toFixed(1)} m</td></tr>
              <tr><td>Contactos con obstáculos</td><td>{s.collisions}</td></tr>
            </tbody>
          </table>
          <h2 style={{ marginTop: 12 }}>Registro</h2>
          <ul className="lab-log">
            {s.log.map((entry, k) => (
              <li key={`${entry.t}-${k}`} className={entry.level}>[{entry.t.toFixed(1)} s] {entry.text}</li>
            ))}
          </ul>
        </section>

        <section className="lab-card" aria-label="Tu evaluación" style={{ display: extension?.hideEvaluation === true ? 'none' : undefined }}>
          <h2>Tu evaluación</h2>
          {(
            [
              ['clutch', 'Sensación del embrague (1 = imposible, 5 = natural)'],
              ['throttleBrake', 'Acelerador y freno con teclado (¿se nota el ABS?)'],
              ['steering', 'Dirección con teclado o ratón'],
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
