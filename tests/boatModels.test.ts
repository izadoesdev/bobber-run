import { expect, test } from 'bun:test';
import { BOATS } from '../src/econ';
import { BOAT_MODELS, decorate, enamel, M, oarGeom, OAR, PLAIN } from '../src/models';
import { RGB } from '../src/voxel';

const fitted = {
  ...PLAIN, paint: 'kingfisher', plate: 3, prop: 3, lantern: 3, sonar: 3, rod: 3, ice: 3, tackle: 3,
  net: 3, radio: 3, anchor: 3, hold: 3, pile: 3, deckhand: 3, cook: 3, quarter: 3, bilge: 3, reel: 3,
  pet: 1, pots: 3, harpoon: 1, bell: 1, cannon: 3, swivel: 1, mortar: 1, kegs: 3, ram: 1,
};

for (const boat of BOATS) {
  test(`${boat.name}: paint and plating preserve the superstructure and base model`, () => {
    const model = BOAT_MODELS[boat.id], original = model.vox.d.slice();
    const plain = decorate(boat.id, PLAIN);
    const painted = decorate(boat.id, { ...PLAIN, paint: 'crimson' });
    const plated = decorate(boat.id, { ...PLAIN, plate: 2 });
    const both = decorate(boat.id, { ...PLAIN, paint: 'crimson', plate: 2 });
    // The rim rises above outlineZ at the bow. Check the actual surface instead
    // of excluding the raised section from purchased paint.
    const sides = enamel(model.hull), crimson = painted.d[plain.d.indexOf(sides)];
    expect(RGB[crimson][1]).toEqual([232, 66, 79]);
    expect(plain.d.slice(3 * plain.nu * plain.nv)).toEqual(plated.d.slice(3 * plain.nu * plain.nv));
    expect(plain.d).not.toEqual(plated.d);
    expect(plated.d).toContain(M.ironp);
    expect(plain.d.every((m, i) => painted.d[i] === (m === sides ? crimson : m))).toBe(true);
    expect(plated.d.every((m, i) => both.d[i] === (m === sides ? crimson : m))).toBe(true);
    const rim = new Set<number>();
    both.each((u, v, z, m) => { if (m === crimson && !both.get(u, v, z + 1)) rim.add(u); });
    expect(rim.size).toBeGreaterThan(1.5 * boat.L);
    expect(rim.size).toBe(Math.max(...rim) - Math.min(...rim) + 1);
    expect(model.vox.d).toEqual(original);
    expect(plain.rad).toBeGreaterThan(0);
    expect(plain.n.length).toBe(plain.d.length * 3);
  });

  test(`${boat.name}: the cat and each new layer of catch fit on a crowded deck`, () => {
    let last = -1;
    for (let pile = 0; pile <= 3; pile++) {
      const { d } = decorate(boat.id, { ...fitted, pile });
      expect(d).toContain(M.cat);
      expect(d).toContain(M.catd);
      // The cooler lid shares this pigment, so compare adjacent levels.
      const count = d.reduce((n, m) => n + Number(m === M.fishm), 0);
      expect(count).toBeGreaterThan(last);
      last = count;
    }
  });
}

test('both oars keep white tips, a coral band and their full stroke reach', () => {
  const { lines, points } = oarGeom(0);
  expect(lines.filter(l => l.wide && l.col === RGB[M.redp][1])).toHaveLength(2);
  for (const side of [-1, 1]) {
    const tip = points.find(pt => pt.p[1] === side * OAR.reach);
    expect(tip?.p[0]).toBe(OAR.sweep);
    expect(tip?.col).toEqual(RGB[M.white][2]);
  }
});

test('the upgraded launch replaces its single outboard with two mounted engines', () => {
  const plain = decorate('launch', PLAIN), upgraded = decorate('launch', { ...PLAIN, prop: 3 });
  expect(plain.get(-17, 0, 8)).toBe(M.white);
  expect(upgraded.get(-17, 0, 8)).toBe(0);
  for (const side of [-3, 3]) {
    expect(upgraded.get(-17, side, 8)).toBe(M.white);
    expect(upgraded.get(-17, side, 1)).toBe(M.iron);
    expect(upgraded.get(-15, side, 5)).toBe(M.iron);
  }
});

test('the trawler gantry is supported on both sides of its working deck', () => {
  const boat = BOAT_MODELS.trawler.vox;
  for (const side of [-6, 6]) {
    expect(boat.get(6, side, 5)).not.toBe(0);
    for (let z = 6; z <= 22; z++) expect(boat.get(6, side, z)).toBe(M.orange);
  }
  expect(boat.get(6, 0, 23)).toBe(M.orange);
});
