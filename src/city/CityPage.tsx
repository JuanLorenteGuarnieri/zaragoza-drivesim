import { useEffect, useRef, useState } from 'react';
import { KEY_HELP } from '../lab/keys.ts';
import { assetUrl } from '../app/assetUrl.ts';
import { startCity } from './scene.ts';

export default function CityPage() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('Cargando mapa…');
  const [hud, setHud] = useState('');
  const [municipalCredits, setMunicipalCredits] = useState<string[]>([]);
  useEffect(() => startCity(host.current!, setStatus, setHud, map.current!), []);
  useEffect(() => {
    const controller = new AbortController();
    fetch(assetUrl('city/manifest.json'), { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`manifest HTTP ${response.status}`); return response.json(); })
      .then((manifest: { municipalLayers?: Record<string, { title?: string; attribution?: string; licence?: string }> }) => {
        const credits = Object.values(manifest.municipalLayers ?? {})
          .filter((layer) => Boolean(layer.attribution))
          .map((layer) => `${layer.title ?? 'Datos municipales'}: ${layer.attribution}${layer.licence ? ` Condiciones: ${layer.licence}` : ''}`);
        setMunicipalCredits([...new Set(credits)]);
      })
      .catch(() => { /* El mapa sigue funcionando si el manifiesto de créditos no está disponible. */ });
    return () => controller.abort();
  }, []);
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
      <details style={{ position: 'absolute', bottom: 8, right: 12, maxWidth: 'min(520px, 85vw)', textShadow: '0 1px 3px #000' }}>
        <summary style={{ cursor: 'pointer', textAlign: 'right', fontSize: 12 }}>Fuentes de datos</summary>
        <div style={{ marginTop: 6, padding: '8px 10px', maxHeight: '35vh', overflowY: 'auto', background: 'rgba(8,12,18,.82)', borderRadius: 6, fontSize: 11, lineHeight: 1.45 }}>
          <div>© OpenStreetMap contributors (ODbL).</div>
          <div>Relieve © Instituto Geográfico Nacional (IGN).</div>
          <div>Alturas © Dirección General del Catastro.</div>
          {municipalCredits.map((credit, index) => <div key={`${index}:${credit}`}>{credit}</div>)}
        </div>
      </details>
    </div>
  );
}
