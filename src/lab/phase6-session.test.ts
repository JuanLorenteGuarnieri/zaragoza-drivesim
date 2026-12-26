import { describe, expect, it } from 'vitest';
import { ExamController } from '../exam/controller.ts';
import { EXAM_ROUTES } from '../exam/exam-route.ts';
import { LESSONS, lessonById } from '../practice/lessons.ts';
import { LessonRunner } from '../practice/runner.ts';
import { saveLessonAttempt } from '../practice/save.ts';
import { NO_CONTROLS } from '../sim-core/index.ts';
import type { DriverControls } from '../sim-core/index.ts';
import { Repository } from '../storage/repository.ts';
import { MemoryStore } from '../storage/store.ts';
import { LabSession, townViewAssets } from './session.ts';
import type { LabSettings } from './session.ts';

const base: LabSettings = { clutchReleaseSeconds: 1, clutchBiteSeconds: 2.5, takeOffAssist: true, requireClutchToShift: true, antiStall: false, gradePercent: 0 };
const exam: LabSettings = { ...base, grid: true, trafficVehicles: 20, trafficPedestrians: 10, environment: 'day' };
const run = (s: LabSession, seconds: number, ctl: DriverControls, cfg: LabSettings, each?: () => void): void => {
  for (let k = 0; k < seconds * 30; k++) {
    s.frame(1 / 30, ctl, cfg);
    each?.();
  }
};
const spec = EXAM_ROUTES[3]!;

describe('Examen con la sesión real del simulador como anfitrión (ExamHost)', () => {
  const make = () => {
    const s = new LabSession();
    run(s, 0.2, NO_CONTROLS, exam);
    const said: string[] = [];
    const ctl = new ExamController(s, townViewAssets(true).network, spec, { speech: { available: true, speak: (t: string) => void said.push(t), cancel: () => {}, configure: () => {} }, seed: 4 });
    return { s, ctl, said };
  };

  it('la sesión ofrece la observación del examinador (carril, posición) y la hora de simulación', () => {
    const { s } = make();
    const o = s.observation();
    expect(o).not.toBeNull();
    expect(o!.laneId).toBe('H1_2f');
    expect(o!.connectionId).toBeNull();
    expect(s.simTime()).toBeGreaterThan(0.1);
    expect(new LabSession().observation()).toBeNull(); // fuera de la vía no hay examinador
  });

  it('fallar una pregunta previa llega al evaluador de la sesión como falta 1.1; empezar reinicia la evaluación en modo examen', () => {
    const { s, ctl, said } = make();
    ctl.begin();
    expect(said[0]).toMatch(/examinador virtual/);
    ctl.submitChecks(ctl.checks.map((q) => (q.correct + 1) % 4));
    expect(ctl.phase).toBe('driving');
    run(s, 0.3, NO_CONTROLS, exam, () => ctl.tick());
    expect(s.incidents().map((i) => i.ruleId)).toContain('1.1-L1');
    expect(s.finishReport()?.mode).toBe('exam');
    expect(said.some((t) => /incorpórese/.test(t))).toBe(true);
  });

  it('abandonar da un resultado con el informe de la sesión y sin incidencias si se contestó bien', () => {
    const { s, ctl } = make();
    ctl.begin();
    ctl.submitChecks(ctl.checks.map((q) => q.correct));
    run(s, 4, NO_CONTROLS, exam, () => ctl.tick());
    ctl.abort();
    const r = ctl.result();
    expect(r).not.toBeNull();
    expect(r).toMatchObject({ endReason: 'aborted', completedRoute: false, routeId: 'grid-mini' });
    expect(r!.durationSeconds).toBeGreaterThan(3);
    expect(r!.report.meetsMinimumDuration).toBe(false);
    expect(r!.report.incidents.filter((i) => i.ruleId === '1.1-L1')).toEqual([]);
  });

  it('el examinador de la sesión ve avanzar el coche: si se mueve por la calle, no se cierra solo antes de tiempo', () => {
    const { s, ctl } = make();
    ctl.begin();
    ctl.submitChecks(ctl.checks.map((q) => q.correct));
    run(s, 6, NO_CONTROLS, exam, () => {
      s.vehicle.chassis.setRolling(6);
      ctl.tick();
    });
    expect(ctl.phase).toBe('driving');
    expect(ctl.examiner.progress().elapsedS).toBeGreaterThan(5);
  });
});

describe('Lecciones con la sesión real', () => {
  it('«Cambios de marcha» se supera con seis cambios correctos mientras rueda el coche, y el intento se guarda', async () => {
    const lesson = lessonById('cambios')!;
    const s = new LabSession();
    run(s, 0.2, NO_CONTROLS, base);
    s.restartEvaluation('practice');
    const runner = new LessonRunner(lesson);
    const clutch: DriverControls = { ...NO_CONTROLS, clutchKey: true };
    let st = runner.update(s.lessonFrame());
    const gears = [1, 2, 1, 2, 1, 2, 1];
    for (const g of gears) {
      s.vehicle.chassis.setRolling(2.2);
      run(s, 0.4, clutch, base, () => void (st = runner.update(s.lessonFrame())));
      s.requestGear(g);
      run(s, 0.3, clutch, base, () => void (st = runner.update(s.lessonFrame())));
    }
    expect(st.criteria.find((c) => c.id === 'ok')?.current).toBeGreaterThanOrEqual(6);
    expect(st.criteria.find((c) => c.id === 'fail')?.met).toBe(true);
    expect(st.passed).toBe(true);
    const repo = new Repository(new MemoryStore());
    const p = await saveLessonAttempt(repo, lesson, st, { id: 'sl', startedAt: '2026-12-20T10:00:00.000Z', distanceM: s.distanceM(), rulesVersion: 'dgt-2026-12' });
    expect(p.state).toBe('passed');
    expect((await repo.listLessonProgress())[0]?.lessonId).toBe('cambios');
  });

  it('un cambio rechazado por no pisar el embrague cuenta como fallo y rompe el criterio', () => {
    const s = new LabSession();
    run(s, 0.2, NO_CONTROLS, base);
    const runner = new LessonRunner(lessonById('cambios')!);
    runner.update(s.lessonFrame());
    run(s, 0.3, { ...NO_CONTROLS, clutchKey: true }, base);
    s.requestGear(1);
    run(s, 1.5, NO_CONTROLS, base); // embrague suelto
    s.requestGear(2);
    run(s, 0.1, NO_CONTROLS, base);
    const st = runner.update(s.lessonFrame());
    expect(st.criteria.find((c) => c.id === 'fail')).toMatchObject({ current: 1, met: false });
  });

  it('las lecciones del pueblo se miden con la vía; las del llano fuera de ella', () => {
    const s = new LabSession();
    run(s, 0.2, NO_CONTROLS, { ...base, town: true });
    expect(s.lessonFrame().road).toBeDefined();
    const f = new LabSession();
    run(f, 0.2, NO_CONTROLS, base);
    expect(f.lessonFrame().road).toBeUndefined();
    expect(LESSONS.every((l) => l.scenario === 'flat' || l.scenario === 'town')).toBe(true);
  });
});
