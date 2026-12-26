import { COLLECTIONS, keyOf, SCHEMA_VERSION } from './schema.ts';
import type { Collection, RecordOf } from './schema.ts';

/** Almacén de registros por colección. Dos implementaciones con el mismo contrato (pruebas compartidas): memoria e IndexedDB. */
export interface Store {
  readonly kind: 'indexeddb' | 'memory';
  get<C extends Collection>(c: C, key: string): Promise<RecordOf<C> | undefined>;
  getAll<C extends Collection>(c: C): Promise<RecordOf<C>[]>;
  /** Registros de `incidents` de una sesión (índice `sessionId`). */
  incidentsOf(sessionId: string): Promise<RecordOf<'incidents'>[]>;
  put<C extends Collection>(c: C, rec: RecordOf<C>): Promise<void>;
  putMany<C extends Collection>(c: C, recs: readonly RecordOf<C>[]): Promise<void>;
  delete(c: Collection, key: string): Promise<void>;
  clear(): Promise<void>;
  schemaVersion(): Promise<number>;
  close(): void;
}

export class StoreUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreUnavailableError';
  }
}

export class UnsupportedSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedSchemaError';
  }
}

/** Almacén en memoria: pruebas y plan B cuando IndexedDB no está disponible (los datos no sobreviven a la recarga). */
export class MemoryStore implements Store {
  readonly kind = 'memory' as const;
  private readonly data = new Map<Collection, Map<string, unknown>>(COLLECTIONS.map((c) => [c, new Map()]));

  private col(c: Collection): Map<string, unknown> {
    return this.data.get(c) as Map<string, unknown>;
  }
  async get<C extends Collection>(c: C, key: string): Promise<RecordOf<C> | undefined> {
    const r = this.col(c).get(key);
    return r === undefined ? undefined : (structuredClone(r) as RecordOf<C>);
  }
  async getAll<C extends Collection>(c: C): Promise<RecordOf<C>[]> {
    return [...this.col(c).values()].map((r) => structuredClone(r) as RecordOf<C>);
  }
  async incidentsOf(sessionId: string): Promise<RecordOf<'incidents'>[]> {
    return (await this.getAll('incidents')).filter((i) => i.sessionId === sessionId);
  }
  async put<C extends Collection>(c: C, rec: RecordOf<C>): Promise<void> {
    this.col(c).set(keyOf(c, rec), structuredClone(rec));
  }
  async putMany<C extends Collection>(c: C, recs: readonly RecordOf<C>[]): Promise<void> {
    for (const r of recs) await this.put(c, r);
  }
  async delete(c: Collection, key: string): Promise<void> {
    this.col(c).delete(key);
  }
  async clear(): Promise<void> {
    for (const m of this.data.values()) m.clear();
  }
  async schemaVersion(): Promise<number> {
    return SCHEMA_VERSION;
  }
  close(): void {}
}
