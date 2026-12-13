import { expect, test } from 'bun:test';
import { FISH_T, markAt } from '../src/fishart';

test('portrait redraws preserve the body lengths used for school spacing', () => {
  const widths = {
    whale: 22, dolphin: 19, jelly: 15, slim: 13, perch: 13, long: 16, flat: 13, tuna: 16,
    bill: 20, round: 13, squid: 14, glow: 12, levi: 26, crab: 11, eel: 20, puffer: 12,
    angel: 10, shark: 18, ray: 10, carp: 15,
  };
  for (const [shape, rows] of Object.entries(FISH_T)) {
    for (const row of rows) {
      expect(row.length, shape).toBe(widths[shape as keyof typeof widths]);
      expect(row).toMatch(/^[.TMBFEGS]+$/);
    }
  }
});

test('stripes stay visible on fish with an even number of body rows', () => {
  for (const offset of [-.5, .5]) expect(markAt(['stripe', '#fff'], .5, 5, offset, 0)).toBe('#fff');
  expect(markAt(['stripe', '#fff'], .5, 5, 1.5, 0)).toBeNull();
});
