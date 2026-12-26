import { describe, expect, it } from 'vitest';
import { CityDrive, type CityData } from './drive.ts';

const idle = { throttleKey: false, brakeKey: false, clutchKey: false, throttleAnalog: null, brakeAnalog: null, clutchAnalog: null, starter: false, steerLeftKey: false, steerRightKey: false, steerAnalog: null };
function go(d: CityDrive): void {
  if (d.driver.parkingBrake) d.driver.toggleParkingBrake();
  for (let i = 0; i < 60; i++) d.step(1 / 60, { ...idle, clutchKey: true });
  d.shift(1);
  for (let i = 0; i < 480; i++) d.step(1 / 60, { ...idle, throttleKey: i > 60 && i < 240 });
}

describe('CityDrive', () => {
  it('avanza por la calle y choca contra una fachada', () => {
    const d = new CityDrive();
    d.add('a', { roads: [{ pts: [[0, 0], [2000, 0]], type: 'residential' }], buildings: [{ pts: [[80, -100], [100, -100], [100, 100], [80, 100], [80, -100]] }] });
    expect(d.spawn(0, 0)).toBe(true);
    go(d);
    expect(d.car.chassis.x).toBeGreaterThan(2);
    expect(d.car.chassis.x).toBeLessThan(8);
  });

  const files = import.meta.glob<CityData>('../../public/city/{3_-2,3_-1,2_-2,2_-1,4_-2}.json', { eager: true, import: 'default' });
  if (Object.keys(files).length === 0) {
    it.skip('arranca en una calle de los datos reales (sin datos geograficos versionados, public/city/ esta en .gitignore)', () => {});
  } else {
    it('arranca en una calle de los datos reales', () => {
      const d = new CityDrive();
      for (const [k, v] of Object.entries(files)) d.add(k, v);
      expect(d.spawn(3526, -1632)).toBe(true);
      const { x, y } = d.car.chassis;
      go(d);
      expect(Math.hypot(d.car.chassis.x - x, d.car.chassis.y - y)).toBeGreaterThan(2);
    });
  }
});
