import { SCHEMA_VERSION } from './schema.ts';

/**
 * Migraciones de DATOS (copias de seguridad de versiones anteriores). `MIGRATIONS[n]` convierte los datos de la versión n a la n+1.
 * HOY ESTÁ VACÍO: la versión 1 es el primer esquema, no hay nada que migrar. El mecanismo está probado con registros inyectados
 * (`migrations.test.ts`); la primera migración real llegará con el primer cambio de esquema.
 *
 * Las migraciones ESTRUCTURALES de IndexedDB (almacenes e índices) están en `idb-store.ts` (`upgrade`).
 */
export type DataMigration = (data: Record<string, unknown>) => Record<string, unknown>;
export type MigrationRegistry = Readonly<Record<number, DataMigration>>;

export const MIGRATIONS: MigrationRegistry = {};

export class MigrationError extends Error {
  constructor(message: string, readonly code: 'newer-schema' | 'missing-step' | 'invalid-version') {
    super(message);
    this.name = 'MigrationError';
  }
}

export function migrateData(data: Record<string, unknown>, from: number, to: number = SCHEMA_VERSION, registry: MigrationRegistry = MIGRATIONS): { data: Record<string, unknown>; applied: number[] } {
  if (!Number.isInteger(from) || from < 0) throw new MigrationError(`Versión de esquema inválida: ${String(from)}`, 'invalid-version');
  if (from > to) throw new MigrationError(`La copia es de un esquema más nuevo (v${from}) que el que entiende esta app (v${to})`, 'newer-schema');
  let cur = data;
  const applied: number[] = [];
  for (let v = from; v < to; v++) {
    const step = registry[v];
    if (step === undefined) throw new MigrationError(`No hay migración de v${v} a v${v + 1}`, 'missing-step');
    cur = step(cur);
    applied.push(v);
  }
  return { data: cur, applied };
}
