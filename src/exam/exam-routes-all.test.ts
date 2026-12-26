import { describe, expect, it } from 'vitest';
import { gridWorld } from '../sim-core/traffic/testing.ts';
import { ExamController } from './controller.ts';
import { EXAM_MIN_SECONDS, EXAM_ROUTES } from './exam-route.ts';
import { VirtualExaminer } from './examiner.ts';
import { KinematicHarness, SimpleDriver, runExam } from './testing.ts';

const { net, sig } = gridWorld();
describe('Las tres rutas oficiales completan un examen limpio de ≥ 25 min (arnés cinemático)', () => {
  for (const spec of EXAM_ROUTES.filter((r) => r.official)) {
    it(`${spec.id}`, () => {
      const h = new KinematicHarness(net, sig, new VirtualExaminer(net, spec).route.route);
      const c = new ExamController(h, net, spec, { speech: { available: false, speak() {}, cancel() {}, configure() {} }, seed: 2 });
      const d = new SimpleDriver(h, c.examiner);
      c.begin();
      c.submitChecks(c.checks.map((q) => q.correct));
      runExam(h, d, () => { if (h.route !== c.examiner.route.route && c.examiner.route.route.ids.length > 1) h.setRoute(c.examiner.route.route); c.tick(); }, () => c.phase === 'done', 4000);
      const r = c.result();
      expect(r, spec.id).not.toBeNull();
      expect(r!.report.incidents.map((i) => `${i.ruleId}@${Math.round(i.simTime)}`)).toEqual([]);
      expect(r!.endReason).toBe('route-complete');
      expect(r!.durationSeconds).toBeGreaterThanOrEqual(EXAM_MIN_SECONDS);
      expect(r!.report.verdict).toBe('APTO');
    }, 240_000);
  }
});
