export interface StorageStatus {
  /** `null` = el navegador no lo informa. */
  readonly persisted: boolean | null;
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
}

interface StorageManagerLike {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
}

/** Estado de persistencia y cuota (S-10). Pasa `navigator.storage` o un doble. Nunca lanza: lo que el navegador no informe queda en `null`. */
export async function getStorageStatus(sm: StorageManagerLike | undefined = globalThis.navigator?.storage): Promise<StorageStatus> {
  let persisted: boolean | null = null;
  let usage: number | null = null;
  let quota: number | null = null;
  try {
    if (sm?.persisted !== undefined) persisted = await sm.persisted();
  } catch { /* sin información */ }
  try {
    const e = await sm?.estimate?.();
    usage = e?.usage ?? null;
    quota = e?.quota ?? null;
  } catch { /* sin información */ }
  return { persisted, usageBytes: usage, quotaBytes: quota };
}

/** Pide almacenamiento persistente. `granted: null` = no soportado; el resultado depende del navegador (Safari/Firefox pueden pedir permiso o denegar). */
export async function requestPersistence(sm: StorageManagerLike | undefined = globalThis.navigator?.storage): Promise<{ granted: boolean | null }> {
  try {
    if (sm?.persist === undefined) return { granted: null };
    return { granted: await sm.persist() };
  } catch {
    return { granted: null };
  }
}

export const formatBytes = (n: number | null): string => (n === null ? 'desconocido' : n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
