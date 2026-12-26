import { COLLECTIONS, DB_NAME, KEY_FIELD, SCHEMA_VERSION } from './schema.ts';
import type { Collection, RecordOf } from './schema.ts';
import { StoreUnavailableError, UnsupportedSchemaError } from './store.ts';
import type { Store } from './store.ts';

const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error ?? new Error('Error de IndexedDB')); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error ?? new Error('Error de transacción')); tx.onabort = () => ko(tx.error ?? new Error('Transacción abortada')); });

/**
 * Migraciones ESTRUCTURALES de IndexedDB. `oldVersion` 0 = base nueva. Cada cambio de esquema añade aquí su paso (y su migración de datos en
 * `migrations.ts`). Nunca se abre una base de versión superior a SCHEMA_VERSION (`UnsupportedSchemaError`).
 */
function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    for (const c of COLLECTIONS) {
      const os = db.createObjectStore(c, { keyPath: KEY_FIELD[c] });
      if (c === 'incidents' || c === 'exams') os.createIndex('sessionId', 'sessionId', { unique: false });
    }
  }
}

/** Almacén sobre IndexedDB (`zgz-drivesim`). Sin dependencias; `factory` se inyecta para las pruebas (`fake-indexeddb`). */
export class IdbStore implements Store {
  readonly kind = 'indexeddb' as const;
  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory | undefined = globalThis.indexedDB, name: string = DB_NAME): Promise<IdbStore> {
    if (factory === undefined) throw new StoreUnavailableError('IndexedDB no está disponible en este navegador o contexto (¿modo privado?).');
    const open = factory.open(name, SCHEMA_VERSION);
    open.onupgradeneeded = (e) => upgrade(open.result, e.oldVersion);
    try {
      return new IdbStore(await req(open));
    } catch (e) {
      const err = open.error ?? e;
      if (err instanceof Error && err.name === 'VersionError') throw new UnsupportedSchemaError(`La base «${name}» es de una versión más nueva que la que entiende esta app (v${SCHEMA_VERSION}). Actualiza la app o exporta tus datos con la versión nueva.`);
      throw new StoreUnavailableError(`No se pudo abrir IndexedDB: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private os(c: Collection, mode: IDBTransactionMode): { os: IDBObjectStore; tx: IDBTransaction } {
    const tx = this.db.transaction(c, mode);
    return { os: tx.objectStore(c), tx };
  }
  async get<C extends Collection>(c: C, key: string): Promise<RecordOf<C> | undefined> {
    return (await req(this.os(c, 'readonly').os.get(key))) as RecordOf<C> | undefined;
  }
  async getAll<C extends Collection>(c: C): Promise<RecordOf<C>[]> {
    return (await req(this.os(c, 'readonly').os.getAll())) as RecordOf<C>[];
  }
  async incidentsOf(sessionId: string): Promise<RecordOf<'incidents'>[]> {
    return (await req(this.os('incidents', 'readonly').os.index('sessionId').getAll(sessionId))) as RecordOf<'incidents'>[];
  }
  async put<C extends Collection>(c: C, rec: RecordOf<C>): Promise<void> {
    const { os, tx } = this.os(c, 'readwrite');
    os.put(rec);
    await done(tx);
  }
  async putMany<C extends Collection>(c: C, recs: readonly RecordOf<C>[]): Promise<void> {
    const { os, tx } = this.os(c, 'readwrite');
    for (const r of recs) os.put(r);
    await done(tx);
  }
  async delete(c: Collection, key: string): Promise<void> {
    const { os, tx } = this.os(c, 'readwrite');
    os.delete(key);
    await done(tx);
  }
  async clear(): Promise<void> {
    const tx = this.db.transaction([...COLLECTIONS], 'readwrite');
    for (const c of COLLECTIONS) tx.objectStore(c).clear();
    await done(tx);
  }
  async schemaVersion(): Promise<number> {
    return this.db.version;
  }
  close(): void {
    this.db.close();
  }
}

/** Abre IndexedDB y, si no se puede, devuelve null para que el llamante use `MemoryStore` y avise al usuario. */
export async function openBestStore(factory?: IDBFactory): Promise<{ store: Store; error: Error | null }> {
  try {
    return { store: await IdbStore.open(factory), error: null };
  } catch (e) {
    const { MemoryStore } = await import('./store.ts');
    return { store: new MemoryStore(), error: e instanceof Error ? e : new Error(String(e)) };
  }
}
