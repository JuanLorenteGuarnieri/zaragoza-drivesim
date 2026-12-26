import { expect, it } from 'vitest';
import { junctions, stopLines, type Road } from './lanes.ts';

it('adelanta la línea de detención y agrupa las fases de un cruce', () => {
  const roads: Road[] = [{ pts: [[-500, 0], [0, 0], [500, 0]], type: 'residential' }, { pts: [[0, -500], [0, 0], [0, 500]], type: 'residential' }];
  const { lines } = stopLines(roads, [{ p: [0, 0], type: 'traffic_signals' }]);
  expect(lines).toHaveLength(4);
  for (const l of lines) expect(Math.hypot(l.x, l.y)).toBeCloseTo(4.75);
  expect(lines.filter((l) => l.group === 1)).toHaveLength(2);
  expect(junctions(roads)).toHaveLength(1);
});
