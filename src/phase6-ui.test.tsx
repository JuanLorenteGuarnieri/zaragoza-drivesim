import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { saveExam } from './exam/save.ts';
import type { ExamResult } from './exam/controller.ts';
import { Evaluator, DGT_2026_12 } from './sim-core/index.ts';
import { saveLessonAttempt } from './practice/save.ts';
import { LESSONS } from './practice/lessons.ts';
import { Repository } from './storage/repository.ts';
import { MemoryStore } from './storage/store.ts';
import { parseHashRoute as parseRoute } from './lab/route.ts';
import ExamPage from './exam/ExamPage.tsx';
import HistoryPage from './history/HistoryPage.tsx';
import PracticePage from './practice/PracticePage.tsx';
import LabPage from './lab/LabPage.tsx';
import HomePage from './HomePage.tsx';

describe('Fase 6 · páginas (renderizado en servidor, sin efectos)', () => {
  it.each([['examen', ExamPage, 'Simulacro de examen práctico'], ['prácticas', PracticePage, 'Prácticas guiadas'], ['historial', HistoryPage, 'Historial y progreso'], ['banco de pruebas', LabPage, 'Banco de pruebas'], ['portada', HomePage, 'Simulacro de examen']] as const)('%s se pinta sin errores', (_n, Page, text) => {
    const html = renderToString(<Page />);
    expect(html).toContain(text);
  });

  it('el examen avisa de que no es oficial y oculta los ajustes y las faltas en tiempo real', () => {
    const html = renderToString(<ExamPage />);
    expect(html).toContain('Prueba formativa. No es un examen oficial');
    expect(html).not.toContain('aria-label="Ajustes"');
    expect(html).toContain('Empezar examen');
    expect(html).not.toContain('Evaluación de conducción · criterios');
  });

  it('las prácticas listan las 8 lecciones', () => {
    const html = renderToString(<PracticePage />);
    for (const l of LESSONS) expect(html).toContain(l.title);
  });

  it('las rutas nuevas se reconocen', () => {
    expect(parseRoute('#/exam')).toBe('exam');
    expect(parseRoute('#/practice')).toBe('practice');
    expect(parseRoute('#/history')).toBe('history');
    expect(parseRoute('#/lab')).toBe('lab');
    expect(parseRoute('#/nada')).toBe('home');
  });
});

describe('Fase 6 · guardado de resultados', () => {
  const result = (): ExamResult => ({ routeId: 'grid-a', endReason: 'route-complete', completedRoute: true, report: new Evaluator(DGT_2026_12, { mode: 'exam' }).finish(1600), durationSeconds: 1600, distanceM: 9000, startedAt: '2026-12-20T10:00:00.000Z', seed: 7 });
  it('un examen se guarda como sesión + examen + incidencias y se recupera', async () => {
    const repo = new Repository(new MemoryStore());
    await saveExam(repo, result(), { session: 's1', exam: 'e1' });
    expect((await repo.listSessions())[0]).toMatchObject({ id: 's1', mode: 'exam', scenario: 'grid', routeId: 'grid-a', seed: 7 });
    expect((await repo.getExam('e1'))?.verdict).toBe('APTO');
  });
  it('un intento de lección guarda la sesión y el progreso (mejor puntuación, superada)', async () => {
    const repo = new Repository(new MemoryStore());
    const l = LESSONS[0]!;
    const st = { criteria: [], passed: true, timedOut: false, score: 90, seconds: 120 };
    const p = await saveLessonAttempt(repo, l, st, { id: 's9', startedAt: '2026-12-20T10:00:00.000Z', distanceM: 123.4, rulesVersion: 'dgt-2026-12' });
    expect(p).toMatchObject({ lessonId: 'arranque', state: 'passed', bestScore: 90, attempts: 1 });
    expect((await repo.listSessions())[0]).toMatchObject({ mode: 'practice', lessonId: 'arranque', distanceM: 123 });
  });
});
