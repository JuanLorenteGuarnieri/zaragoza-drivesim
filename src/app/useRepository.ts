import { useEffect, useState } from 'react';
import { openBestStore } from '../storage/idb-store.ts';
import { Repository } from '../storage/repository.ts';

export interface RepoState {
  readonly status: 'loading' | 'ready';
  readonly repo: Repository | null;
  readonly kind: 'indexeddb' | 'memory' | null;
  /** Por qué no hay IndexedDB (modo privado, bloqueado, base de versión más nueva…). */
  readonly error: string | null;
}

let shared: Promise<RepoState> | null = null;
/** Una sola conexión por página; si IndexedDB falla, se usa memoria y se avisa (los datos no sobrevivirán a la recarga). */
function open(): Promise<RepoState> {
  shared ??= openBestStore().then((r) => ({ status: 'ready' as const, repo: new Repository(r.store), kind: r.store.kind, error: r.error?.message ?? null }));
  return shared;
}

export function useRepository(): RepoState {
  const [s, setS] = useState<RepoState>({ status: 'loading', repo: null, kind: null, error: null });
  useEffect(() => {
    let live = true;
    void open().then((r) => live && setS(r));
    return () => { live = false; };
  }, []);
  return s;
}
