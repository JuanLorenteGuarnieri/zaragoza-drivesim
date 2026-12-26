import { migrateData, MigrationError, MIGRATIONS } from './migrations.ts';
import type { MigrationRegistry } from './migrations.ts';
import { BACKUP_FORMAT, COLLECTIONS, emptyData, KEY_FIELD, SCHEMA_VERSION } from './schema.ts';
import type { BackupData, Collection } from './schema.ts';
import { validateData } from './validate.ts';

export interface BackupFile {
  readonly format: typeof BACKUP_FORMAT;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly exportedAt: string;
  readonly data: BackupData;
  readonly checksum: string;
}

/** JSON canónico (claves ordenadas): el mismo contenido produce siempre la misma huella. */
export function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalize(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createBackup(data: BackupData, opts: { appVersion: string; now?: Date }): Promise<BackupFile> {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion: opts.appVersion,
    exportedAt: (opts.now ?? new Date()).toISOString(),
    data,
    checksum: `sha256:${await sha256Hex(canonicalize(data))}`,
  };
}

export type BackupErrorCode = 'not-json' | 'wrong-format' | 'newer-schema' | 'checksum-missing' | 'checksum-mismatch' | 'invalid-data' | 'migration-failed';
export type ParsedBackup =
  | { readonly ok: true; readonly data: BackupData; readonly fromVersion: number; readonly migrated: boolean; readonly appVersion: string; readonly exportedAt: string }
  | { readonly ok: false; readonly code: BackupErrorCode; readonly message: string; readonly details?: readonly string[] };

/**
 * Lee una copia: valida formato, versión de esquema (nunca abre una más nueva), checksum SHA-256 de los datos TAL COMO SE EXPORTARON, migra a la
 * versión actual y valida la forma de los registros.
 */
export async function parseBackup(text: string, registry: MigrationRegistry = MIGRATIONS): Promise<ParsedBackup> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, code: 'not-json', message: 'El archivo no es JSON válido.' };
  }
  if (typeof raw !== 'object' || raw === null || (raw as Record<string, unknown>)['format'] !== BACKUP_FORMAT) return { ok: false, code: 'wrong-format', message: 'No es una copia de seguridad de Zaragoza DriveSim.' };
  const f = raw as Record<string, unknown>;
  const version = f['schemaVersion'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) return { ok: false, code: 'wrong-format', message: 'Falta o es inválida la versión de esquema.' };
  if (version > SCHEMA_VERSION) return { ok: false, code: 'newer-schema', message: `La copia es de un esquema más nuevo (v${version}); esta app entiende hasta v${SCHEMA_VERSION}. Actualiza la app.` };
  if (typeof f['checksum'] !== 'string') return { ok: false, code: 'checksum-missing', message: 'La copia no lleva checksum.' };
  const expected = `sha256:${await sha256Hex(canonicalize(f['data']))}`;
  if (expected !== f['checksum']) return { ok: false, code: 'checksum-mismatch', message: 'El checksum no coincide: el archivo está dañado o se ha modificado.' };
  let data: Record<string, unknown>;
  try {
    data = migrateData((f['data'] ?? {}) as Record<string, unknown>, version, SCHEMA_VERSION, registry).data;
  } catch (e) {
    const code = e instanceof MigrationError && e.code === 'newer-schema' ? 'newer-schema' : 'migration-failed';
    return { ok: false, code, message: e instanceof Error ? e.message : 'Falló la migración.' };
  }
  const v = validateData(data);
  if (!v.ok) return { ok: false, code: 'invalid-data', message: 'Los datos de la copia no son válidos.', details: v.errors.slice(0, 20) };
  return { ok: true, data: v.data, fromVersion: version, migrated: version !== SCHEMA_VERSION, appVersion: String(f['appVersion'] ?? ''), exportedAt: String(f['exportedAt'] ?? '') };
}

export type MergePolicy = 'newest' | 'keep-existing' | 'overwrite';
export interface MergeSummary {
  readonly added: number;
  readonly updated: number;
  readonly kept: number;
}

/** Fusiona por clave. `newest`: gana el `updatedAt` más reciente (empate: se conserva el actual). */
export function mergeData(current: BackupData, incoming: BackupData, policy: MergePolicy): { data: BackupData; summary: Record<Collection, MergeSummary> } {
  const out = emptyData();
  const summary = {} as Record<Collection, MergeSummary>;
  for (const c of COLLECTIONS) {
    const field = KEY_FIELD[c];
    const map = new Map<string, Record<string, unknown>>();
    for (const r of current[c] as unknown as Record<string, unknown>[]) map.set(String(r[field]), r);
    let added = 0, updated = 0, kept = 0;
    for (const r of incoming[c] as unknown as Record<string, unknown>[]) {
      const k = String(r[field]);
      const cur = map.get(k);
      if (cur === undefined) {
        map.set(k, r);
        added++;
      } else if (policy === 'overwrite' || (policy === 'newest' && String(r['updatedAt']) > String(cur['updatedAt']))) {
        map.set(k, r);
        updated++;
      } else kept++;
    }
    (out[c] as unknown[]) = [...map.values()];
    summary[c] = { added, updated, kept };
  }
  return { data: out, summary };
}
