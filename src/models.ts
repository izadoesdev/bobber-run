// Voxel models: rowboat (with animated oars), sailing and steam boats, and the floating crate (landmarks are in landmarks.ts).
// Boats are decorated with the player's fitted gear (decorate) and either rendered to sprites (boatFrame, for the UI)
// or meshed for the GL renderer (gl/meshes).
import { Vox, mat, RGB, EMISSIVE, renderVox, type Vec3, type VoxFrame, type VoxLine, type VoxPoint } from './voxel';
import { hash01, fnv1a } from './noise';
import { smooth01 } from './config';
import { PAINTS } from './econ';
import type { BoatId } from './types';
import { GREY_PAINT, NAVY_PAINT, NAVY_TRIM, STEEL_BOOT, WHITE_PAINT, navyVox } from './pirateships';   // a cycle: pirateships builds on this file, so both are only read lazily

/** Shared materials (ids into voxel RGB). */
export const M = {
  cat: mat(['#b6cbfa', '#eff3ff', '#fffefc']), catd: mat(['#b74438', '#ff823c', '#ffb275']),
  bottom: mat(['#441f48', '#832c52', '#b4415e']), paint: mat(['#a33250', '#ff604d', '#ff9d78']), stripe: mat(['#272443', '#43458d', '#777dce']),
  gun: mat(['#834754', '#e99450', '#ffcb76']), floor: mat(['#653751', '#b35846', '#e99450']), lining: mat(['#73384b', '#c47044', '#ffac5d']),
  seat: mat(['#834754', '#e99450', '#ffcb76']), coat: mat(['#292345', '#43458d', '#6876ce']), skin: mat(['#ad5263', '#ffad79', '#ffdb91']),
  pants: mat(['#292345', '#46335b', '#834754']), hat: mat(['#c16b22', '#ffb728', '#ffe777']), oar: mat(['#834754', '#e99450', '#ffcb76']),
  blade: mat(['#b6cbfa', '#eff3ff', '#fffefc']), tip: mat(['#b6cbfa', '#eff3ff', '#fffefc']), boot: mat(['#17162d', '#2d264a', '#53496d']),
  stone: mat(['#53496d', '#8178a1', '#b8b3cc']), white: mat(['#b6cbfa', '#eff3ff', '#fffefc']), redp: mat(['#a33250', '#ff604d', '#ff9d78']),
  iron: mat(['#17162d', '#2d264a', '#53496d']), glass: mat(['#e99450', '#ffbe4b', '#fff986'], true), roof: mat(['#82264c', '#e8424f', '#ff927d']),
  plank: mat(['#834754', '#e99450', '#ffcb76']), plank2: mat(['#73384b', '#c47044', '#ffac5d']), post: mat(['#292345', '#46335b', '#834754']),
  wet: mat(['#4c274f', '#834754', '#b75f4f']), wetp: mat(['#294668', '#527084', '#87b6ba']), flag: mat(['#d87c2c', '#ffd957', '#fff598']),
  window: mat(['#302957', '#4076b7', '#8ee6ff']), door: mat(['#4c274f', '#834754', '#b75f4f']), crate: mat(['#834754', '#e99450', '#ffcb76']),
  band: mat(['#73384b', '#c47044', '#ffac5d']), lamp: mat(['#ffbe4b', '#fff986', '#fffdc0'], true), grassm: mat(['#19755e', '#2da659', '#66ca41']),
  skiff: mat(['#a33250', '#ff604d', '#ff9d78']), navy: mat(['#272443', '#43458d', '#777dce']), trawl: mat(['#14465e', '#167e80', '#30c69d']),
  launch: mat(['#156365', '#30c69d', '#93f2cc']), sailSeam: mat(['#9293bd', '#b6cbfa', '#d5eeff']),
  sail: mat(['#b6cbfa', '#eff3ff', '#fffefc']), net: mat(['#123e59', '#156365', '#30c69d']), orange: mat(['#b74438', '#ff823c', '#ffb275']),
  copper: mat(['#73384b', '#c47044', '#ffac5d']), ironp: mat(['#53496d', '#65628e', '#b8b3cc']), steel: mat(['#65628e', '#b8b3cc', '#d5eeff']),
  gilt: mat(['#9f5425', '#e49b38', '#fff598']), sailred: mat(['#a33250', '#ff604d', '#ff9d78']), fishm: mat(['#26407c', '#8ee6ff', '#f4fffc']),
  tackle: mat(['#156365', '#30c69d', '#93f2cc']), rope: mat(['#b76544', '#ffcb76', '#fff0b7']), ropeD: mat(['#4c274f', '#834754', '#b75f4f']),
  // big ships: each hull and waterline band has its own material so paint and plating only touch those
  schoon: mat(['#1d3257', '#195963', '#2e9d9f']), schband: mat(['#d87c2c', '#ffd957', '#fff598']),
  coal: mat(['#17162d', '#2d264a', '#53496d']), dred: mat(['#82264c', '#e8424f', '#ff927d']), buff: mat(['#b76544', '#ffcb76', '#fff0b7']),
  fhull: mat(['#272443', '#3459ac', '#6285dd']), fband: mat(['#9f5425', '#e49b38', '#fff598']), fdeck: mat(['#345782', '#5d98a5', '#93d6cd']),
  navr: mat(['#82264c', '#ff604d', '#ff9d78'], true), navg: mat(['#156365', '#30c69d', '#93f2cc'], true),
  // pirates: black canvas and the bone of a skull
  sailblk: mat(['#17162d', '#2d264a', '#53496d']), sailblkS: mat(['#17162d', '#201c39', '#353050']), bone: mat(['#dfb479', '#fff0b7', '#fffefc']),
};
const PAINT_MAT: Record<string, number> = Object.fromEntries(PAINTS.flatMap(p => p.ramp ? [[p.id, mat(p.ramp)]] : []));
// The same colour can be paint on a hull, cloth on a sail or enamel on a cabin.
// Give each finish its own material id so a paint job never needs a height cutoff.
function finish() {
  const ids = new Map<number, number>();
  return (base: number): number => {
    let id = ids.get(base);
    if (id === undefined) {
      id = RGB.push(RGB[base]) - 1;
      ids.set(base, id);
    }
    return id;
  };
}
export const enamel = finish();
const waterline = finish();
const wing = mat(['#ce5936', '#ff9646', '#ffcb76']);
const butter = mat(['#eda74e', '#ffd957', '#fff0b7']);

/** hair and eyes for the people aboard */
export const HAIR = mat(['#402341', '#663345', '#914750']), EYE = mat(['#17162d', '#292345', '#353154']);

// ---------- rowboat ----------
const HZ = 5;
const BOAT = new Vox(-17, 17, -10, 10, 15);
(() => {
  const B = BOAT;
  const { hw } = buildHull(B, { HL: 14, HB: 6.2, HZ, paint: M.paint, stripe: M.stripe, sternPow: 9, rake: 0.14 });
  // Two thick slats with a butter edge; leave the footwell open to the bow.
  for (const start of [-10, 0]) for (let u = start; u <= start + 2; u++) {
    const h = Math.floor(hw(u, 4) - 1.1);
    B.box(u, u, -h, h, 4, 4, u === start ? M.buff : M.seat);
    if (u === start + 1) for (const s of [-1, 1]) B.set(u, s * (h - 1), 4, M.ropeD);
  }
  // A little coil on the aft thwart, with the free end tucked under the gunwale.
  for (let u = -10; u <= -8; u++) for (let v = -2; v <= 0; v++)
    if (u !== -9 || v !== -1) B.set(u, v, 5, M.rope);
  B.box(-10, -10, 1, 3, 5, 5, M.rope);
  B.set(-10, 3, 6, M.gilt);
  B.box(7, 8, -1, 1, 2, 4, M.seat);
  B.box(10, 11, 0, 0, 2, 5, M.seat);
  B.box(10, 11, -1, 1, 6, 6, M.plank);
  B.set(11, 0, 7, M.gilt);
  // the rower faces the bow (the way you travel) and pushes the oars from locks just in front of him
  for (const v of [-6, 6]) { B.set(4, v, 6, M.post); B.set(4, v, 7, M.gilt); }
  B.box(0, 2, -2, 2, 5, 8, M.coat); for (const v of [-3, 3]) { B.box(1, 1, v, v, 6, 8, M.coat); B.set(2, v, 6, M.skin); }   // sleeves, hands on the oars
  B.box(0, 2, -2, 2, 8, 8, M.stripe);                                                                                       // a collar
  B.box(0, 2, -1, 1, 9, 10, M.skin); B.box(0, 0, -1, 1, 9, 10, HAIR);
  B.set(2, -1, 10, EYE); B.set(2, 1, 10, EYE); B.set(3, 0, 10, M.skin); B.box(2, 3, -1, 1, 9, 9, HAIR); B.set(3, 0, 9, M.skin);   // eyes, nose, beard
  // Always a sunny sou'wester. A captain's personal colour goes around the crown.
  for (let u = -2; u <= 4; u++) for (let v = -3; v <= 3; v++) {
    if (Math.hypot(u - 1, v) <= 3.4) B.set(u, v, 11, M.hat);
    if (Math.hypot(u - 1, v) <= 2.3) { B.set(u, v, 12, M.redp); B.set(u, v, 13, M.hat); }
  }
  B.box(0, 1, -1, 0, 13, 13, M.flag);
  for (const v of [-2, -1, 1, 2]) { B.box(3, 5, v, v, 5, 5, M.pants); B.set(6, v, 3, M.boot); B.set(6, v, 4, M.pants); B.set(6, v, 5, M.pants); }
  B.finalize();
})();
const BOAT_RAD = 22;
/** rowboat oar geometry: the oarlock position, how far out the blade reaches, and the fore-aft sweep of a stroke */
export const OAR = { lockU: 4, lockV: 6, lockZ: 7, reach: 19, sweep: 8 };
/** Blade [u, z] at stroke phase ph in [0, 1): the first half pulls it aft through the water, the second lifts it forward. */
function bladeAt(ph: number): [number, number] {
  if (ph < 0.5) return [OAR.sweep - 2 * OAR.sweep * smooth01(ph / 0.5), 0.3];
  const q = (ph - 0.5) / 0.5;
  return [-OAR.sweep + 2 * OAR.sweep * smooth01(q), 0.3 + 3.6 * Math.sin(Math.PI * q)];
}
/** sprite headings per turn, oar stroke poses, and the extra pose index for oars shipped (stowed) */
export const NA = 96, NP = 12, SHIPPED = NP;
// each side has its own stroke pose (sgn -1 = port/left, +1 = starboard/right), so a turn can pull one oar
export function oarGeom(pose: number, lvl = 0, poseR = pose, coat = M.coat): { lines: VoxLine[]; points: VoxPoint[] } {
  const lines: VoxLine[] = [], points: VoxPoint[] = [];
  for (const sgn of [-1, 1]) {
    const ps = sgn < 0 ? pose : poseR;
    let Hd: Vec3, B: Vec3, BS: Vec3;               // handle, blade tip, where the shaft meets the blade
    if (ps === SHIPPED) {
      Hd = [3, sgn * 3.5, 6.6]; B = [-13, sgn * 6, 5.8]; BS = [-8, sgn * 5.2, 6];
    } else {
      const [bu, bz] = bladeAt(ps / NP), O: Vec3 = [OAR.lockU, sgn * OAR.lockV, OAR.lockZ];
      B = [bu, sgn * OAR.reach, bz];
      Hd = [O[0] + (O[0] - B[0]) * 0.3, O[1] + (O[1] - B[1]) * 0.3, O[2] + (O[2] - B[2]) * 0.3];
      const dl = Math.hypot(B[0] - O[0], B[1] - O[1], B[2] - O[2]);
      BS = [B[0] - (B[0] - O[0]) / dl * 5, B[1] - (B[1] - O[1]) / dl * 5, B[2] - (B[2] - O[2]) / dl * 5];
    }
    const band = (t: number): Vec3 => [BS[0] + t * (B[0] - BS[0]), BS[1] + t * (B[1] - BS[1]), BS[2] + t * (B[2] - BS[2])];
    lines.push(
      { a: Hd, b: BS, col: RGB[lvl >= 2 ? M.post : M.oar][sgn < 0 ? 2 : 1] },
      { a: BS, b: band(0.3), col: RGB[M.blade][2], wide: true },
      { a: band(0.3), b: band(0.74), col: RGB[lvl >= 3 ? M.gilt : lvl >= 1 ? M.stripe : M.redp][1], wide: true },
      { a: band(0.74), b: B, col: RGB[M.tip][2], wide: true },
    );
    points.push({ p: B, col: RGB[M.tip][2] });
    if (ps !== SHIPPED) {                          // the rower's arm and hand on the handle
      lines.push({ a: [1, sgn * 3, 7.5], b: Hd, col: RGB[coat][sgn < 0 ? 2 : 1] });
      points.push({ p: Hd, col: RGB[M.skin][2] });
    }
  }
  return { lines, points };
}

// generic planked hull; deckFrom: u beyond which the hull is decked over at the gunwale
// sternPow > 4 gives a fuller stern; transom (a fraction of HL) cuts the stern off square
export interface HullSpec {
  /** half-length, half-beam and gunwale height */
  HL: number; HB: number; HZ: number;
  /** hull side, waterline band and gunwale materials */
  paint: number; stripe?: number; gun?: number;
  deckFrom?: number; deckZ?: number; floorMat?: number; sternPow?: number; transom?: number;
  /** entry -1 is a blunt wedge, 0 a round working bow, 1 a sharp V; rake is how far the stem leans out at the top */
  entry?: number; rake?: number;
  /** Fraction of the foredeck that stays full beam to carry a wide deckhouse. */
  shoulder?: number;
  /** a boot stripe just above the waterline, and the flush deck's material (planks if unset) */
  boot?: number; deckMat?: number;
  /** dark plank seams across the floor (a steel deck has none), and the inside of the bulwarks */
  seams?: boolean; lining?: number;
}
/** hull half-width at (u, z) (negative outside the hull's length), and the gunwale height at u */
interface Hull { hw: (u: number, z: number) => number; top: (u: number) => number }
export function buildHull(V: Vox, { HL, HB, HZ, paint, stripe = M.paint, gun = M.white, deckFrom = 99, deckZ = 1, floorMat = M.floor, sternPow = 4, transom = 0, entry = 0, shoulder = 0, rake = 0.22, boot, deckMat, seams = floorMat !== M.steel, lining = M.lining }: HullSpec): Hull {
  const len = (z: number) => HL * (1 - rake + rake * Math.min(z, HZ) / HZ), tail = transom ? -HL * transom : -1e9;
  const hw = (u: number, z: number) => {
    const zf = Math.min(z, HZ) / HZ, t = u / len(z);
    if (t > 1 || t < -1) return -1;
    const bow = Math.max(0, (t - shoulder) / (1 - shoulder));
    const b = t >= 0 ? HB * Math.pow(1 - Math.pow(bow, 2 - entry), 0.6 + 0.4 * entry) : HB * Math.pow(1 - Math.pow(-t, sternPow), 0.45);
    return b * (0.45 + 0.55 * zf);
  };
  // sheer: the gunwale steps up toward the bow and at the very stern
  const top = (u: number) => HZ + (u > HL * 0.5 ? 1 : 0) + (u > HL * 0.8 ? 1 : 0) + (u < -HL * 0.86 ? 1 : 0);
  const body = enamel(paint), belt = waterline(boot ?? stripe);
  const rim = HB > 4 ? 2 : 1;
  for (let z = 0; z <= HZ + 2; z++) for (let u = -Math.floor(HL); u <= HL; u++) {
    const zt = top(u), h = hw(u, z);
    if (z > zt || h < 0 || u < tail) continue;
    const edge = Math.floor(h + 0.3);
    const end = Math.min(len(z) - Math.abs(u), u - tail);
    for (let v = -edge; v <= edge; v++) {
      const inset = Math.min(edge - Math.abs(v), end);
      let m: number;
      if (inset < rim) {
        // The outer two steps are always enamel, even at the raised stem.
        m = z <= 1 ? M.bottom : z === 2 ? belt : body;
      } else if (z === zt && inset < rim + 1) m = gun;
      else if (z === zt && u > deckFrom) m = deckMat ?? M.plank;
      else if (inset < rim + 1) m = lining;
      // A sealed deck needs no hidden internal faces between the floor and roof.
      else if (deckFrom < -HL && z > deckZ && HZ >= 6) m = floorMat;
      else if (z <= deckZ) m = seams && z === deckZ && (v + 100) % 5 === 0 ? M.plank2 : floorMat;
      else continue;
      V.set(u, v, z, m);
    }
  }
  return { hw, top };
}
/** A red and white life ring on a wall facing +v or -v at (u, z). */
function lifeRing(V: Vox, u: number, v: number, z: number): void {
  for (let du = -1; du <= 1; du++) for (let dz = -1; dz <= 1; dz++) if (du || dz) V.set(u + du, v, z + dz, (du + dz + 4) % 2 ? M.white : M.redp);
}
// boats other than the rowboat are built the first time they're shown, not when the game loads
function lazyVox(build: () => Vox): () => Vox { let v: Vox | null = null; return () => v ??= build(); }
/**
 * A sailor standing on deck at layer z, facing the bow (+u): boots, trousers, a belted coat with sleeves and hands, a
 * face with eyes, hair at the back and a red knitted cap with a white bobble, which is what you see of them from above
 * and reads on any deck; nine voxels tall.
 */
function sailor(V: Vox, u: number, z: number, coat: number = M.coat): void {
  for (const v of [-1, 1]) { V.set(u, v, z, M.boot); V.set(u + 1, v, z, M.boot); V.box(u, u + 1, v, v, z + 1, z + 2, M.pants); }
  V.box(u, u + 1, -1, 1, z + 3, z + 4, coat); V.box(u, u + 1, -1, 1, z + 3, z + 3, M.ropeD);          // coat over a belt
  for (const v of [-2, 2]) { V.box(u, u, v, v, z + 3, z + 4, coat); V.set(u + 1, v, z + 3, M.skin); }   // sleeves and hands
  V.box(u, u + 1, -1, 1, z + 5, z + 6, M.skin);
  V.box(u, u, -1, 1, z + 5, z + 6, HAIR);                                                              // the back of the head
  V.set(u + 1, -1, z + 6, EYE); V.set(u + 1, 1, z + 6, EYE);
  V.box(u, u + 1, -1, 1, z + 7, z + 7, M.redp); V.set(u, 0, z + 8, M.white);                          // the cap and its bobble
}

const SKIFF = lazyVox(() => {
  const V = new Vox(-20, 20, -12, 12, 31);
  const { hw } = buildHull(V, { HL: 16.5, HB: 6.4, HZ: 5, paint: M.skiff, stripe: M.paint, deckFrom: 10 });
  for (const [a, b] of [[-3, -2], [7, 8]]) for (let u = a; u <= b; u++) for (let v = -8; v <= 8; v++) {
    if (Math.abs(v) <= hw(u, 4) - 0.6 && !V.get(u, v, 4)) V.set(u, v, 4, M.seat);
  }
  sail(V, [[-13, 10], [3, 10], [3, 28], [-8, 19]], u => 3 * Math.sin((3 - u) / 16 * Math.PI));
  sail(V, [[6, 8], [15, 8], [5, 26]], u => -2 - Math.sin((u - 5) / 10 * Math.PI), butter);
  V.each((u, v, z, m) => {
    if (m !== M.sail) return;
    const slash = z - u * 0.34;
    if (slash >= 17 && slash < 21) V.set(u, v, z, M.sailred);
    else if (z === 10) V.set(u, v, z, M.sailSeam);
  });
  V.box(4, 4, 0, 0, 1, 29, M.oar);
  V.line([4, 1, 9], [-13, 1, 9], M.post);
  V.line([4, 0, 28], [15, 0, 7], M.ropeD);
  for (let u = -4; u <= 3; u++) {
    const notch = Math.max(0, -2 - u);
    V.box(u, u, 0, 1, 27 + notch, 30 - notch, M.redp);
  }
  sailor(V, -13, 4);
  return V.finalize();
});

// a classic motor launch: a mint hull with varnished teak decks, a little cabin with a raked windscreen,
// and a red-and-white striped awning on brass posts over the cockpit aft, with cushioned seats under it
const LAUNCH = lazyVox(() => {
  const V = new Vox(-21, 21, -12, 12, 19);
  buildHull(V, { HL: 17.5, HB: 7, HZ: 6, paint: Y.green, stripe: Y.green, gun: M.white, boot: M.white, deckFrom: 8, deckZ: 3, floorMat: Y.teak, deckMat: Y.teak, transom: 0.9, sternPow: 6 });
  cabin(V, { u0: 1, u1: 8, hv: 4, z0: 7, z1: 9, rake: 2, win: [8, 9], roof: M.white, rim: M.white });
  V.set(5, 1, 10, M.gilt); V.set(6, 1, 10, M.gilt);                                        // the brass horn
  for (const side of [-1, 1]) {
    lifeRing(V, 3, side * 5, 7);
    V.box(-12, -6, side * 5, side * 5, 4, 4, M.seat);                                       // cockpit seats
    for (const u of [-13, -5]) V.box(u, u, side * 5, side * 5, 5, 9, M.gilt);              // awning posts
  }
  V.box(-13, -13, -4, 4, 4, 4, M.seat);                                                     // the stern bench
  for (let u = -14; u <= -5; u++) for (let v = -5; v <= 5; v++) {                           // the striped awning, with a scalloped valance
    const stripe = Math.abs(v) <= 1 || Math.abs(v) >= 4 ? M.redp : M.white;
    const z = Math.abs(v) <= 3 ? 11 : 10;
    V.set(u, v, z, stripe);
    if (Math.abs(v) === 5 || u === -14 || u === -5) V.set(u, v, z - 1, stripe);
  }
  V.box(-1, -1, -1, 1, 4, 6, M.gun); V.set(-1, 0, 7, M.gilt);                               // the wheel at the helm
  V.box(-18, -16, -1, 1, 3, 7, M.iron); V.box(-18, -16, -1, 1, 8, 8, M.white);              // the outboard (twin engines replace it: decorate)
  V.box(-17, -17, 0, 0, 0, 2, M.iron); V.box(-15, -15, -1, 1, 5, 5, M.iron);
  sailor(V, -3, 4, M.orange);
  return V.finalize();
});

const TRAWLER = lazyVox(() => {
  const V = new Vox(-27, 27, -13, 13, 30); buildHull(V, { HL: 23, HB: 9, HZ: 8, paint: M.trawl, stripe: M.white, gun: M.gun, deckZ: 5, floorMat: M.plank, transom: 0.9, sternPow: 6 });
  V.box(-14, -5, -5, 5, 6, 13, M.launch); lifeRing(V, -11, 6, 9);
  V.box(-5, -5, -4, 4, 11, 12, M.window); for (const v of [-5, 5]) V.box(-13, -7, v, v, 11, 12, M.window);
  V.box(-15, -4, -6, 6, 14, 14, M.white); V.box(-13, -6, -4, 4, 15, 15, M.launch);
  V.box(-11, -11, 3, 3, 15, 19, M.iron); V.set(-11, 3, 20, M.iron);
  for (const side of [-1, 1]) {
    V.box(5, 6, side * 6, side * 6, 6, 22, M.orange);
    V.line([3, side * 6, 6], [6, side * 6, 16], M.orange);
    V.box(-7, -6, side * 9, side * 9, 4, 7, M.iron);
  }
  V.box(5, 6, -6, 6, 22, 23, M.orange);
  V.line([6, 0, 22], [17, 0, 18], M.iron);
  V.line([17, 0, 18], [17, 0, 9], M.ropeD);
  drum(V, 9, 8, 2, -4, 4, M.net);
  for (const side of [-1, 1]) drum(V, 9, 8, 2.5, side * 5, side * 5, M.iron);
  // Keep the foredeck clear around the drum.
  V.box(14, 17, -2, 2, 6, 6, M.net);
  V.box(15, 16, -2, 2, 7, 7, M.rope);
  V.box(-19, -17, -3, -1, 6, 7, M.crate);
  V.box(-19, -17, 1, 3, 6, 7, M.crate);
  for (const [u, z] of [[-10, 9], [-9, 9], [-8, 9], [-10, 10], [-8, 10], [-10, 11], [-9, 11], [-8, 11]]) V.set(u, 6, z, (u + z) % 2 ? M.redp : M.white);
  sailor(V, 0, 6, M.orange);
  return V.finalize();
});

// ---------- big ships: shared helpers ----------
// a flat sheet (sail) filling the convex polygon pts = [[u, z], ...], two voxels thick at v = vAt(u)
export function sail(V: Vox, pts: [number, number][], vAt: (u: number) => number, m: number = M.sail, seam: number = m): void {
  const ar = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[0], b = pts[i], c = pts[i + 1], A = ar(a, b, c), us = [a[0], b[0], c[0]], zs = [a[1], b[1], c[1]];
    for (let u = Math.floor(Math.min(...us)); u <= Math.max(...us); u++) for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++) {
      const p = [u, z]; if (ar(b, c, p) / A < -0.02 || ar(c, a, p) / A < -0.02 || ar(a, b, p) / A < -0.02) continue;
      const v = Math.round(vAt(u)), mt = z % 6 ? m : seam; V.set(u, v, z, mt); V.set(u, v + 1, z, mt);   // a seam every sixth row
    }
  }
}
// a cylinder lying across the deck (axis along v), e.g. a net drum
function drum(V: Vox, cu: number, cz: number, r: number, v0: number, v1: number, m: number): void { for (let u = Math.floor(cu - r); u <= cu + r; u++) for (let z = Math.floor(cz - r); z <= cz + r; z++) if (Math.hypot(u - cu, z - cz) <= r) V.box(u, u, v0, v1, z, z, m); }

// ---------- schooner: two masts, gaff sails and a jib, raised quarterdeck with the helm ----------
const SCHOONER = lazyVox(() => {
  const V = new Vox(-38, 45, -12, 12, 48), FORE = 13, MAIN = -7;
  buildHull(V, { HL: 32, HB: 10, HZ: 9, paint: M.schoon, stripe: M.schband, deckZ: 6, floorMat: M.plank });
  for (let u = -32; u <= -18; u++) for (let v = -9; v <= 9; v++) if (V.get(u, v, 6) === M.plank) { V.set(u, v, 7, M.plank2); V.set(u, v, 8, M.plank); }
  for (let v = -6; v <= 6; v++) { V.set(-18, v, 10, M.gun); if (v % 3 === 0) V.set(-18, v, 9, M.gun); }      // quarterdeck rail
  V.box(-25, -20, -3, 3, 9, 10, M.seat); V.box(-26, -19, -4, 4, 11, 11, M.plank2);                         // cabin trunk
  for (const u of [-24, -21]) for (const v of [-3, 3]) V.set(u, v, 10, M.window);
  V.box(-28, -28, 0, 0, 9, 11, M.gun);                                                                      // the helm
  for (let dv = -3; dv <= 3; dv++) for (let dz = -3; dz <= 3; dz++) { const r = Math.hypot(dv, dz); if ((r > 1.5 && r < 2.6) || (r === 3 && dz > -3)) V.set(-29, dv, 12 + dz, M.gun); }
  V.set(-29, 0, 12, M.gilt);
  for (let v = -4; v <= 4; v += 2) { let u = V.u0; while (u < 0 && !V.get(u, v, 7)) u++; V.set(u, v, 7, M.window); }   // stern lights
  V.box(31, 32, 0, 0, 10, 11, M.gilt);                                                                      // gilded stem head
  V.box(-3, 4, -3, 3, 7, 7, M.band); V.box(-2, 3, -2, 2, 8, 8, M.plank2); for (const u of [-2, 3]) V.box(u, u, -2, 2, 8, 8, M.band);   // cargo hatch
  for (const v of [-6, 5]) { V.box(7, 8, v, v + 1, 7, 8, M.crate); V.box(7, 8, v, v + 1, 9, 9, M.band); }  // water casks
  // sails first, spars and rigging drawn over them
  const vFore = (u: number) => (FORE - 1 - u) * 0.2, vMain = (u: number) => (MAIN - 1 - u) * 0.18;
  sail(V, [[12, 14], [12, 35], [0, 31], [-3, 14]], vFore, butter);
  sail(V, [[-8, 15], [-8, 45], [-27, 40], [-33, 15]], vMain);
  sail(V, [[42, 14], [16, 35], [21, 12]], () => -1);
  V.each((u, v, z, m) => {
    if (m === M.sail && u < 0 && Math.abs(z - u * 0.24 - 33) <= 2) V.set(u, v, z, M.sailred);
  });
  for (const [u, top] of [[FORE, 41], [MAIN, 46]]) {
    V.box(u, u, 0, 0, 7, top, M.oar);
    V.box(u - 7, u - 1, 0, 1, top - 2, top, M.redp);
    for (const s of [-1, 1]) V.line([u, 0, top - 10], [u + 1, s * 8, 10], M.post);
  }
  V.line([FORE, 0, 13], [-4, Math.round(vFore(-4)), 13], M.oar);
  V.line([MAIN, 0, 14], [-34, Math.round(vMain(-34)), 14], M.oar);
  V.line([30, 0, 11], [44, 0, 14], M.oar); V.line([44, 0, 13], [32, 0, 3], M.iron);                        // bowsprit, bobstay
  V.line([44, 0, 14], [FORE, 0, 39], M.post); V.line([30, 0, 12], [FORE, 0, 32], M.post); V.line([FORE, 0, 40], [MAIN, 0, 44], M.post);
  sailor(V, 10, 7); sailor(V, -31, 9, M.stripe);
  return V.finalize();
});

// ---------- steam drifter: black hull, tall raked black funnel with a red band, wheelhouse aft, mizzen with a riding sail ----------
const DRIFTER = lazyVox(() => {
  const V = new Vox(-41, 40, -13, 13, 44), { hw } = buildHull(V, { HL: 36, HB: 11, HZ: 10, paint: M.coal, stripe: M.dred, gun: M.iron, deckZ: 7, floorMat: M.plank });
  V.box(-9, 3, -3, 3, 8, 9, M.buff); V.box(-9, -7, -2, 2, 10, 10, M.window);                               // engine casing + skylight
  for (let z = 10; z <= 30; z++) {                                                                          // funnel, raked aft
    const cu = -2 - Math.floor((z - 10) / 6);
    for (let du = -3; du <= 3; du++) for (let dv = -3; dv <= 3; dv++) {
      const r = Math.hypot(du, dv); if (r > 3.3 || (z >= 29 && r < 2.1)) continue;
      V.set(cu + du, dv, z, z === 22 || z === 26 ? M.white : z >= 23 && z <= 25 ? M.redp : M.iron);
    }
    if (z <= 28) V.set(cu + 4, 0, z, M.copper);                                                             // steam pipe up the front
  }
  V.set(-1, 0, 29, M.gilt);                                                                                 // whistle
  for (const v of [-3, 3]) { V.box(5, 5, v, v, 8, 11, M.white); V.box(5, 6, v, v, 12, 13, M.white); V.set(6, v, 12, M.redp); }   // ventilators
  V.box(-17, -11, -4, 4, 8, 15, M.seat); V.box(-19, -9, -6, 6, 15, 16, M.roof);                           // wheelhouse
  for (let v = -3; v <= 3; v++) if (v) V.box(-11, -11, v, v, 12, 13, M.window);
  for (const v of [-4, 4]) V.box(-15, -13, v, v, 12, 13, M.window);
  V.box(-16, -15, 4, 4, 8, 11, M.door); V.set(-12, -5, 14, M.navr); V.set(-12, 5, 14, M.navg);
  for (let u = -27; u <= -20; u++) {                                                                        // the ship's boat, on chocks
    const w = Math.round(2.4 * Math.sqrt(Math.max(0, 1 - ((u + 23.5) / 4.6) ** 2)));
    for (let v = -w; v <= w; v++) { V.set(u, v, 9, M.white); V.set(u, v, 10, Math.abs(v) === w || u === -27 || u === -20 ? M.white : M.lining); }
  }
  for (const u of [-26, -21]) V.box(u, u, -1, 1, 8, 8, M.band); V.box(-24, -24, -1, 1, 10, 10, M.seat);
  // net drum, steam capstan and the net heap forward
  drum(V, 11, 10.5, 2.5, -4, 4, M.net); for (const v of [-5, 5]) { drum(V, 11, 10.5, 3, v, v, M.iron); V.box(10, 12, v, v, 8, 9, M.iron); }
  for (let z = 8; z <= 10; z++) for (const [du, dv] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) V.set(17 + du, dv, z, M.iron);
  V.box(16, 18, -1, 1, 11, 11, M.copper); V.set(17, 0, 12, M.gilt);
  for (let u = 26; u <= 31; u++) for (let v = -4; v <= 4; v++) if (Math.abs(v) <= hw(u, 8) - 2 && hash01(u, v, 15) < 0.8) { V.set(u, v, 8, M.net); if (hash01(u, v, 16) < 0.5) V.set(u, v, 9, M.net); }
  const rv = Math.floor(hw(26, 10)) - 1; V.box(24, 28, rv, rv, 12, 12, M.steel); V.set(24, rv, 12, M.iron); V.set(28, rv, 12, M.iron);   // net roller on the rail
  // pellet buoys and a dan buoy with its flag
  [[-7, -6, M.redp], [-4, -6, M.orange], [-1, -6, M.redp], [2, -6, M.orange], [-4, 5, M.orange], [-1, 5, M.redp]].forEach(([u, v, m]) => { V.box(u, u + 1, v, v + 1, 8, 9, m); V.set(u, v, 9, M.white); V.set(u + 1, v + 1, 9, M.white); });
  V.box(2, 3, 5, 6, 8, 9, M.redp); V.line([2, 5, 10], [4, 6, 20], M.post); V.box(5, 7, 6, 6, 19, 20, M.iron);
  // masts: foremast forward, mizzen aft with a tan riding sail, an aerial wire between them
  V.box(22, 22, 0, 0, 8, 34, M.oar); V.box(22, 22, -3, 3, 28, 28, M.post);
  for (const s of [-1, 1]) V.line([22, 0, 27], [21, s * 7, 12], M.post);
  sail(V, [[-31, 13], [-31, 27], [-37, 30], [-39, 13]], () => 0, M.sailred);
  V.box(-30, -30, 0, 0, 8, 32, M.oar); V.box(-30, -30, -2, 2, 27, 27, M.post);
  V.line([-30, 0, 12], [-40, 0, 12], M.oar); V.line([-30, 0, 27], [-38, 0, 31], M.oar);
  V.line([22, 0, 33], [36, 0, 13], M.post); V.box(15, 21, 0, 1, 31, 34, M.flag);
  sailor(V, 14, 8);
  return V.finalize();
});

// ---------- flagship: big stern trawler with a white superstructure, gantry, crane, lifeboats, harpoon ----------
const FLAGSHIP = lazyVox(() => {
  const V = new Vox(-48, 50, -16, 16, 46), { hw } = buildHull(V, { HL: 46, HB: 14, HZ: 12, paint: M.fhull, stripe: M.fband, gun: M.white, deckZ: 9, floorMat: M.fdeck, sternPow: 8, transom: 0.9 });
  for (let u = 28; u <= 46; u++) for (let v = -14; v <= 14; v++) if (V.get(u, v, 9) === M.fdeck) { V.box(u, u, v, v, 10, 11, M.white); V.set(u, v, 12, M.fdeck); }   // fo'c'sle
  // superstructure in three tiers, portholes and a wraparound bridge
  const house = (u0: number, u1: number, w: number, z0: number, z1: number) => { for (let u = u0; u <= u1; u++) { const h = Math.min(w, Math.floor(hw(u, 12) - 1.5)); V.box(u, u, -h, h, z0, z1, M.white); } };
  house(4, 27, 11, 10, 15); house(11, 26, 9, 16, 20);
  V.box(18, 26, -12, 12, 21, 25, M.white); V.box(17, 27, -13, 13, 26, 26, M.white);
  V.box(17, 27, -13, 13, 25, 25, M.flag);
  V.box(-30, -15, -8, 8, 10, 11, M.fhull);   // aft hauling platform
  for (let u = 5; u <= 26; u += 3) { const h = Math.min(11, Math.floor(hw(u, 12) - 1.5)); V.set(u, -h, 13, M.window); V.set(u, h, 13, M.window); }
  for (let u = 11; u <= 25; u++) if (u % 5) { V.set(u, -9, 18, M.window); V.set(u, 9, 18, M.window); }
  for (let v = -8; v <= 8; v += 2) { V.set(26, v, 18, M.window); V.set(27, v, 13, M.window); }
  for (let v = -12; v <= 12; v++) if (v % 4) { V.box(26, 26, v, v, 23, 24, M.window); V.box(18, 18, v, v, 23, 24, M.window); }
  for (let u = 19; u <= 25; u++) if (u % 3) for (const s of [-12, 12]) V.box(u, u, s, s, 23, 24, M.window);
  V.set(22, -13, 25, M.navr); V.set(22, 13, 25, M.navg);
  // radar mast with its antenna and lights, a radome and whip aerials
  V.box(20, 20, 0, 0, 27, 40, M.white); V.box(19, 21, -3, 3, 34, 34, M.white); V.box(20, 20, -6, 6, 37, 37, M.iron);
  V.set(20, 0, 41, M.lamp); V.set(20, -3, 35, M.lamp); V.set(20, 3, 35, M.lamp);
  V.box(23, 24, -6, -5, 27, 28, M.white); for (const v of [-10, 10]) V.box(25, 25, v, v, 27, 32, M.iron);
  // funnel with a blue company band and twin exhausts
  for (let z = 10; z <= 27; z++) for (let u = -4; u <= 2; u++) for (let v = -3; v <= 3; v++)
    if (((u + 1) / 3.6) ** 2 + (v / 3.4) ** 2 <= 1) V.set(u, v, z, z >= 26 ? M.iron : z >= 21 && z <= 23 ? M.stripe : M.white);
  V.box(-2, -2, -1, -1, 28, 29, M.iron); V.box(0, 0, 1, 1, 28, 29, M.iron);
  // lifeboats in davits either side
  for (const s of [-1, 1]) {
    for (let u = 9; u <= 17; u++) {
      const width = u === 9 || u === 17 ? 0 : 1;
      V.box(u, u, s * 11 - width, s * 11 + width, 16, 17, M.orange);
      if (width) V.set(u, s * 11, 18, M.white);
    }
    for (const u of [10, 16]) V.box(u, u, s * 13, s * 13, 15, 19, M.iron);
  }
  // stern ramp, gantry and trawl doors
  for (let u = -46; u <= -33; u++) {
    const zs = Math.max(2, Math.round(9 - (-33 - u) * 0.8));
    for (let v = -4; v <= 4; v++) { let any = false; for (let z = 0; z <= zs; z++) any ||= !!V.get(u, v, z); for (let z = zs + 1; z < V.nz; z++) V.set(u, v, z, 0); if (any) { V.set(u, v, zs, M.fdeck); if (u > -40 && hash01(u, v, 21) < 0.55) V.set(u, v, zs + 1, M.net); } }
  }
  for (const s of [-1, 1]) { V.box(-39, -38, s * 8, s * 8, 10, 28, M.orange); V.line([-37, s * 8, 10], [-37, s * 8, 18], M.orange); V.box(-37, -34, s * 13, s * 13, 11, 15, M.ironp); V.box(-37, -34, s * 13, s * 13, 15, 15, M.orange); }
  V.box(-39, -38, -8, 8, 28, 29, M.orange); V.box(-39, -39, -1, 1, 25, 27, M.iron); V.line([-39, 0, 25], [-39, 0, 17], M.iron);
  drum(V, -27, 14, 3, -6, 6, M.net); for (const v of [-7, 7]) { drum(V, -27, 14, 3.6, v, v, M.orange); V.box(-28, -26, v, v, 10, 11, M.orange); }
  // containers, fish boxes and the deck crane
  for (const [z, m, rib] of [[10, M.orange, M.copper], [13, M.stripe, M.navy]]) { V.box(-21, -14, 7, 10, z, z + 2, m); for (let u = -21; u <= -14; u += 2) { V.set(u, 7, z + 1, rib); V.set(u, 10, z + 1, rib); } }
  for (let u = -21; u <= -17; u += 2) for (let v = -11; v <= -9; v += 2) { const n = 1 + Math.floor(hash01(u, v, 22) * 3); for (let k = 0; k < n; k++) V.box(u, u + 1, v, v + 1, 10 + k, 10 + k, (u + v + k) & 2 ? M.stripe : M.window); }
  V.box(-11, -10, 8, 9, 10, 14, M.orange); V.box(-12, -9, 7, 10, 15, 16, M.flag); V.set(-9, 8, 16, M.window);
  V.line([-10, 8, 17], [-24, 3, 25], M.flag); V.line([-10, 9, 17], [-24, 4, 25], M.flag); V.line([-24, 3, 24], [-24, 3, 19], M.iron); V.box(-25, -24, 3, 3, 18, 18, M.iron);
  // the bow: windlass, foremast, harpoon gun with its coiled line
  for (const v of [-4, 2]) V.box(34, 35, v, v + 2, 13, 14, M.iron);
  V.box(32, 32, 0, 0, 13, 30, M.white); V.box(32, 32, -3, 3, 26, 26, M.white);
  V.box(40, 42, -1, 1, 13, 13, M.ironp); V.box(41, 41, 0, 0, 14, 15, M.iron); V.line([38, 0, 16], [46, 0, 17], M.iron); V.line([38, 0, 15], [45, 0, 16], M.iron);
  V.box(43, 43, -2, 2, 15, 17, M.ironp); V.set(47, 0, 17, M.steel); V.set(48, 0, 17, M.redp);
  for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) if (du || dv) V.set(38 + du, -4 + dv, 13, M.paint);
  sailor(V, -8, 10, M.orange);
  return V.finalize();
});
// ---------- the new fleet: small craft, sport boats and yachts ----------
const Y = {
  teak: mat(['#b76544', '#ffcb76', '#fff0b7']), teakD: mat(['#a65344', '#eb9f56', '#ffcb76']), cream: mat(['#dfb479', '#fff0b7', '#fffefc']),
  chrome: mat(['#65628e', '#b6cbfa', '#fffefc']), tint: mat(['#201c39', '#302957', '#4076b7']), pool: mat(['#2185ec', '#23cfe9', '#a0f5d3']),
  rubber: mat(['#17162d', '#2d264a', '#53496d']), ice: mat(['#b74438', '#ff823c', '#ffb275']), deck: mat(['#53496d', '#65628e', '#b8b3cc']),
  carbon: mat(['#17162d', '#343253', '#52547c']), race: mat(['#82264c', '#e8424f', '#ff927d']), sub: mat(['#d87c2c', '#ffd957', '#fff598']), green: mat(['#156365', '#30c69d', '#93f2cc']),
  rib: mat(['#65628e', '#b8b3cc', '#d5eeff']),
};
interface Cabin {
  u0: number; u1: number; hv: number; z0: number; z1: number;
  /** the front steps back one voxel every `rake` layers (0: upright) */
  rake?: number;
  /** layers with tinted glass right round the outside */
  win?: number[];
  wall?: number; roof?: number;
  /** the roof's outer ring (a white rim round a teak sun deck) */
  rim?: number;
  /** how far the roof overhangs the walls */
  lip?: number;
}
/**
 * A deckhouse from u0 aft to u1 forward, hv either side of the centreline: walls from z0 to z1 with the forward corners
 * cut, glass wrapping round it on the `win` layers, and a roof at z1 + 1 overhanging the walls by `lip` (the shadow line
 * under each overhang is what makes a yacht's decks read).
 */
function cabin(V: Vox, { u0, u1, hv, z0, z1, rake = 0, win = [], wall = M.white, roof = M.white, rim = roof, lip = 1 }: Cabin): void {
  const front = (z: number) => u1 - (rake ? Math.floor((z - z0) / rake) : 0);
  const half = (u: number, f: number, h: number) => u < u0 - (h - hv) || u > f ? -1 : h - Math.max(0, 2 - (f - u));
  for (let z = z0; z <= z1; z++) {
    const f = front(z), glass = win.includes(z);
    for (let u = u0; u <= f; u++) for (let v = -hv; v <= hv; v++) {
      const h = half(u, f, hv), a = Math.abs(v);
      if (a > h) continue;
      const edge = a === h || u === u0 || u === f || a > half(u + 1, f, hv) || a > half(u - 1, f, hv);
      V.set(u, v, z, glass && edge ? Y.tint : wall);
    }
  }
  const f = front(z1) + lip, h = hv + lip;
  for (let u = u0 - lip; u <= f; u++) for (let v = -h; v <= h; v++) {
    const a = Math.abs(v), w = half(u, f, h);
    if (a <= w) V.set(u, v, z1 + 1, a === w || u === u0 - lip || u === f || a > half(u + 1, f, h) ? rim : roof);
  }
}
/** A sun lounger at deck layer z: cream cushion from u to u + 3, a white pillow at the head (+u). */
function lounger(V: Vox, u: number, v: number, z: number): void { V.box(u, u + 3, v, v + 1, z, z, Y.cream); V.box(u + 3, u + 3, v, v + 1, z + 1, z + 1, M.white); }
/** Guard rails along both sides of the deck from u0 to u1: a stanchion every third voxel and a rail along their tops. */
function rails(V: Vox, { hw, top }: Hull, u0: number, u1: number, m: number = Y.chrome): void {
  for (let u = u0; u <= u1; u++) {
    const z = top(u), h = Math.floor(hw(u, z) - 0.3);
    if (h < 1) continue;
    for (const s of [-1, 1]) { if (u % 3 === 0) V.set(u, s * h, z + 1, m); V.set(u, s * h, z + 2, m); }
  }
}
/** the outermost solid v on the starboard side at (u, z), or 0 */
function sideAt(V: Vox, u: number, z: number): number {
  for (let v = V.v0 + V.nv - 1; v > 0; v--) if (V.get(u, v, z)) return v;
  return 0;
}
/** a row of hull windows (long tinted slots) at layer z between each [u0, u1] pair */
function hullWindows(V: Vox, z: number, spans: [number, number][]): void {
  for (const [a, b] of spans) for (let u = a; u <= b; u++) { const v = sideAt(V, u, z); if (v) { V.set(u, v, z, Y.tint); V.set(u, -v, z, Y.tint); } }
}
/** teak decking gets dark seams every third row */
function caulk(V: Vox): void { V.each((u, v, z, m) => { if (m === Y.teak && (v + 99) % 3 === 0) V.set(u, v, z, Y.teakD); }); }
/** A ship's wheel standing upright across the boat at u, centred on (v, z). */
function wheel(V: Vox, u: number, v: number, z: number, r = 2): void {
  for (let a = 0; a < 16; a++) V.set(u, v + Math.round(Math.cos(a / 16 * 6.283) * r), z + Math.round(Math.sin(a / 16 * 6.283) * r), Y.chrome);
  V.set(u, v, z, Y.chrome);
}
/** Two hulls side by side, `off` either side of the centreline. */
function twinHulls(V: Vox, spec: HullSpec, off: number): void {
  const T = new Vox(V.u0, V.u0 + V.nu - 1, -Math.ceil(spec.HB + 2), Math.ceil(spec.HB + 2), V.nz);
  buildHull(T, spec);
  T.each((u, v, z, m) => { V.set(u, v - off, z, m); V.set(u, v + off, z, m); });
}
// an offshore racer: a long, sharp white hull in race livery (red stripes down the foredeck, a black sheer line and a
// red boot top, a black anti-glare panel ahead of the screen), a wraparound tinted screen in a chrome frame, two red bucket seats, a
// sun pad aft and a pair of big black outboards with red cowls
const SPEEDBOAT = lazyVox(() => {
  const V = new Vox(-18, 17, -7, 7, 14), H = buildHull(V, { HL: 15, HB: 5.5, HZ: 4, paint: M.white, stripe: Y.carbon, gun: M.white, boot: Y.race, deckFrom: 3, deckZ: 2, floorMat: Y.carbon, deckMat: M.white, transom: 0.85, sternPow: 6, entry: 0.8, rake: 0.35 });
  const skin = (u: number, v: number, m: number): void => { for (let z = 8; z >= 3; z--) if (V.get(u, v, z)) { V.set(u, v, z, m); return; } };   // paint the deck's surface
  for (let u = 3; u <= 15; u++) {
    const h = Math.floor(H.hw(u, 4) - 0.4);
    for (const s of [-1, 1]) if (3 < h) skin(u, s * 2, Y.race);                                                    // racing stripes to the bow
    if (u <= 5) for (let v = -h + 1; v < h; v++) if (Math.abs(v) < 2) skin(u, v, Y.carbon);                     // the anti-glare panel
  }
  for (let v = -6; v <= 6; v++) { const h = H.hw(2, 4) - 1; if (Math.abs(v) <= h) for (let z = 5; z <= 6; z++) V.set(Math.abs(v) >= h - 1 ? 1 : 2, v, z, z === 6 && Math.abs(v) >= h - 1 ? Y.chrome : Y.tint); }   // the screen, its corners framed
  V.box(2, 3, -3, 3, 7, 7, M.redp); V.box(1, 2, -4, -4, 6, 7, M.redp); V.box(1, 2, 4, 4, 6, 7, M.redp);
  V.box(1, 1, -3, 3, 3, 4, Y.carbon); V.set(0, 0, 6, Y.rubber); V.set(0, 0, 5, Y.chrome);                                // dash and wheel
  for (const v of [-2, 2]) { V.box(-3, -2, v - 1, v, 3, 4, Y.race); V.box(-4, -4, v - 1, v, 4, 6, Y.race); }             // bucket seats
  for (const v of [-4, 2]) V.box(-12, -9, v, v + 2, 3, 5, Y.cream); V.box(-8, -8, -4, 4, 3, 4, Y.cream);   // the sun pad and the bench before it
  for (const v of [-4, 2]) {                                                                                             // twin outboards
    V.box(-13, -13, v, v + 1, 3, 4, Y.chrome);  // mounting plates on the transom
    V.box(-16, -14, v, v + 1, 2, 6, Y.carbon); V.box(-16, -14, v, v + 1, 7, 7, Y.race); V.set(-14, v, 6, Y.chrome);
    V.box(-16, -16, v, v + 1, -1, 1, M.iron);
  }
  sailor(V, -1, 3, M.navy);
  return V.finalize();
});
// a cruising catamaran: two slim hulls, a trampoline forward, a saloon with wraparound windows, a fully battened main
const CATAMARAN = lazyVox(() => {
  const V = new Vox(-21, 23, -10, 10, 36); twinHulls(V, { HL: 20, HB: 2.6, HZ: 4, paint: M.white, stripe: M.navy, gun: M.white, entry: 0.7, rake: 0.3 }, 6);
  V.box(-12, 3, -5, 5, 4, 4, Y.teak);
  V.box(5, 5, -6, 6, 4, 4, M.navy);
  for (const s of [-1, 1]) V.box(-14, -11, s * 6 - 1, s * 6 + 1, 5, 5, M.launch);
  cabin(V, { u0: -10, u1: 2, hv: 5, z0: 5, z1: 7, rake: 1, win: [6, 7] });
  V.box(2, 2, 0, 0, 8, 33, Y.chrome); V.line([2, 0, 10], [-15, 0, 10], Y.chrome); V.box(-14, 1, 0, 1, 11, 11, M.navy);   // mast, boom and sail bag
  sail(V, [[-13, 12], [1, 12], [1, 32]], u => (1 - u) * 0.27);
  sail(V, [[-13, 12], [1, 12], [1, 17], [-10, 17]], u => (1 - u) * 0.27, butter);
  sail(V, [[4, 6], [17, 6], [3, 26]], () => -2);
  V.box(2, 3, -2, 0, 26, 26, Y.chrome);
  V.box(17, 17, -6, 6, 4, 4, M.navy);
  V.set(17, -2, 5, Y.chrome);
  V.line([3, -2, 26], [17, -2, 6], M.sailSeam);
  for (const v of [-3, 0, 3]) V.line([5, v, 4], [17, v, 4], M.rope);
  caulk(V);
  sailor(V, -14, 5, M.orange);
  return V.finalize();
});
// a survey ship: a navy hull and bulwarks, a steel working deck aft, a white house with a band of windows, a bridge with
// wings, a navy funnel with an orange band, a radar dome and mast, an orange A-frame over the stern, and a yellow
// submersible in its cradle waiting to be swung out
const RESEARCH = lazyVox(() => {
  const V = new Vox(-30, 31, -11, 11, 34); buildHull(V, { HL: 28, HB: 9, HZ: 7, paint: M.fhull, stripe: M.navy, gun: M.white, boot: M.white, deckZ: 5, floorMat: Y.deck, transom: 0.8, entry: 0.4 });
  cabin(V, { u0: -2, u1: 15, hv: 6, z0: 6, z1: 12, win: [10, 11] }); lifeRing(V, 1, 6, 8);
  cabin(V, { u0: 6, u1: 15, hv: 7, z0: 14, z1: 16, rake: 2, win: [15, 16] });          // the bridge, with wings
  for (let u = -1; u <= 2; u++) for (let v = -2; v <= 2; v++) for (let z = 14; z <= 19; z++) if (Math.hypot(u - 0.5, v) <= 2.2) V.set(u, v, z, z === 17 ? M.orange : M.navy);   // the funnel
  V.box(8, 10, -1, 1, 18, 21, M.navy);
  for (let dz = -4; dz <= 5; dz++) for (let du = -5; du <= 5; du++) for (let dv = -5; dv <= 5; dv++) {
    if (Math.hypot(du, dv, dz) <= 5.3) V.set(9 + du, dv, 25 + dz, dz < -2 ? Y.chrome : M.white);
  }
  V.box(15, 15, 0, 0, 17, 27, M.iron); V.box(15, 15, -3, 3, 25, 25, M.iron);
  for (const v of [-6, 6]) {
    V.line([-21, v, 6], [-24, v, 8], M.orange);
    V.line([-24, v, 8], [-28, v * 0.7, 18], M.orange);
  }
  V.box(-28, -28, -4, 4, 18, 18, M.orange);   // the A-frame
  for (let u = -21; u <= -11; u++) for (let v = -3; v <= 3; v++) for (let z = 7; z <= 11; z++) {   // the submersible: a yellow hull, a glass bow dome
    const k = Math.hypot((u + 16) / 5.5, v / 2.6, (z - 9) / 2.4);
    if (k <= 1) V.set(u, v, z, u >= -12 && z >= 8 ? Y.tint : Y.sub);
  }
  V.box(-17, -15, -1, 1, 12, 13, Y.sub); V.box(-16, -16, 0, 0, 14, 14, M.orange);         // its sail and beacon
  for (const v of [-2, 2]) V.box(-20, -12, v, v, 6, 6, M.iron);                          // the cradle
  V.box(-21, -21, -1, 1, 8, 10, M.iron);                                                 // thrusters
  V.box(-9, -5, -5, -2, 6, 8, M.white); V.box(-9, -5, 2, 5, 6, 8, M.orange); for (let u = -9; u <= -5; u += 2) for (const v of [-5, 5]) V.set(u, v, 7, Y.rib);   // lab containers
  for (const v of [-7, 7]) V.box(-1, 4, v, v, 9, 10, M.orange);                          // lifeboats
  sailor(V, -24, 6, M.orange);
  return V.finalize();
});
// a racing yacht: navy hull, teak deck, low coachroof, a sunken cockpit with twin wheels, a tall rig with a sail bag on the boom
const YACHT = lazyVox(() => {
  const V = new Vox(-31, 38, -10, 10, 50), H = buildHull(V, { HL: 30, HB: 8, HZ: 4, paint: Y.carbon, stripe: M.white, gun: M.white, deckFrom: -40, deckZ: 2, floorMat: Y.teak, deckMat: Y.teak, transom: 0.8, entry: 0.8, rake: 0.35 });
  for (let u = -22; u <= -10; u++) for (let v = -4; v <= 4; v++) V.set(u, v, 4, 0);       // the cockpit well
  for (const s of [-1, 1]) V.box(-20, -11, s * 4, s * 4, 3, 3, Y.cream);
  for (const s of [-1, 1]) wheel(V, -18, s * 3, 6);
  cabin(V, { u0: -8, u1: 12, hv: 4, z0: 5, z1: 6, rake: 2, win: [6], lip: 0 });
  V.box(5, 5, 0, 0, 5, 47, Y.chrome); V.line([5, 0, 10], [-22, 0, 10], Y.chrome); V.box(-21, 4, 0, 1, 11, 12, M.navy);   // mast, boom and sail bag
  sail(V, [[-23, 13], [4, 13], [4, 46], [-5, 42]], u => (4 - u) * 0.2);
  sail(V, [[6, 8], [29, 7], [6, 24]], () => -2, M.sailSeam);
  V.each((u, v, z, m) => {
    if (m === M.sail && z - u * 0.52 > 33) V.set(u, v, z, z - u * 0.52 > 38 ? M.sailred : M.sailSeam);
  });
  rails(V, H, -21, 8);
  caulk(V);
  sailor(V, -21, 3, M.white);
  return V.finalize();
});
// a polar ship: orange hull with an ice-white raised bow, a tall white house with two rows of windows, a wide bridge, red funnel and crane
const ICEBREAKER = lazyVox(() => {
  const V = new Vox(-36, 38, -14, 14, 40); buildHull(V, { HL: 34, HB: 11.5, HZ: 9, paint: Y.ice, stripe: M.white, gun: Y.ice, deckZ: 6, floorMat: Y.deck, seams: false, transom: 0.7, sternPow: 6, entry: -1, rake: 0.08 });
  for (let u = 21; u <= 34; u++) {
    const h = Math.round(7 * Math.sqrt((34 - u) / 13));
    V.box(u, u, -h, h, 9, 12, M.white);
    if (u < 32) V.box(u, u, -h + 2, h - 2, 13, 13, Y.chrome);
  }
  cabin(V, { u0: 2, u1: 20, hv: 7, z0: 7, z1: 21, win: [12, 16, 20] }); lifeRing(V, 5, 7, 9);
  cabin(V, { u0: 14, u1: 21, hv: 10, z0: 23, z1: 25, win: [24, 25] });                  // the bridge, wider than the house
  V.box(17, 17, 0, 0, 27, 33, M.iron); V.box(17, 17, -4, 4, 31, 31, M.iron);              // the mast and its radar yard
  V.box(-5, -1, -2, 2, 7, 24, Y.ice); V.box(-5, -1, -2, 2, 22, 22, M.white); V.box(-5, -1, -2, 2, 25, 26, M.coal);   // funnel
  for (let u = -31; u <= -16; u++) for (let v = -9; v <= 9; v++) {                       // the helideck aft: a white ring and an H
    const r = Math.hypot(u + 23.5, v);
    V.set(u, v, 9, r > 5 && r <= 6.2 ? M.white : Y.deck);
  }
  V.box(-25, -22, -2, -2, 9, 9, M.white); V.box(-25, -22, 2, 2, 9, 9, M.white); V.box(-24, -23, -1, 1, 9, 9, M.white);
  for (const [v, c] of [[-7, M.orange], [3, M.navy]] as const) {                         // expedition containers forward of it
    V.box(-14, -8, v, v + 3, 7, 9, c);
    for (let u = -14; u <= -8; u += 2) V.box(u, u, v, v + 3, 10, 10, c);                 // their ribbed roofs
  }
  V.box(-11, -11, 0, 0, 7, 19, M.orange); V.line([-11, 0, 19], [-17, 0, 13], M.orange);  // the crane
  for (const v of [-8, 8]) V.box(21, 21, v, v, 26, 26, M.lamp);                          // searchlights on the bridge wings
  sailor(V, -17, 7, M.orange);
  return V.finalize();
});
// a motor yacht: white hull with hull windows, two decks of wraparound glass, a flybridge under a hardtop with a radar arch,
// a tender on the boat deck, a sunpad forward and a lounge aft
const MOTORYACHT = lazyVox(() => {
  const V = new Vox(-41, 42, -13, 13, 34), H = buildHull(V, { HL: 38, shoulder: 0.42, HB: 11, HZ: 6, paint: M.white, stripe: M.navy, gun: M.white, boot: Y.carbon, deckFrom: -50, deckZ: 4, floorMat: Y.teak, deckMat: Y.teak, transom: 0.85, sternPow: 6, entry: 0.8, rake: 0.35 });
  hullWindows(V, 4, [[-14, -8], [-5, 3], [6, 12]]);
  cabin(V, { u0: -26, u1: 20, hv: 8, z0: 7, z1: 10, rake: 2, win: [8, 9], roof: M.white, rim: M.white });
  cabin(V, { u0: -13, u1: 14, hv: 7, z0: 12, z1: 14, rake: 1, win: [13, 14], roof: Y.teak, rim: M.white });   // its roof is the flybridge
  for (const v of [-6, -3, 1, 4]) lounger(V, -26, v, 12);                                  // the boat deck
  V.box(6, 8, -3, 3, 16, 17, M.white); V.box(9, 9, -3, 3, 17, 17, Y.tint);                // the flybridge helm
  for (const s of [-1, 1]) V.box(-6, 2, s * 6, s * 6, 16, 17, Y.cream);
  for (const [u, v] of [[-8, -6], [-8, 6], [2, -6], [2, 6]]) V.box(u, u, v, v, 16, 20, Y.chrome);
  V.box(-9, 3, -7, 7, 21, 21, M.white); V.box(-6, 0, -3, 3, 21, 21, Y.tint); V.box(-2, -1, -1, 1, 22, 24, Y.chrome); V.box(-2, -2, -4, 4, 25, 25, M.white);   // hardtop and radar arch
  V.box(-20, -15, -3, 3, 12, 13, M.launch); V.box(-19, -16, -2, 2, 14, 14, M.white);   // the tender
  V.box(23, 27, -3, 3, 8, 8, Y.cream); V.box(27, 27, -3, 3, 9, 9, M.white);               // sunpad forward
  V.box(-31, -30, -6, 6, 7, 8, Y.cream); V.box(-29, -26, -2, 2, 7, 7, Y.teak);            // lounge and table aft
  rails(V, H, -30, 36);
  caulk(V);
  sailor(V, 4, 16, M.navy);
  return V.finalize();
});
// a superyacht: dark hull with a gold line, four decks stepping back with glass all round and shadowed overhangs, a pool
// aft, a helipad forward, a sky lounge with a hot tub and radomes on the mast
const SUPERYACHT = lazyVox(() => {
  const V = new Vox(-55, 57, -16, 16, 46), H = buildHull(V, { HL: 52, shoulder: 0.5, HB: 13, HZ: 7, paint: Y.carbon, stripe: M.gilt, gun: M.white, deckFrom: -60, deckZ: 5, floorMat: Y.teak, deckMat: Y.teak, transom: 0.85, sternPow: 6, entry: 0.85, rake: 0.4 });
  cabin(V, { u0: -26, u1: 30, hv: 10, z0: 8, z1: 11, rake: 2, win: [9, 10], roof: Y.teak, rim: M.white });
  for (let u = -37; u <= 31; u++) for (const v of [-11, 11]) if (V.get(u, v, 12)) V.set(u, v, 12, M.gilt);   // gold trim along the main deck
  cabin(V, { u0: -21, u1: 24, hv: 9, z0: 13, z1: 15, rake: 1, win: [14, 15], roof: Y.teak, rim: M.white });
  cabin(V, { u0: -15, u1: 16, hv: 8, z0: 17, z1: 19, rake: 1, win: [18, 19], roof: Y.teak, rim: M.white });
  cabin(V, { u0: -6, u1: 10, hv: 6, z0: 21, z1: 22, rake: 1, win: [21, 22] });           // the sky lounge
  V.box(-3, 6, -2, 2, 23, 23, Y.tint);                                                    // its skylight
  for (const v of [-8, -5, 3, 6]) lounger(V, -31, v, 8);
  for (const v of [-6, -3, 1, 4]) lounger(V, -26, v, 13);
  for (let du = -3; du <= 3; du++) for (let dv = -3; dv <= 3; dv++) { const d = Math.hypot(du, dv); if (d <= 3.2) V.set(-12 + du, dv, 20, d > 2.2 ? Y.cream : Y.pool); }   // hot tub
  V.box(0, 0, 0, 0, 24, 31, Y.chrome); V.box(0, 0, -4, 4, 29, 29, Y.chrome);
  for (const v of [-3, 3]) for (let dz = 0; dz <= 2; dz++) for (let dv = -2; dv <= 2; dv++) for (let du = -2; du <= 2; du++) if (Math.hypot(du, dv, dz) <= 2.2) V.set(du, v + dv, 30 + dz, M.white);   // radomes
  for (let u = -41; u <= -33; u++) for (let v = -6; v <= 6; v++) { const z = H.top(u); if (V.get(u, v, z)) V.set(u, v, z, Math.abs(v) === 6 || u === -41 || u === -33 ? Y.cream : Y.pool); }   // the pool
  for (let u = 34; u <= 47; u++) for (let v = -8; v <= 8; v++) {                         // the helipad
    const d = Math.hypot(u - 40.5, v);
    if (d <= 7.5) V.set(u, v, 10, d > 6 ? enamel(Y.carbon) : M.navy);
  }
  for (let v = -3; v <= 3; v++) { V.box(38, 39, v, v, 10, 10, M.white); V.box(42, 43, v, v, 10, 10, M.white); } for (let u = 38; u <= 43; u++) V.set(u, 0, 10, M.white);   // H
  for (const v of [-11, 11]) V.box(-20, -12, v, v, 9, 10, Y.rib);                         // tenders in their davits
  rails(V, H, -46, 32);
  caulk(V);
  sailor(V, 4, 23, M.navy);
  return V.finalize();
});
/** The superyacht's helicopter, nose to +u, sitting on its skids at z 0, in her livery: a dark cabin with a gold line,
 *  a glass nose and a gold fin on its tail boom. Its rotor is `rotorVox`, drawn spinning above it. */
export function heliVox(): Vox {
  const V = new Vox(-10, 5, -3, 3, 6);
  for (const v of [-2, 2]) { V.box(-3, 3, v, v, 0, 0, M.iron); V.set(-1, v, 1, M.iron); V.set(2, v, 1, M.iron); }   // skids and struts
  V.box(-2, 2, -2, 2, 2, 3, M.white); V.box(-2, 2, -1, 1, 1, 3, Y.carbon); V.box(3, 3, -1, 1, 1, 2, M.window); V.box(1, 2, -1, 1, 3, 3, M.window);   // cabin, nose glass
  for (const v of [-2, 2]) { V.box(-2, 1, v, v, 2, 2, M.flag); V.box(0, 2, v, v, 3, 3, M.window); }
  V.box(-9, -3, 0, 0, 3, 3, Y.carbon); V.box(-10, -9, 0, 0, 4, 5, M.flag);                 // tail boom and fin
  V.set(-10, 1, 4, M.white); V.set(0, 0, 4, M.iron);                                      // tail rotor and mast
  return V;
}
/**
 * Where each sail's spinnaker flies (game/special.ts): from the mast at `u` it's hoisted to `top`, and its foot is
 * spread at `z` out ahead of the bow at `bow`. Every boat under sail has one.
 */
export const SPINNAKER: Partial<Record<BoatId, { u: number; z: number; top: number; bow: number }>> = {
  skiff: { u: 4, z: 7, top: 28, bow: 18 }, boatdev: { u: 1, z: 6, top: 34, bow: 17 }, catamaran: { u: 2, z: 7, top: 32, bow: 23 },
  schooner: { u: 13, z: 10, top: 39, bow: 44 }, yacht: { u: 5, z: 7, top: 46, bow: 33 }, cutter: { u: 2, z: 7, top: 29, bow: 31 },
};
/**
 * A spinnaker, its origin at the foot of the mast it's hoisted on: a striped balloon of sail from the masthead (`H`
 * up) to a foot `F` ahead, bellying out forward and widest a third of the way up.
 */
export function spinnakerVox(H: number, F: number): Vox {
  const W = H * 0.62, D = W * 0.42, hw0 = Math.ceil(W / 2) + 1;
  const V = new Vox(-1, Math.ceil(F + D) + 2, -hw0, hw0, H + 1);
  const band = (t: number): number => t < 0.28 ? butter : t < 0.48 ? M.white : t < 0.8 ? M.sailred : M.white;
  for (let z = 0; z <= H; z++) {
    const t = z / H, hw = W / 2 * Math.pow(Math.sin(Math.PI * (0.15 + 0.85 * t)), 0.8), base = F * (1 - t), belly = D * Math.sin(Math.PI * (0.08 + 0.84 * t));
    let prev = -1;
    for (let v = -Math.floor(hw); v <= Math.floor(hw); v++) {
      const u = Math.round(base + belly * Math.sqrt(Math.max(0, 1 - (v / (hw + 0.5)) ** 2)));
      const lo = prev < 0 ? u : Math.min(u, prev), hi = prev < 0 ? u : Math.max(u, prev);
      for (let q = lo; q <= hi; q++) V.set(q, v, z, band(t + v * 0.32 / W));
      prev = u;
    }
  }
  return V;
}
/** A four-bladed main rotor, its hub at the centre. */
export function rotorVox(): Vox {
  const V = new Vox(-7, 7, -7, 7, 1);
  V.box(-7, 7, 0, 0, 0, 0, M.iron); V.box(0, 0, -7, 7, 0, 0, M.iron);
  for (const tip of [-7, 7]) { V.set(tip, 0, 0, M.flag); V.set(0, tip, 0, M.flag); }
  return V;
}
// a cruise liner: a long white hull with a navy boot and a row of portholes, five tiers of decks stepping back fore
// and aft with balcony glass right round, orange lifeboats in their davits, a bridge with wings across her front, two
// raked coral funnels with white bands, a sun deck with a pool and a water slide, an aft terrace pool, and radomes
const LINER = lazyVox(() => {
  const V = new Vox(-74, 76, -18, 18, 50), H = buildHull(V, { HL: 70, shoulder: 0.6, HB: 15, HZ: 9, paint: M.white, stripe: M.navy, gun: M.white, boot: M.navy, deckFrom: -80, deckZ: 7, floorMat: Y.teak, deckMat: Y.teak, transom: 0.9, sternPow: 6, entry: 0.8, rake: 0.3 });
  for (let u = -59; u <= 60; u += 4) for (const s of [-1, 1]) {                           // portholes
    const v = s * Math.floor(H.hw(u, 5) + 0.3);
    if (V.get(u, v, 5) === enamel(M.white) && (u + 59) % 16 < 12) V.box(u, u + 1, v, v, 4, 5, Y.tint);
  }
  cabin(V, { u0: -57, u1: 47, hv: 12, z0: 10, z1: 13, rake: 0, win: [11, 12] });
  cabin(V, { u0: -52, u1: 41, hv: 11, z0: 15, z1: 18, rake: 2, win: [16, 17] });
  cabin(V, { u0: -46, u1: 38, hv: 10, z0: 20, z1: 22, rake: 2, win: [21, 22] });
  cabin(V, { u0: -31, u1: 36, hv: 9, z0: 24, z1: 25, rake: 1, win: [25], roof: Y.teak, rim: M.white });
  V.box(30, 36, -14, 14, 24, 25, M.white); V.box(31, 36, -14, 14, 25, 25, Y.tint); V.box(30, 37, -14, 14, 26, 26, M.white);   // the bridge and its wings
  for (let u = -40; u <= 34; u += 9) for (const s of [-1, 1]) {                           // lifeboats in their davits
    V.box(u, u + 5, s * 14, s * 14, 15, 16, M.orange); V.box(u + 1, u + 4, s * 14, s * 14, 17, 17, M.white);
  }
  for (const base of [-24, -9]) for (let z = 27; z <= 39; z++) for (let du = -5; du <= 5; du++) for (let dv = -4; dv <= 4; dv++) {   // the funnel, raked aft
    if ((du / 5) ** 2 + (dv / 4) ** 2 > 1) continue;
    V.set(base + du - Math.floor((z - 27) / 3), dv, z, z >= 35 ? M.redp : z >= 32 ? M.white : M.navy);
  }
  for (let u = -3; u <= 6; u++) for (let v = -5; v <= 5; v++) V.set(u, v, 26, Math.abs(v) === 5 || u === -3 || u === 6 ? Y.cream : Y.pool);   // the sun-deck pool
  // A continuous coil, with its entry supported by the centre post.
  V.box(12, 12, 0, 0, 27, 32, Y.chrome);
  V.box(12, 16, 0, 0, 32, 32, Y.chrome);
  for (let k = 0; k <= 48; k++) {
    const a = k / 48 * Math.PI * 2.2, z = 33 - Math.round(k / 8);
    V.set(12 + Math.round(Math.cos(a) * 4), Math.round(Math.sin(a) * 6), z, k % 8 < 4 ? M.redp : M.gilt);
  }
  for (let u = -44; u <= -34; u++) for (let v = -6; v <= 6; v++) V.set(u, v, 23, Math.abs(v) === 6 || u === -44 || u === -34 ? Y.cream : Y.pool);   // the aft terrace pool
  for (const v of [-9, -6, 5, 8]) lounger(V, -51, v, 20);
  for (const v of [-7, -4, 3, 6]) lounger(V, 20, v, 27);
  V.box(32, 32, 0, 0, 27, 36, Y.chrome); V.box(32, 32, -5, 5, 34, 34, Y.chrome);
  for (const v of [-3, 3]) for (let dz = 0; dz <= 2; dz++) for (let dv = -2; dv <= 2; dv++) for (let du = -2; du <= 2; du++) if (Math.hypot(du, dv, dz) <= 2.2) V.set(28 + du, v + dv, 27 + dz, M.white);   // radomes
  rails(V, H, 55, 66);
  caulk(V);
  sailor(V, 33, 27, M.navy);
  return V.finalize();
});
// the boat.dev sloop: its logo in voxels, traced from the SVG (x 0..498 bow to stern, y 0..462 top down): a tall sail
// on the forestay, a smaller one aft with a diagonal gap between them, in the brand blue, over a white hull with a
// teak deck, a cockpit and a swim step under the overhanging stern
const BD = { blue: mat(['#1e2672', '#284ecd', '#457bfa']) };
const BOATDEV = lazyVox(() => {
  const V = new Vox(-17, 17, -7, 7, 37), H = buildHull(V, { HL: 15, HB: 5.5, HZ: 4, paint: M.white, stripe: BD.blue, gun: M.white, boot: Y.carbon, deckFrom: -40, deckZ: 2, floorMat: Y.teak, deckMat: Y.teak, transom: 0.85, sternPow: 6, entry: 0.8, rake: 0.35 });
  const U = (x: number) => Math.round(14 - x / 498 * 27), Z = (y: number) => Math.round(6 + (361 - y) * 0.08), P = (x: number, y: number): [number, number] => [U(x), Z(y)];
  for (let u = -9; u <= -4; u++) for (let v = -2; v <= 2; v++) V.set(u, v, H.top(u), 0);     // the cockpit well
  sail(V, [P(234, 4), P(44, 338), P(244, 338), P(321, 240)], () => 0, BD.blue);
  const A = 30;                                                                              // the aft sail set back a little so the gap reads
  sail(V, [P(453 + A, 132), P(284 + A, 338), P(494 + A, 338)], () => 0, BD.blue);
  V.box(U(234), U(234), 0, 0, 3, Z(4), Y.chrome); V.line([U(234), 0, Z(4)], [13, 0, 7], Y.chrome);   // mast and forestay
  V.box(U(453 + A), U(453 + A), 0, 0, 3, Z(132), Y.chrome); V.line([U(284 + A), 0, 7], [U(494 + A), 0, 7], Y.chrome);   // mizzen and its boom
  V.box(-16, -13, -3, 3, 2, 2, Y.teak);                                                       // the swim step
  wheel(V, -8, 0, 5);
  rails(V, H, -2, 12);
  caulk(V);
  sailor(V, -7, 2, M.fhull);
  return V.finalize();
});
// your warships (pirateships.ts): a cutter on the pirates' sloop hull in navy colours, and steel hulls of their own
const CUTTER = lazyVox(() => navyVox('sloop').finalize()), CARRIER = lazyVox(() => navyVox('carrier').finalize());
const PATROL = lazyVox(() => navyVox('patrol').finalize()), GUNBOAT = lazyVox(() => navyVox('gunboat').finalize());
const DREADNOUGHT = lazyVox(() => navyVox('dreadnought').finalize()), DESTROYER = lazyVox(() => navyVox('destroyer').finalize()), MISSILE_CRUISER = lazyVox(() => navyVox('cruiser').finalize());
// smoke outlets in local [u, v, z] (top centre of each funnel)
export const FUNNEL: Partial<Record<BoatId, Vec3>> = { research: [0, 0, 19], drifter: [-5, 0, 31], flagship: [-1, 0, 30], icebreaker: [-3, 0, 27], gunboat: [-7, 0, 14], dreadnought: [0, 0, 22], destroyer: [2, 0, 17], missile: [-10, 0, 16], carrier: [-9, 12, 22], liner: [-28, 0, 40] };

export interface BoatModel {
  vox: Vox;
  /** rowed: sprites and meshes get animated oars */
  oars?: boolean;
  /** sprite radius (room for the oars) and the height below which the dark contact edge is drawn */
  rad: number; outlineZ: number;
  /** the hull material that paint jobs replace */
  hull: number;
}
export const BOAT_MODELS: Record<BoatId, BoatModel> = {
  row: { vox: BOAT, oars: true, rad: BOAT_RAD, outlineZ: HZ + 1, hull: M.paint },
  skiff: { get vox() { return SKIFF(); }, rad: 21, outlineZ: 6, hull: M.skiff },
  boatdev: { get vox() { return BOATDEV(); }, rad: 21, outlineZ: 5, hull: M.white },
  launch: { get vox() { return LAUNCH(); }, rad: 22, outlineZ: 7, hull: Y.green },
  trawler: { get vox() { return TRAWLER(); }, rad: 28, outlineZ: 9, hull: M.trawl },
  schooner: { get vox() { return SCHOONER(); }, rad: 46, outlineZ: 10, hull: M.schoon },
  drifter: { get vox() { return DRIFTER(); }, rad: 42, outlineZ: 11, hull: M.coal },
  flagship: { get vox() { return FLAGSHIP(); }, rad: 50, outlineZ: 13, hull: M.fhull },
  speedboat: { get vox() { return SPEEDBOAT(); }, rad: 18, outlineZ: 5, hull: M.white },
  catamaran: { get vox() { return CATAMARAN(); }, rad: 24, outlineZ: 5, hull: M.white },
  research: { get vox() { return RESEARCH(); }, rad: 33, outlineZ: 8, hull: M.fhull },
  yacht: { get vox() { return YACHT(); }, rad: 40, outlineZ: 5, hull: Y.carbon },
  icebreaker: { get vox() { return ICEBREAKER(); }, rad: 40, outlineZ: 10, hull: Y.ice },
  motoryacht: { get vox() { return MOTORYACHT(); }, rad: 43, outlineZ: 7, hull: M.white },
  superyacht: { get vox() { return SUPERYACHT(); }, rad: 58, outlineZ: 8, hull: Y.carbon },
  cutter: { get vox() { return CUTTER(); }, rad: 26, outlineZ: 6, get hull() { return NAVY_PAINT; } },
  patrol: { get vox() { return PATROL(); }, rad: 34, outlineZ: 6, get hull() { return WHITE_PAINT; } },
  gunboat: { get vox() { return GUNBOAT(); }, rad: 30, outlineZ: 6, get hull() { return GREY_PAINT; } },
  dreadnought: { get vox() { return DREADNOUGHT(); }, rad: 54, outlineZ: 8, get hull() { return GREY_PAINT; } },
  destroyer: { get vox() { return DESTROYER(); }, rad: 40, outlineZ: 6, get hull() { return GREY_PAINT; } },
  missile: { get vox() { return MISSILE_CRUISER(); }, rad: 48, outlineZ: 7, get hull() { return GREY_PAINT; } },
  carrier: { get vox() { return CARRIER(); }, rad: 66, outlineZ: 9, get hull() { return GREY_PAINT; } },
  liner: { get vox() { return LINER(); }, rad: 80, outlineZ: 9, hull: M.white },
};
/** Fighting ships whose gunports are built into the hull (no gun carriages added on deck for their broadsides). */
const WARSHIPS = new Set<BoatId>(['cutter', 'patrol', 'gunboat', 'dreadnought', 'destroyer', 'missile', 'carrier']);
export const hasOars = (id: BoatId): boolean => !!BOAT_MODELS[id].oars;

// where gear goes on each hull: [u, v, z] (z = the layer the item sits on)
interface Mount {
  crew: Vec3; cook: Vec3; pump: Vec3; flag: Vec3; lamp: Vec3; sonar: Vec3;
  /** rod holder; only the first point is used */
  rod: [Vec3, Vec3];
  ice: Vec3; tackle: Vec3; net: Vec3; ant: Vec3; anchor: Vec3;
}
/** Gear spots for a hull of half-length L and half-beam B with its deck at z: a reasonable layout for boats without their own. */
function autoMount(L: number, B: number, z: number): Mount {
  const u = (k: number) => Math.round(L * k), v = (k: number) => Math.round(B * k);
  return {
    crew: [u(0.3), v(-0.4), z], cook: [u(-0.45), v(0.3), z], pump: [u(-0.35), v(0.45), z], flag: [u(-0.78), 0, z + 1], lamp: [u(-0.78), 2, z], sonar: [u(0.4), v(-0.3), z],
    rod: [[u(-0.6), v(0.6), z + 1], [u(-0.8), v(0.9), z + 8]], ice: [u(-0.5), v(-0.4), z], tackle: [u(-0.55), v(0.35), z], net: [u(-0.33), v(-0.65), z], ant: [u(-0.75), v(0.5), z], anchor: [u(0.85), v(0.15), z + 1],
  };
}
const MOUNT: Record<BoatId, Mount> = {
  boatdev: autoMount(15, 5.5, 4), speedboat: autoMount(15, 5.5, 2), catamaran: { ...autoMount(20, 5, 5), flag: [-14, 6, 6], lamp: [-14, -6, 6], anchor: [15, 6, 6] }, research: autoMount(28, 9, 6),
  yacht: autoMount(30, 8, 4), icebreaker: autoMount(34, 11.5, 7), motoryacht: autoMount(38, 11, 5), superyacht: autoMount(52, 13, 6), liner: autoMount(70, 15, 8),
  cutter: autoMount(17, 6.2, 4), patrol: autoMount(26, 7.5, 5), gunboat: autoMount(22, 7, 5),
  dreadnought: autoMount(46, 11, 7), destroyer: autoMount(32, 6.5, 5), missile: autoMount(40, 9, 6), carrier: { ...autoMount(58, 12, 10), rod: [[-35, 7, 10], [-46, 11, 18]], anchor: [49, 2, 10] },
  row: { crew: [7, 0, 5], cook: [-10, -2, 5], pump: [-6, 3, 2], flag: [-13, 0, 6], lamp: [-12, 0, 6], sonar: [7, -2, 5], rod: [[-8, 4, 6], [-13, 8, 13]], ice: [-8, -2, 2], tackle: [-9, 2, 5], net: [10, 0, 7], ant: [-11, 4, 6], anchor: [12, 3, 6] },
  skiff: { crew: [-3, -2, 5], cook: [-9, 2, 2], pump: [-5, 3, 2], flag: [4, 0, 30], lamp: [-14, 3, 6], sonar: [7, 2, 5], rod: [[-8, 4, 5], [-13, 8, 12]], ice: [-6, -3, 2], tackle: [-2, 2, 5], net: [-10, 0, 2], ant: [-14, -3, 6], anchor: [15, 3, 6] },
  launch: { crew: [9, -2, 8], cook: [-12, 2, 5], pump: [-10, -4, 2], flag: [-15, 2, 7], lamp: [-15, 0, 7], sonar: [2, -2, 12], rod: [[-12, 5, 6], [-17, 9, 13]], ice: [-14, -3, 2], tackle: [-14, 2, 2], net: [-4, 0, 2], ant: [0, 3, 11], anchor: [12, 0, 8] },
  trawler: { crew: [10, -4, 6], cook: [-3, 3, 6], pump: [-15, -6, 6], flag: [5, 0, 28], lamp: [-5, -4, 15], sonar: [-13, -4, 15], rod: [[-14, 7, 9], [-19, 11, 16]], ice: [16, 1, 6], tackle: [7, -5, 6], net: [1, -5, 6], ant: [-8, -4, 15], anchor: [21, 4, 10] },
  schooner: { crew: [5, -5, 7], cook: [-16, 3, 7], pump: [-11, 5, 7], flag: [-31, 3, 11], lamp: [-30, -4, 11], sonar: [-23, 1, 12], rod: [[-16, 8, 10], [-22, 12, 17]], ice: [-14, -6, 7], tackle: [-11, -6, 7], net: [22, 0, 7], ant: [-21, -3, 12], anchor: [30, 3, 12] },
  drifter: { crew: [7, -7, 8], cook: [-22, 4, 8], pump: [-8, 5, 8], flag: [-30, 0, 33], lamp: [22, 0, 35], sonar: [-15, -3, 17], rod: [[-24, 8, 11], [-30, 13, 18]], ice: [-26, -6, 8], tackle: [-21, -5, 8], net: [17, -5, 8], ant: [-12, 3, 17], anchor: [32, 4, 13] },
  flagship: { crew: [-12, -4, 10], cook: [-5, 5, 10], pump: [-34, -9, 10], flag: [-39, 0, 30], lamp: [32, 0, 31], sonar: [23, 3, 27], rod: [[-30, 12, 13], [-36, 15, 21]], ice: [-7, -10, 10], tackle: [-14, -10, 10], net: [-15, 0, 12], ant: [17, -8, 27], anchor: [40, 6, 13] },
};
// A clear loading bay, independent of the rig. Hold crates stack vertically, pots
// on the other side and fish in the centre tray. z is the first free deck layer.
const BAY: Record<BoatId, Vec3> = {
  row: [-7, 0, 2], skiff: [-7, 0, 2], boatdev: [-5, 0, 3], launch: [-9, 0, 4],
  trawler: [-3, 0, 6], schooner: [-16, 0, 7], drifter: [-23, 0, 11], flagship: [-21, 0, 12],
  speedboat: [-7, 0, 3], catamaran: [-8, -3, 9], yacht: [-15, 0, 3], research: [-8, 2, 9],
  icebreaker: [-14, 3, 11], motoryacht: [-23, 0, 12], superyacht: [-20, 0, 17], liner: [-33, 0, 24],
  cutter: [-5, 0, 4], patrol: [-10, 0, 5], gunboat: [-11, 0, 5], dreadnought: [-25, 0, 7],
  destroyer: [-26, 0, 5], missile: [-26, 0, 6], carrier: [-24, 10, 10],
};

/** Every material that is sailcloth, for weather to hole (pirateships.ts adds its own). */
export const SAIL_MATS = new Set<number>([M.sail, M.sailSeam, M.sailred, butter, BD.blue, M.sailblk, M.sailblkS]);
// what a hull looks like burnt, and a shot hole in it
const CHAR = mat(['#141210', '#221e1a', '#332c26']), HOLE = mat(['#08080a', '#0e0e12', '#16161c']);
/**
 * Battle damage on a model: `torn` (0..2) holes the sails in ragged patches, `scorch` (0..2) chars the topsides and
 * knocks shot holes in them, from the waterline up to `hullTop`. Patches come from a hash of each voxel's place and
 * the seed, so a ship always tears the same way and only gets worse.
 */
export function weather(V: Vox, torn: number, scorch: number, seed: number, hullTop = 10): void {
  const holeAt = [0, 0.16, 0.38][torn] ?? 0.38, charAt = [0, 0.14, 0.3][scorch] ?? 0.3, stoveAt = [0, 0.015, 0.05][scorch] ?? 0.05;
  const layer = V.nu * V.nv;
  for (let i = 0; i < V.d.length; i++) {
    const m = V.d[i];
    if (!m) continue;
    const z = Math.floor(i / layer), r = i - z * layer, v = Math.floor(r / V.nu) + V.v0, u = r - Math.floor(r / V.nu) * V.nu + V.u0;
    if (SAIL_MATS.has(m)) { if (holeAt && hash01((u >> 1) + seed, (z >> 1) * 7 + v, 501) < holeAt) V.d[i] = 0; continue; }
    if (z < 2 || z > hullTop || EMISSIVE.has(m)) continue;
    if (stoveAt && hash01(u + seed, z * 13 + v, 503) < stoveAt) V.d[i] = HOLE;
    else if (charAt && hash01((u >> 2) + seed, (z >> 1) * 5 + (v >> 2), 502) < charAt) V.d[i] = CHAR;
  }
}
export function cloneVox(V: Vox): Vox { const c = new Vox(V.u0, V.u0 + V.nu - 1, V.v0, V.v0 + V.nv - 1, V.nz); c.d.set(V.d); return c; }
const PLATE = [0, M.copper, M.ironp, M.steel, M.gilt];   // hull plating material by level (0 = unplated)
// At z=2 only these tagged boot colours are plating, never fittings of the same colour.
const STRIPE: Record<BoatId, number> = {
  row: M.stripe, skiff: M.paint, launch: M.white, trawler: M.white, schooner: M.schband, drifter: M.dred, flagship: M.fband, boatdev: Y.carbon,
  speedboat: Y.race, catamaran: M.navy, research: M.white, yacht: M.white, icebreaker: M.white, motoryacht: Y.carbon, superyacht: M.gilt, liner: M.navy,
  get cutter() { return NAVY_TRIM; }, get patrol() { return STEEL_BOOT; }, get gunboat() { return STEEL_BOOT; },
  get dreadnought() { return STEEL_BOOT; }, get destroyer() { return STEEL_BOOT; }, get missile() { return STEEL_BOOT; }, get carrier() { return STEEL_BOOT; },
};
/** What a boat visibly carries: paint, plating and the level of each piece of fitted gear (0 = none). */
export interface Fit {
  paint: string;
  plate: number; prop: number; lantern: number; sonar: number; rod: number; ice: number; tackle: number;
  net: number; radio: number; anchor: number; hold: number;
  /** fish piled on deck, 0..3 */
  pile: number;
  deckhand: number; cook: number; quarter: number; bilge: number; reel: number;
  /** 1 if the ship's cat is aboard */
  pet: number;
  pots: number; harpoon: number; bell: number;
  /** arms (game/arms.ts): broadside guns a rail (0..3), the bow swivel, a mortar, a keg rack, an iron ram */
  cannon: number; swivel: number; mortar: number; kegs: number; ram: number;
  /** a pirate: 1 for black sails and the Jolly Roger, 2 when she has struck her colours (a white flag) */
  jolly: number;
  /** battle damage, 0..2 each: sails holed by shot, hull charred and stove in (see weather) */
  torn?: number; scorch?: number;
  /** the captain's own look on the rowboat (see lookSeed); 0 or missing is the plain classic look */
  look?: number;
}
type Put = (u: number, v: number, z: number, m: number) => void;

// ---------- the captain's look ----------
// Every rowboat is a little different: the rower's coat and hat, the trim along the gunwale, a pennant at the stern
// and what sits on the stern seat all come from a hash of the captain's name, so everyone sees the same boat for you.
// Paint jobs still colour the hull and plating still covers the trim; gear fitted later takes the stern seat.
const LOOK_COAT = [M.coat, M.redp, M.net, M.fhull, mat(['#53234e', '#9958b5', '#c7bdff']), M.trawl, M.orange, M.white];
const LOOK_HAT = [M.iron, M.redp, M.net, M.white, M.door, M.flag];
const LOOK_TRIM = [M.stripe, M.redp, M.net, M.gilt, M.launch, M.schoon, M.iron];
const LOOK_FLAG = [M.redp, M.white, M.stripe, M.flag, M.net, M.orange];
interface Look { coat: number; hat: number; trim: number; flagA: number; flagB: number; split: boolean; stern: number }
const looks = new Map<number, Look>();
/** A stable non-zero look seed from a captain's name (FNV-1a). */
export function lookSeed(name: string): number {
  return fnv1a(name) || 1;
}
function lookOf(seed: number | undefined): Look | null {
  if (!seed) return null;
  let l = looks.get(seed);
  if (!l) {
    let h = seed >>> 0;
    const pick = (n: number): number => { const r = h % n; h = (Math.floor(h / n) ^ (Math.imul(h, 0x9e3779b1) >>> 7)) >>> 0; return r; };
    const coat = pick(LOOK_COAT.length), hat = (coat + 1 + pick(LOOK_HAT.length - 1)) % LOOK_HAT.length;   // never coat-coloured
    const a = pick(LOOK_FLAG.length), b = (a + 1 + pick(LOOK_FLAG.length - 1)) % LOOK_FLAG.length;
    l = { coat: LOOK_COAT[coat], hat: LOOK_HAT[hat], trim: LOOK_TRIM[pick(LOOK_TRIM.length)], flagA: LOOK_FLAG[a], flagB: LOOK_FLAG[b], split: pick(2) === 1, stern: pick(4) };
    looks.set(seed, l);
  }
  return l;
}
/** The rower's coat material for a look seed, for the oar arms drawn outside the model. */
export const lookCoat = (seed: number | undefined): number => lookOf(seed)?.coat ?? M.coat;
/** The pennant on a staff at the stern, streaming aft, and one thing on the stern seat. Only fills empty space. */
function lookExtras(eq: Fit, put: Put): void {
  const lk = lookOf(eq.look);
  if (!lk) return;
  for (let z = 7; z <= 9; z++) put(-13, 0, z, M.post);
  for (const [u, v] of [[-14, 0], [-14, 1], [-15, 0], [-15, 1], [-16, 0]]) put(u, v, 9, lk.split && u <= -15 ? lk.flagB : u === -16 ? lk.flagB : lk.flagA);
  const u = -9, v = -1, z = 5;
  if (lk.stern === 0) { put(u, v, z, M.iron); put(u, v + 1, z, M.iron); put(u - 1, v, z, M.iron); put(u - 1, v + 1, z, M.window); }   // a bucket of water
  else if (lk.stern === 1) { put(u, v, z, lk.trim); put(u, v + 1, z, lk.trim); put(u - 1, v, z, lk.trim); put(u - 1, v + 1, z, lk.trim); put(u, v, z + 1, lk.trim); }   // a folded tarp
  else if (lk.stern === 2) { put(u, v, z, M.crate); put(u - 1, v, z, M.crate); put(u, v + 1, z, M.band); put(u - 1, v + 1, z, M.crate); put(u, v, z + 1, M.crate); }   // a bait box
  else { put(u, v, z, M.wetp); put(u - 1, v + 1, z, M.wetp); put(u, v + 1, z, M.fishm); }   // a net bag
}

// paint jobs swap the hull material; plating swaps the bottom and the waterline band; better sails get red cloth
function recolour(id: BoatId, eq: Fit, V: Vox): void {
  const model = BOAT_MODELS[id], remap = new Map<number, number>();
  const paint = eq.paint === 'classic' ? 0 : PAINT_MAT[eq.paint];
  const plate = PLATE[eq.plate] ?? 0;
  const look = id === 'row' ? lookOf(eq.look) : null;
  const sides = enamel(model.hull), belt = waterline(STRIPE[id]);
  if (look) { remap.set(M.coat, look.coat); remap.set(M.redp, look.hat); remap.set(belt, look.trim); }
  if (paint) remap.set(sides, paint);
  if (plate) { remap.set(M.bottom, plate); remap.set(belt, plate); }
  const layer = V.nu * V.nv, sails = id === 'skiff' || id === 'schooner';
  for (let i = 0; i < V.d.length; i++) {
    const original = V.d[i], z = Math.floor(i / layer);
    let material = remap.get(original) ?? original;
    // The orange in the Kingfisher ramp is otherwise only visible in CPU portraits.
    if (eq.paint === 'kingfisher' && original === sides && z === 3 && V.u0 + i % V.nu > model.rad * 0.4) material = wing;
    if (sails && original === M.sail && eq.prop >= 2) material = eq.prop >= 4 || z < 15 ? M.sailred : M.sail;
    if (eq.jolly && (original === M.sail || original === M.sailred || original === butter)) material = M.sailblk;
    if (eq.jolly && original === M.sailSeam) material = M.sailblkS;
    V.d[i] = material;
  }
}
// Find the nearest clear patch of deck to a fitting's socket. Check the whole
// footprint before placing it: a deckhouse or a stack must not swallow half a sailor.
function berth(V: Vox, [u0, v0, z0]: Vec3, width: number, depth: number, height: number): Vec3 {
  let best = Infinity, spot: Vec3 = [u0, v0, z0];
  for (let u = u0 - 6; u <= u0 + 6; u++) for (let v = v0 - 5; v <= v0 + 5; v++) {
    const distance = Math.abs(u - u0) + Math.abs(v - v0);
    if (distance >= best || !V.inb(u, v, 0) || !V.inb(u + width - 1, v + depth - 1, 0)) continue;
    for (let z = Math.max(2, z0 - 1); z <= V.nz - height; z++) {
      const score = distance + Math.abs(z - z0) * 0.6;
      if (score >= best || !V.get(u, v, z - 1)) continue;
      let supported = 0, clear = true;
      for (let a = 0; a < width && clear; a++) for (let b = 0; b < depth && clear; b++) {
        if (V.get(u + a, v + b, z - 1)) supported++;
        for (let h = 0; h < height; h++) if (V.get(u + a, v + b, z + h)) { clear = false; break; }
      }
      if (clear && supported * 2 >= width * depth) { best = score; spot = [u, v, z]; }
    }
  }
  return spot;
}
function deckGear(V: Vox, m: Mount, eq: Fit): void {
  if (eq.lantern > 0) {
    const [u, v, z] = m.lamp;
    V.box(u, u, v, v, z, z + 3, M.iron); V.box(u, u + 1, v, v + 1, z + 3, z + 4, M.lamp);
    if (eq.lantern >= 2) { V.set(u, v, z + 5, M.lamp); V.set(u, v, z + 6, M.iron); }
    if (eq.lantern >= 3) { V.set(u + 1, v, z + 4, M.lamp); V.set(u - 1, v, z + 4, M.lamp); }
  }
  if (eq.sonar > 0) {
    const [u, v, z] = berth(V, m.sonar, 2, 2, 3);
    V.box(u, u + 1, v, v + 1, z, z, M.iron); V.set(u + 1, v, z, M.window);
    if (eq.sonar >= 2) V.box(u, u + 1, v, v + 1, z + 1, z + 1, M.white);
    if (eq.sonar >= 3) V.line([u, v, z + 2], [u, v, z + 6], M.iron);
  }
  for (let k = 0; k < Math.min(3, eq.rod + 1); k++) {
    // a light bamboo rod resting in a holder on the gunwale, leaning out over the water (not straight up,
    // where a dark pole read as a smoke plume); white tip, iron reel at the butt
    const [[u0, v0, z0]] = m.rod, sg = k % 2 ? -1 : 1, du = -2 * Math.floor(k / 2);
    const B: Vec3 = [u0 + du, sg * v0, z0], T: Vec3 = [u0 + du - 3, sg * (v0 + 7), z0 + 4];
    const at = (f: number): Vec3 => [B[0] + (T[0] - B[0]) * f, B[1] + (T[1] - B[1]) * f, B[2] + (T[2] - B[2]) * f];
    V.line(B, at(0.75), M.seat);
    V.line(at(0.8), T, M.white);
    V.set(B[0], B[1], B[2], M.iron);
  }
  if (eq.ice > 0) {
    const [u, v, z] = berth(V, m.ice, 3, 3, 2);
    V.box(u, u + 2, v, v + 2, z, z + 1, M.white); V.box(u, u + 2, v, v + 2, z + 1, z + 1, eq.ice >= 3 ? M.fishm : Y.chrome); V.set(u + 1, v + 1, z + 1, M.stripe);
  }
  if (eq.tackle > 0) { const [u, v, z] = berth(V, m.tackle, 2, 2, 1); V.box(u, u + 1, v, v + 1, z, z, M.tackle); V.set(u, v, z, M.flag); }
  if (eq.net > 0) {
    const [u, v, z] = berth(V, m.net, 4, 1, 4);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const rim = a === 0 || a === 3 || b === 0 || b === 3;
      if (rim) V.set(u + a, v, z + b, b === 3 && eq.net >= 2 ? M.orange : M.net);
    }
  }
  if (eq.radio > 0) {
    const [u, v, z] = m.ant, end = Math.min(z + 10, V.nz - 1);
    V.line([u, v, z], [u, v, end - 1], M.iron); V.set(u, v, end, M.redp);
  }
  if (eq.anchor > 0) {
    const [u, v, z] = m.anchor;
    V.line([u, v, z], [u, v, z - 3], M.iron); V.box(u - 1, u + 1, v, v, z - 3, z - 3, M.iron); V.set(u - 1, v, z - 2, M.iron); V.set(u + 1, v, z - 2, M.iron);
  }
}
// cargo crates for the hold upgrade and the catch piled on deck
function cargo(V: Vox, [u, v, z]: Vec3, eq: Fit, put: Put): void {
  // Always reserve the entire stack so a change in fill doesn't move the bay.
  if (eq.pile) {
    const [x, y, base] = berth(V, [u, v, z], 2, 2, 3);
    for (let k = 0; k < eq.pile; k++) for (let a = 0; a < 2; a++) {
      put(x, y + a, base + k, M.fishm);
      put(x + 1, y + a, base + k, a === k % 2 ? M.window : M.fishm);
    }
  }
  if (!eq.hold && !eq.pots) return;
  const [cu, cv, cz] = berth(V, [u, v - 2, z], 2, 2, 6);
  for (let k = 0; k < Math.min(3, eq.hold); k++) {
    const h = cz + k * 2;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      put(cu + a, cv + b, h, M.crate);
      put(cu + a, cv + b, h + 1, a === 0 ? M.band : M.buff);
    }
  }
  if (!eq.pots) return;
  const [pu, pv, pz] = berth(V, [u, v + 2, z], 2, 2, 6);
  for (let k = 0; k < Math.min(3, eq.pots); k++) {
    const h = pz + k * 2;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      put(pu + a, pv + b, h, M.net);
      put(pu + a, pv + b, h + 1, b ? M.launch : M.rope);
    }
  }
}
function crewAndFittings(V: Vox, m: Mount, eq: Fit, put: Put): void {
  const figure = (u: number, v: number, z: number, coat: number, hat: number) => {
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      put(u + a, v + b, z, coat); put(u + a, v + b, z + 1, coat); put(u + a, v + b, z + 2, M.skin); put(u + a, v + b, z + 3, hat);
    }
  };
  if (eq.deckhand > 0) { const [u, v, z] = berth(V, m.crew, 2, 2, 4); figure(u, v, z, eq.deckhand >= 2 ? M.redp : M.stripe, M.hat); }
  if (eq.cook > 0) {                               // in whites, with a tall hat
    const [u, v, z] = berth(V, m.cook, 2, 2, 5);
    figure(u, v, z, M.white, M.white); put(u, v, z + 4, M.white); put(u + 1, v + 1, z + 4, M.white);
  }
  if (eq.quarter > 0 && !eq.jolly) {                            // the quartermaster flies a pennant
    const [u, v, base] = m.flag, z = Math.min(base, V.nz - 7), cloth = eq.quarter >= 2 ? M.flag : M.redp;
    V.line([u, v, z], [u, v, z + 6], M.iron);
    for (let k = 0; k < 6; k++) V.box(u - 1 - k, u - 1 - k, v, v + 1, z + 4 + (k > 3 ? 1 : 0), z + 6, cloth);
  }
  if (eq.bilge > 0) {
    const [u, v, z] = berth(V, m.pump, 2, 2, 2);
    put(u, v, z, M.redp); put(u, v, z + 1, M.redp); put(u, v + 1, z, M.iron);
    if (eq.bilge >= 2) put(u + 1, v, z, M.redp);
  }
  if (eq.reel > 0) { const [[u0, v0, z0]] = m.rod; put(u0 - 1, v0, z0 + 1, M.gilt); }
}
// dry dock gear: a bow harpoon gun, a brass diving bell
function dryDockGear(m: Mount, eq: Fit, put: Put): void {
  if (eq.harpoon > 0) {
    const [u, , z] = m.anchor;
    put(u - 3, 0, z - 1, M.gun); put(u - 3, 0, z, M.gun);
    put(u - 3, 0, z + 1, M.iron); put(u - 3, 0, z + 2, M.iron);
    for (let k = 0; k < 4; k++) put(u - 3 + k, 0, z + 3, k === 3 ? M.white : M.iron);
  }
  if (eq.bell > 0) {
    const [u, v, z] = m.ice;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      put(u + a - 4, -v + c, z, M.copper);
      if (!a || !c) put(u + a - 4, -v + c, z + 1, M.copper);
    }
    put(u - 4, -v, z + 2, M.copper); put(u - 4, -v, z + 3, M.iron);
  }
}
// arms: broadside guns run out along both rails, a swivel on the bow, a squat mortar amidships, a keg rack at the stern,
// an iron ram at the stem; placed by reading the hull itself, so they fit any boat
function arms(V: Vox, eq: Fit, put: Put, hull: Vox = V): void {
  if (!eq.cannon && !eq.swivel && !eq.mortar && !eq.kegs && !eq.ram) return;
  let u0 = Infinity, u1 = -Infinity;                    // the hull's length, read off its bottom layers
  V.each((u, _v, z) => { if (z <= 3) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); } });
  if (!Number.isFinite(u0)) return;
  const top = (u: number, v: number): number => { for (let z = Math.min(V.nz - 1, 9); z >= 0; z--) if (V.get(u, v, z)) return z; return -1; };
  const mid = Math.round((u0 + u1) / 2), half = (u1 - u0) / 2;
  if (eq.swivel) {                                       // a post standing on whatever is at the bow, the barrel pointing ahead
    const bow = Math.round(u1 - half * 0.28), z = top(bow, 0) + 1;
    put(bow, 0, z, M.post); put(bow, 0, z + 1, M.iron); for (let k = 0; k < 3; k++) put(bow + k, 0, z + 2, M.iron);
  }
  const n = Math.min(3, eq.cannon);
  for (let g = 0; g < n; g++) for (const s of [-1, 1]) {
    // outermost voxel of the hull at this station, then a carriage just inside it and a barrel run out over the rail
    const u = mid + Math.round((g - (n - 1) / 2) * half * 0.36);
    let edge = 0;
    for (let v = 1; v < V.nv; v++) if (top(u, s * v) >= 0) edge = v;
    if (!edge) continue;
    const z = top(u, s * edge) + 1;
    put(u, s * (edge - 1), z - 1, M.gun); put(u + 1, s * (edge - 1), z - 1, M.gun);
    for (let k = 0; k < 3; k++) put(u, s * (edge - 1 + k), z, M.iron);
  }
  if (eq.mortar) {                                       // a fat iron bowl on a timber bed, mouth up
    const u = mid - Math.round(half * 0.15), z = top(u, 0) + 1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) put(u + a, b, z, M.gun);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) { put(u + a, b, z + 1, M.iron); put(u + a, b, z + 2, M.iron); }
  }
  if (eq.kegs) {                                         // a rack of kegs over the stern
    // on the hull near the water: a catamaran's stern is open water between the hulls, with only her helm above it
    const lowDeck = (u: number): boolean => { for (let z = 0; z <= 5; z++) if (hull.get(u, 0, z)) return true; return false; };
    let u = Math.round(u0 + half * 0.15);
    while (u < mid && !lowDeck(u)) u++;
    const z = top(u, 0) + 1;
    for (let v = -2; v <= 2; v++) put(u, v, z - 1, M.post);
    for (const v of eq.kegs >= 2 ? [-2, 0, 2] : [-1, 1]) { put(u, v, z, M.crate); put(u, v, z + 1, M.band); put(u + 1, v, z, M.crate); }
  }
  // Small wood blocks join projecting fittings to the raked hull.
  if (eq.ram) {
    for (let z = 2; z <= 4 && !V.get(u1 - 1, 0, z); z++) put(u1 - 1, 0, z, M.post);
  }
  if (eq.ram) for (let k = 0; k < 4; k++) {              // an iron beak at the stem, just above the water
    const z = 1, u = u1 - 1 + k;
    put(u, 0, z, M.iron); if (k < 2) { put(u, -1, z, M.iron); put(u, 1, z, M.iron); }
  }
}
// the Jolly Roger: a black flag with a white skull, flown from the ship's flag spot; or all white when she has struck
function jollyRoger(m: Mount, put: Put, white: boolean): void {
  const [u, v, z] = m.flag;
  for (let k = 0; k <= 7; k++) put(u, v, z + k, M.post);
  for (let a = 1; a <= 6; a++) for (let b = 0; b < 4; b++) put(u - a, v, z + 4 + b, white ? M.white : M.sailblk);
  if (!white) for (const [a, b] of [[3, 2], [4, 2], [3, 3], [4, 3], [2, 1], [5, 1], [2, 0], [5, 0]]) put(u - a, v, z + 4 + b, M.bone);   // skull, crossed bones
}
// the ship's cat curls up on a free deck spot toward the stern
function shipsCat(V: Vox): void {
  const L = Math.floor(V.u0 + V.nu * 0.3);
  const spot = berth(V, [L, 0, 5], 3, 2, 4);
  // a white cat with ginger patches, loafing: body 3x2, head up front, ears, tail
  const [u, v, z] = spot;
  V.box(u, u + 2, v, v + 1, z, z, M.cat); V.box(u, u + 1, v, v + 1, z + 1, z + 1, M.cat); V.set(u, v + 1, z + 1, M.catd);
  V.box(u + 2, u + 2, v, v + 1, z + 1, z + 2, M.catd); V.set(u + 2, v, z + 2, M.cat); V.set(u + 2, v, z + 3, M.catd); V.set(u + 2, v + 1, z + 3, M.catd);
  V.set(u - 1, v, z, M.catd); V.set(u - 1, v, z + 1, M.catd);
}
/** The boat's voxel model with this fit-out applied (a fresh copy, finalized). */
export function decorate(id: BoatId, eq: Fit): Vox {
  const V = cloneVox(BOAT_MODELS[id].vox), m = MOUNT[id];
  const put: Put = (u, v, z, mt) => { if (!V.get(u, v, z)) V.set(u, v, z, mt); };   // only into empty space
  recolour(id, eq, V);
  deckGear(V, m, eq);
  if (eq.hold || eq.pile || eq.pots) cargo(V, BAY[id], eq, put);
  crewAndFittings(V, m, eq, put);
  dryDockGear(m, eq, put);
  if (id === 'catamaran' && eq.ram) V.box(17, 17, -6, 6, 4, 4, M.post);
  arms(V, WARSHIPS.has(id) ? { ...eq, cannon: 0 } : eq, put, BOAT_MODELS[id].vox);
  if (eq.jolly) jollyRoger(m, put, eq.jolly === 2);
  if (eq.pet) shipsCat(V);
  if (id === 'row') lookExtras(eq, put);
  if (eq.torn || eq.scorch) weather(V, eq.torn ?? 0, eq.scorch ?? 0, 7, BOAT_MODELS[id].outlineZ);
  if (id === 'launch' && eq.prop >= 3) {
    V.box(-18, -16, -1, 1, 0, 8, 0);
    for (const v of [-3, 3]) {
      V.box(-18, -16, v - 1, v, 3, 7, M.iron);
      V.box(-18, -16, v - 1, v, 8, 8, M.white);
      V.box(-17, -17, v, v, 0, 2, M.iron);
      V.box(-15, -15, v - 1, v, 5, 5, M.iron);
    }
  }
  return V.finalize();
}
/** cache key for a decorated model: every fit field that changes how the boat looks */
export const eqSig = (id: BoatId, eq: Fit): string => [
  id, eq.paint, eq.plate, eq.prop, eq.lantern, eq.sonar, Math.min(2, eq.rod), eq.ice, eq.tackle, eq.net, eq.radio, eq.anchor,
  Math.min(3, eq.hold), eq.pile, eq.deckhand | 0, eq.cook | 0, eq.quarter | 0, eq.pet | 0, eq.pots | 0, eq.harpoon | 0, eq.bell | 0,
  eq.bilge | 0, eq.reel ? 1 : 0, id === 'row' ? eq.look ?? 0 : 0, eq.cannon | 0, eq.swivel | 0, eq.mortar | 0, eq.kegs | 0, eq.ram | 0, eq.jolly | 0, (eq.torn ?? 0) | 0, (eq.scorch ?? 0) | 0,
].join('|');
interface SpriteModel { vox: Vox; frames: Map<number, VoxFrame> }
const models = new Map<string, SpriteModel>();   // signature -> model and its rendered frames, most recent last
function modelFor(id: BoatId, eq: Fit): SpriteModel {
  const sig = eqSig(id, eq);
  let m = models.get(sig);
  if (m) { models.delete(sig); models.set(sig, m); return m; }
  m = { vox: decorate(id, eq), frames: new Map() };
  models.set(sig, m);
  while (models.size > 4) models.delete(models.keys().next().value!);
  return m;
}
/** the bare boat: classic paint, no gear */
export const PLAIN: Fit = {
  paint: 'classic', plate: 0, prop: 0, lantern: 0, sonar: 0, rod: 0, ice: 0, tackle: 0, net: 0, radio: 0, anchor: 0, hold: 0, pile: 0,
  deckhand: 0, cook: 0, quarter: 0, bilge: 0, reel: 0, pet: 0, pots: 0, harpoon: 0, bell: 0, cannon: 0, swivel: 0, mortar: 0, kegs: 0, ram: 0, jolly: 0,
};
/** Sprite of a boat at heading index ai (of NA) and oar pose (of NP, or SHIPPED); cached per fit-out. */
export function boatFrame(id: BoatId, ai: number, pose: number, eq: Fit = PLAIN): VoxFrame {
  const bm = BOAT_MODELS[id], m = modelFor(id, eq), k = ai * 16 + (bm.oars ? pose : 0);
  let f = m.frames.get(k);
  if (!f) {
    const g = bm.oars ? oarGeom(pose, eq.prop, pose, lookCoat(eq.look)) : { lines: [], points: [] };
    f = renderVox(m.vox, ai / NA * Math.PI * 2, { ...g, rad: bm.rad + 3, outlineZ: bm.outlineZ, silhouette: true });
    m.frames.set(k, f);
  }
  return f;
}

// ---------- floating crate ----------
export const CRATE = new Vox(-3, 3, -3, 3, 5);
(() => { CRATE.box(-2, 2, -2, 2, 0, 3, M.crate); for (const u of [-2, 2]) CRATE.box(u, u, -2, 2, 0, 3, M.band); CRATE.box(-2, 2, -2, 2, 0, 0, M.band); CRATE.finalize(); })();

