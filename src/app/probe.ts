import { assetUrl } from './assetUrl';

export type ProbeStatus = 'ok' | 'warn' | 'fail' | 'info';
export interface ProbeResult {
  id: string;
  label: string;
  status: ProbeStatus;
  detail: string;
}

type GpuNavigator = Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };

async function guard(id: string, label: string, fn: () => Promise<Omit<ProbeResult, 'id' | 'label'>>): Promise<ProbeResult> {
  try {
    return { id, label, ...(await fn()) };
  } catch (error) {
    return { id, label, status: 'fail', detail: error instanceof Error ? error.message : String(error) };
  }
}

/** Sondeos de capacidades del entorno. Alimenta el spike S-03 (docs/ROADMAP.md, Fase 0). */
export async function runProbes(): Promise<ProbeResult[]> {
  const probes: Array<Promise<ProbeResult>> = [
    guard('base', 'Base URL de la aplicación', async () => ({
      status: 'info',
      detail: `BASE_URL=${import.meta.env.BASE_URL} · location=${location.pathname}`,
    })),
    guard('webgl2', 'WebGL2', async () => {
      const gl = document.createElement('canvas').getContext('webgl2');
      return gl ? { status: 'ok', detail: 'disponible' } : { status: 'fail', detail: 'no disponible' };
    }),
    guard('webgpu', 'WebGPU (opcional)', async () => {
      const gpu = (navigator as GpuNavigator).gpu;
      if (!gpu) return { status: 'warn', detail: 'navigator.gpu ausente (se usará WebGL2)' };
      const adapter = await gpu.requestAdapter();
      return adapter ? { status: 'ok', detail: 'adaptador obtenido' } : { status: 'warn', detail: 'sin adaptador (lista de bloqueo o driver)' };
    }),
    guard('worker', 'Web Workers / OffscreenCanvas', async () => ({
      status: typeof Worker !== 'undefined' ? 'ok' : 'fail',
      detail: `Worker=${typeof Worker !== 'undefined'} · OffscreenCanvas=${typeof OffscreenCanvas !== 'undefined'} · hilos lógicos=${navigator.hardwareConcurrency}`,
    })),
    guard('isolation', 'Aislamiento cross-origin (SharedArrayBuffer)', async () => ({
      status: 'info',
      detail: `crossOriginIsolated=${self.crossOriginIsolated} · SharedArrayBuffer=${typeof SharedArrayBuffer !== 'undefined'} (GitHub Pages no permite cabeceras COOP/COEP propias)`,
    })),
    guard('idb', 'IndexedDB', async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('zgz-probe', 1);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
        req.onsuccess = () => {
          req.result.close();
          indexedDB.deleteDatabase('zgz-probe');
          resolve();
        };
      });
      return { status: 'ok', detail: 'apertura y borrado correctos' };
    }),
    guard('storage', 'Cuota de almacenamiento', async () => {
      if (!navigator.storage?.estimate) return { status: 'warn', detail: 'StorageManager.estimate no disponible' };
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      const persisted = (await navigator.storage.persisted?.()) ?? false;
      return { status: 'info', detail: `uso=${(usage / 1e6).toFixed(1)} MB · cuota=${(quota / 1e6).toFixed(0)} MB · persistente=${persisted}` };
    }),
    guard('cache', 'Cache API / Service Worker', async () => ({
      status: 'caches' in self && 'serviceWorker' in navigator ? 'ok' : 'warn',
      detail: `caches=${'caches' in self} · serviceWorker=${'serviceWorker' in navigator}`,
    })),
    guard('range', 'HTTP Range (necesario para PMTiles/binarios por tramos)', async () => {
      const res = await fetch(assetUrl('probe/range-test.bin'), { headers: { Range: 'bytes=16-31' } });
      const buf = await res.arrayBuffer();
      const first = new Uint8Array(buf)[0];
      const ok = res.status === 206 && buf.byteLength === 16 && first === 16;
      return {
        status: ok ? 'ok' : 'fail',
        detail: `status=${res.status} · bytes=${buf.byteLength} · content-range=${res.headers.get('content-range')} · content-encoding=${res.headers.get('content-encoding')}`,
      };
    }),
    guard('wasm', 'MIME y carga de WebAssembly', async () => {
      const res = await fetch(assetUrl('probe/empty.wasm'));
      const type = res.headers.get('content-type');
      await WebAssembly.compile(await res.arrayBuffer());
      const streaming = type?.startsWith('application/wasm') ?? false;
      return { status: streaming ? 'ok' : 'warn', detail: `content-type=${type} · compile OK${streaming ? '' : ' (instantiateStreaming no funcionará)'}` };
    }),
  ];
  return Promise.all(probes);
}
