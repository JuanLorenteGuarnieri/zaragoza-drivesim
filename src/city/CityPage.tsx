import { useEffect, useRef, useState } from 'react';
import { KEY_HELP } from '../lab/keys.ts';
import { startCity } from './scene.ts';

export default function CityPage() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('Cargando mapa…');
  const [hud, setHud] = useState('');
  useEffect(() => startCity(host.current!, setStatus, setHud, map.current!), []);
  return (
    <div style={{ position: 'fixed', inset: 0, color: '#fff', textShadow: '0 1px 3px #000' }}>
      <div ref={host} style={{ width: '100%', height: '100%', overflow: 'hidden' }} />
      <p style={{ position: 'absolute', top: 8, left: 12, margin: 0 }}>
        <a href="#/" style={{ color: '#fff' }}>← Inicio</a> · F4 vista exterior · F2 examen · Tab cámara libre · Retroceso recolocar {status && `· ${status}`}
      </p>
      <pre style={{ position: 'absolute', bottom: 32, right: 12, margin: 0, fontSize: 15, background: 'rgba(8,12,18,.6)', padding: '8px 12px', borderRadius: 8 }}>{hud}</pre>
      <details style={{ position: 'absolute', top: 36, left: 12 }}>
        <summary>Controles</summary>
        {KEY_HELP.map(([k, what]) => <div key={k}>{k}: {what}</div>)}
      </details>
      <canvas ref={map} width={220} height={220} style={{ position: 'absolute', bottom: 8, left: 8, borderRadius: 10 }} />
      <small style={{ position: 'absolute', bottom: 8, right: 12 }}>© OpenStreetMap contributors (ODbL) · Relieve © IGN · Alturas © D. G. del Catastro</small>
    </div>
  );
}
