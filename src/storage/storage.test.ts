import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import pkgRaw from '../../package.json?raw';
import { APP_VERSION } from '../app/version.ts';
import { DGT_2026_12, Evaluator } from '../sim-core/index.ts';
import type { ExamReport, Incident } from '../sim-core/index.ts';
import { canonicalize, createBackup, mergeData, parseBackup } from './backup.ts';
import { IdbStore, openBestStore } from './idb-store.ts';
import { MigrationError, migrateData } from './migrations.ts';
import { DEFAULT_PREFS, loadPrefs, PREFS_KEY, sanitizePrefs, savePrefs } from './prefs.ts';
import { formatBytes, getStorageStatus, requestPersistence } from './quota.ts';
import { Repository } from './repository.ts';
import { BACKUP_FORMAT, emptyData, SCHEMA_VERSION } from './schema.ts';
import type { ExamRecord, SessionRecord } from './schema.ts';
import { MemoryStore, StoreUnavailableError, UnsupportedSchemaError } from './store.ts';
import type { Store } from './store.ts';
import { validateData } from './validate.ts';

const report = (): ExamReport => {
  const e = new Evaluator(DGT_2026_12, { mode: 'exam' });
  e.observe({ t: 0, vehicle: { x: 0, y: 0, psi: 0, speedKmh: 30, rpm: 2000, gear: 3, clutch: 0, brake: 0, parkingBrake: false, running: true }, ruleEvents: [{ type: 'RED_LIGHT', vehicleId: 'p', t: 0, x: 0, y: 0, laneId: null, evidence: { color: 'red' } }] });
  return e.finish(1600);
};
const REP = report();
const session = (i: number, mode: SessionRecord['mode'] = 'exam'): Omit<SessionRecord, 'updatedAt'> => ({ id: `s${i}`, mode, scenario: 'grid', startedAt: `2026-12-${String(10 + (i % 15)).padStart(2, '0')}T10:00:00.000Z`, durationSeconds: 1600, distanceM: 9000, appVersion: APP_VERSION, dataVersion: 'synthetic-1', rulesVersion: 'dgt-2026-12', seed: i });
const exam = (i: number): Omit<ExamRecord, 'updatedAt'> => ({ id: `e${i}`, sessionId: `s${i}`, routeId: 'grid-a', endReason: 'route-complete', completedRoute: true, verdict: 'NO APTO', verdictConfirmedOnly: 'NO APTO', counts: { E: 1, D: 0, L: 0 }, durationSeconds: 1600, meetsMinimumDuration: true, report: REP, startedAt: `2026-12-${String(10 + (i % 15)).padStart(2, '0')}T10:00:00.000Z` });
const clock = (start = '2026-12-20T12:00:00.000Z') => { let t = Date.parse(start); return () => new Date((t += 1000)); };
const incidents = (): readonly Incident[] => REP.incidents;

const makers: Array<[string, () => Promise<Store>]> = [
  ['memoria', async () => new MemoryStore()],
  ['IndexedDB (fake)', async () => IdbStore.open(new IDBFactory())],
];

describe.each(makers)('Store · contrato común · %s', (_n, make) => {
  it('guarda, lee, lista y borra con semántica de copia', async () => {
    const s = await make();
    const rec = { ...session(1), updatedAt: 'x' } as SessionRecord;
    await s.put('sessions', rec);
    const got = (await s.get('sessions', 's1')) as { distanceM: number };
    expect(got).toEqual(rec);
    got.distanceM = 1;
    expect(((await s.get('sessions', 's1')) as SessionRecord).distanceM).toBe(9000);
    await s.putMany('sessions', [{ ...rec, id: 's2' }, { ...rec, id: 's3' }]);
    expect((await s.getAll('sessions')).map((r) => r.id).sort()).toEqual(['s1', 's2', 's3']);
    await s.delete('sessions', 's2');
    expect(await s.get('sessions', 's2')).toBeUndefined();
    await s.clear();
    expect(await s.getAll('sessions')).toEqual([]);
    s.close();
  });

  it('consulta las incidencias por sesión', async () => {
    const s = await make();
    const base = incidents()[0] as Incident;
    await s.putMany('incidents', [{ ...base, key: 'a/1', sessionId: 'a', updatedAt: 'x' }, { ...base, key: 'a/2', sessionId: 'a', updatedAt: 'x' }, { ...base, key: 'b/1', sessionId: 'b', updatedAt: 'x' }]);
    expect((await s.incidentsOf('a')).length).toBe(2);
    expect((await s.incidentsOf('b')).length).toBe(1);
    expect(await s.incidentsOf('c')).toEqual([]);
  });

  it('las claves de lessonProgress y profile son sus propios campos', async () => {
    const s = await make();
    await s.put('lessonProgress', { lessonId: 'arranque', state: 'passed', bestScore: 90, attempts: 2, lastAttemptAt: 'x', updatedAt: 'x' });
    await s.put('profile', { id: 'local', displayName: 'Ana', updatedAt: 'x' });
    expect((await s.get('lessonProgress', 'arranque'))?.bestScore).toBe(90);
    expect((await s.get('profile', 'local'))?.displayName).toBe('Ana');
    expect(await s.schemaVersion()).toBe(SCHEMA_VERSION);
  });
});

describe('IdbStore · comportamiento propio de IndexedDB', () => {
  it('los datos sobreviven a cerrar y reabrir la base', async () => {
    const f = new IDBFactory();
    const a = await IdbStore.open(f);
    await a.put('sessions', { ...session(1), updatedAt: 'x' } as SessionRecord);
    a.close();
    const b = await IdbStore.open(f);
    expect((await b.getAll('sessions')).length).toBe(1);
  });

  it('se niega a abrir una base de una versión más nueva y no la modifica', async () => {
    const f = new IDBFactory();
    await new Promise<void>((ok, ko) => { const r = f.open('zgz-drivesim', SCHEMA_VERSION + 1); r.onupgradeneeded = () => r.result.createObjectStore('futuro'); r.onsuccess = () => { r.result.close(); ok(); }; r.onerror = () => ko(r.error ?? new Error('x')); });
    await expect(IdbStore.open(f)).rejects.toBeInstanceOf(UnsupportedSchemaError);
    const v = await new Promise<number>((ok) => { const r = f.open('zgz-drivesim'); r.onsuccess = () => { const n = r.result.version; r.result.close(); ok(n); }; });
    expect(v).toBe(SCHEMA_VERSION + 1);
  });

  it('sin IndexedDB lanza StoreUnavailableError y openBestStore cae a memoria avisando', async () => {
    await expect(IdbStore.open(undefined as unknown as IDBFactory)).rejects.toBeInstanceOf(StoreUnavailableError);
    const r = await openBestStore({ open: () => { throw new Error('bloqueado'); } } as unknown as IDBFactory);
    expect(r.store.kind).toBe('memory');
    expect(r.error?.message).toContain('bloqueado');
  });
});

describe('Repository', () => {
  it('guarda un examen con su sesión e incidencias y lo recupera ordenado', async () => {
    const repo = new Repository(new MemoryStore(), clock());
    await repo.saveExamResult(session(1), exam(1), incidents());
    await repo.saveExamResult(session(2), exam(2), []);
    expect((await repo.listSessions()).map((s) => s.id)).toEqual(['s2', 's1']);
    expect((await repo.getExam('e1'))?.report.kind).toBe('zgz-driving-report');
    expect((await repo.incidentsOf('s1')).length).toBe(incidents().length);
    expect((await repo.incidentsOf('s1'))[0]?.sessionId).toBe('s1');
  });

  it('las lecciones conservan la mejor puntuación y no pierden el estado «superada»', async () => {
    const repo = new Repository(new MemoryStore(), clock());
    const a = await repo.recordLessonAttempt('stop', { passed: false, score: 40 });
    expect([a.state, a.attempts, a.bestScore]).toEqual(['in-progress', 1, 40]);
    const b = await repo.recordLessonAttempt('stop', { passed: true, score: 85 });
    expect([b.state, b.attempts, b.bestScore]).toEqual(['passed', 2, 85]);
    const c = await repo.recordLessonAttempt('stop', { passed: false, score: 10 });
    expect([c.state, c.attempts, c.bestScore]).toEqual(['passed', 3, 85]);
    expect(c.passedAt).toBe(b.passedAt);
  });

  it('borrar una sesión borra sus incidencias y exámenes', async () => {
    const repo = new Repository(new MemoryStore(), clock());
    await repo.saveExamResult(session(1), exam(1), incidents());
    await repo.saveExamResult(session(2), exam(2), incidents());
    await repo.deleteSession('s1');
    expect((await repo.listSessions()).map((s) => s.id)).toEqual(['s2']);
    expect(await repo.getExam('e1')).toBeUndefined();
    expect(await repo.incidentsOf('s1')).toEqual([]);
    expect((await repo.incidentsOf('s2')).length).toBeGreaterThan(0);
  });
});

describe('Copia de seguridad (RS-02)', () => {
  const filled = async (): Promise<Repository> => {
    const repo = new Repository(await IdbStore.open(new IDBFactory()), clock());
    for (let i = 1; i <= 5; i++) await repo.saveExamResult(session(i), exam(i), incidents());
    await repo.recordLessonAttempt('arranque', { passed: true, score: 95 });
    return repo;
  };

  it('exporta, vacía, importa y recupera exactamente lo mismo (ida y vuelta sin pérdida)', async () => {
    const repo = await filled();
    const before = await repo.exportData();
    const text = JSON.stringify(await createBackup(before, { appVersion: APP_VERSION, now: new Date('2026-12-20T00:00:00Z') }));
    await repo.wipe();
    expect((await repo.exportData()).sessions).toEqual([]);
    const parsed = await parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.migrated).toBe(false);
    const sum = await repo.importData(parsed.data, 'newest');
    expect(sum.sessions.added).toBe(5);
    const after = await repo.exportData();
    const sort = (d: typeof before) => canonicalize({ ...d, sessions: [...d.sessions].sort((a, b) => a.id.localeCompare(b.id)), incidents: [...d.incidents].sort((a, b) => a.key.localeCompare(b.key)), exams: [...d.exams].sort((a, b) => a.id.localeCompare(b.id)) });
    expect(sort(after)).toBe(sort(before));
  });

  it('detecta cualquier modificación del contenido (checksum) y el checksum ausente', async () => {
    const file = await createBackup((await (await filled()).exportData()), { appVersion: APP_VERSION });
    const tampered = JSON.parse(JSON.stringify(file));
    tampered.data.sessions[0].distanceM = 1;
    const r = await parseBackup(JSON.stringify(tampered));
    expect(r.ok === false && r.code).toBe('checksum-mismatch');
    const { checksum: _c, ...noSum } = file;
    void _c;
    expect((await parseBackup(JSON.stringify(noSum))).ok).toBe(false);
  });

  it('rechaza lo que no es JSON, lo que no es una copia y las versiones más nuevas', async () => {
    expect(await parseBackup('{{')).toMatchObject({ ok: false, code: 'not-json' });
    expect(await parseBackup('{"a":1}')).toMatchObject({ ok: false, code: 'wrong-format' });
    expect(await parseBackup(JSON.stringify({ format: BACKUP_FORMAT, schemaVersion: 'x' }))).toMatchObject({ ok: false, code: 'wrong-format' });
    const f = await createBackup(emptyData(), { appVersion: APP_VERSION });
    expect(await parseBackup(JSON.stringify({ ...f, schemaVersion: SCHEMA_VERSION + 1 }))).toMatchObject({ ok: false, code: 'newer-schema' });
  });

  it('valida la forma de los datos y lista los errores', async () => {
    const bad = { sessions: [{ id: 's', mode: 'x' }], exams: 'no' };
    const f = await createBackup(bad as never, { appVersion: APP_VERSION });
    const r = await parseBackup(JSON.stringify(f));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe('invalid-data');
      expect((r.details ?? []).join('|')).toMatch(/sessions\[0\]/);
    }
    expect(validateData({ sessions: [{ ...session(1), updatedAt: 'x' }, { ...session(1), updatedAt: 'x' }] })).toMatchObject({ ok: false });
  });

  it('el JSON canónico no depende del orden de las claves', () => {
    expect(canonicalize({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(canonicalize({ a: [{ x: 1, y: 2 }], b: 1 }));
  });

  it('una copia de 500 sesiones con examen se exporta e importa íntegra', async () => {
    const d = emptyData();
    for (let i = 0; i < 500; i++) {
      d.sessions.push({ ...session(i), updatedAt: '2026-12-20T00:00:00.000Z' });
      d.exams.push({ ...exam(i), updatedAt: '2026-12-20T00:00:00.000Z' });
    }
    const p = await parseBackup(JSON.stringify(await createBackup(d, { appVersion: APP_VERSION })));
    expect(p.ok && p.data.exams.length).toBe(500);
  });

  describe('fusión por clave', () => {
    const a = { ...emptyData(), sessions: [{ ...session(1), updatedAt: '2026-12-01T00:00:00Z', distanceM: 1 }] };
    const b = { ...emptyData(), sessions: [{ ...session(1), updatedAt: '2026-12-02T00:00:00Z', distanceM: 2 }, { ...session(2), updatedAt: '2026-12-02T00:00:00Z' }] };
    it('newest conserva el más reciente y añade los nuevos', () => {
      const m = mergeData(a, b, 'newest');
      expect(m.data.sessions.find((s) => s.id === 's1')?.distanceM).toBe(2);
      expect(m.summary.sessions).toEqual({ added: 1, updated: 1, kept: 0 });
      expect(mergeData(b, a, 'newest').data.sessions.find((s) => s.id === 's1')?.distanceM).toBe(2);
    });
    it('keep-existing y overwrite', () => {
      expect(mergeData(a, b, 'keep-existing').data.sessions.find((s) => s.id === 's1')?.distanceM).toBe(1);
      expect(mergeData(b, a, 'overwrite').data.sessions.find((s) => s.id === 's1')?.distanceM).toBe(1);
    });
  });
});

describe('Migraciones (mecanismo; aún no hay migraciones reales: v1 es el primer esquema)', () => {
  const reg = { 0: (d: Record<string, unknown>) => ({ ...d, migrado: true }), 1: (d: Record<string, unknown>) => ({ ...d, migrado2: true }) };
  it('encadena los pasos en orden y los informa', () => {
    expect(migrateData({ x: 1 }, 0, 2, reg)).toEqual({ data: { x: 1, migrado: true, migrado2: true }, applied: [0, 1] });
    expect(migrateData({ x: 1 }, 1, 2, reg).applied).toEqual([1]);
    expect(migrateData({ x: 1 }, 2, 2, reg).applied).toEqual([]);
  });
  it('falla si falta un paso, si la versión es más nueva o inválida', () => {
    expect(() => migrateData({}, 0, 2, { 1: reg[1] })).toThrow(MigrationError);
    expect(() => migrateData({}, 3, 2, reg)).toThrow(/más nuevo/);
    expect(() => migrateData({}, -1, 2, reg)).toThrow(/inválida/);
  });
  it('una copia antigua se migra al abrirla (registro inyectado) y se marca como migrada', async () => {
    const data = { sessions: [], exams: [], incidents: [], lessonProgress: [], profile: [] };
    const sum = await createBackup(data as never, { appVersion: '0.0.1' });
    const old = { ...sum, schemaVersion: 0 };
    const p = await parseBackup(JSON.stringify(old), { 0: (d) => d });
    expect(p.ok && p.migrated).toBe(true);
    expect((await parseBackup(JSON.stringify(old), {})).ok).toBe(false);
  });
});

describe('Preferencias (LocalStorage)', () => {
  const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('valores por defecto, ida y vuelta y saneado', () => {
    const s = mem();
    expect(loadPrefs(s)).toEqual(DEFAULT_PREFS);
    expect(savePrefs({ volume: 0.4, speech: false }, s).saved).toBe(true);
    expect(loadPrefs(s)).toMatchObject({ volume: 0.4, speech: false });
    expect(sanitizePrefs({ volume: 9, speechRate: -1, lastRoute: '../x' })).toMatchObject({ volume: 1, speechRate: 0.5, lastRoute: DEFAULT_PREFS.lastRoute });
  });
  it('tolera JSON corrupto, almacenamiento ausente o que lanza', () => {
    const s = mem();
    s.m.set(PREFS_KEY, '{{');
    expect(loadPrefs(s)).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(savePrefs({ volume: 0.2 }, null)).toMatchObject({ saved: false });
    expect(savePrefs({ volume: 0.2 }, { getItem: () => null, setItem: () => { throw new Error('cuota'); } })).toMatchObject({ saved: false });
  });
});

describe('Cuota y persistencia (S-10, lo que el navegador informe)', () => {
  it('informa lo disponible y deja en null lo que no', async () => {
    expect(await getStorageStatus({ persisted: async () => true, estimate: async () => ({ usage: 10, quota: 100 }) })).toEqual({ persisted: true, usageBytes: 10, quotaBytes: 100 });
    expect(await getStorageStatus({})).toEqual({ persisted: null, usageBytes: null, quotaBytes: null });
    expect(await getStorageStatus({ persisted: async () => { throw new Error('x'); } })).toMatchObject({ persisted: null });
    expect(await requestPersistence({ persist: async () => false })).toEqual({ granted: false });
    expect(await requestPersistence({})).toEqual({ granted: null });
    expect(formatBytes(null)).toBe('desconocido');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('Versión', () => {
  it('APP_VERSION coincide con package.json', () => expect(JSON.parse(pkgRaw).version).toBe(APP_VERSION));
});
