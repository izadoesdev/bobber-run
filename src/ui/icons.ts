import { Vox, mat, renderVox } from '../voxel';
import { M } from '../models';
import { planeVox } from '../pirateships';
import { SPECIES } from '../econ';
import { FISH_T, markAt } from '../fishart';
import { hash01 } from '../noise';
import { hex, toHex } from '../config';

// Die-cut controls. Only portraits, boats and fish use the world's pixel art.
const cloud = '<path fill="#8edeff" d="M8 21C0 21 1 11 8 11C8 2 22 2 23 12C32 11 32 21 24 21Z"/>';
const stickers: Record<string, string> = {
  coin:`<circle cx="17" cy="17" r="12" fill="#F39543"/><circle cx="14" cy="14" r="12" fill="#FFDB55"/><path d="M7 13q1-5 6-6" stroke="white"/><path d="M15 10l3 4-4 5-3-4Z" fill="#EE873F"/>`,
  bag:`<path fill="#FFAF60" d="M4 11h24l-2 16H6Z"/><rect x="3" y="9" width="26" height="7" rx="2" fill="#FFDB79"/><path d="M11 8V5q0-2 5-2t5 2v3M13 15v4h6v-4M9 22h4"/>`,
  heart:`<path d="M16 28 5 17Q-2 5 9 4q5 0 7 5 3-5 7-5 11 1 4 13Z" fill="#FF604D"/><path d="M7 12q0-4 4-4" stroke="white"/>`,
  sun:`<path d="M16 1v3m0 24v3M1 16h3m24 0h3M5 5l2 2m18 18 2 2M5 27l2-2M25 7l2-2"/><circle cx="16" cy="16" r="8" fill="#FFD64D"/>`,
  wind:`<path d="M3 11h12c7 0 5-10-1-7M3 16h21c7 0 6-10 1-8M6 21h12c7 0 5 10-1 7"/>`,
  float:`<path d="M16 11V3" stroke-width="5"/><path d="M16 9V3" stroke="#FFBF46" stroke-width="2"/><circle cx="16" cy="18" r="11" fill="white"/><path d="M5 18a11 11 0 1 1 22 0Z" fill="#FF604D"/><path d="M10 14q1-2 4-3" stroke="white" stroke-width="1.6"/><path d="M3 25q3 2 7 0t7 0 7 0 5 0" stroke-width="4"/><path d="M3 25q3 2 7 0t7 0 7 0 5 0" stroke="#66E9FE" stroke-width="1.6"/>`,
  menu:`<path d="M4 8h24M4 16h24M4 24h16" stroke-width="3.3"/>`,
  map:`<path d="M3 8l9-4 9 4 8-4v20l-8 4-9-4-9 4Z" fill="#8EDEFF"/><path d="M12 4v20l9 4V8Z" fill="#F7F4FF"/><path d="M14 12l5 5m0-5-5 5" stroke="#D84336"/>`,
  ship:`<path d="M16 2v17M18 4l9 12h-9Z" fill="#FF604D"/><path d="M13 6v10H5Z" fill="#FFE072"/><path d="M2 20h28l-6 8H8Z" fill="#7B8BFF"/><path d="M8 24h9" stroke="white"/>`,
  book:`<rect x="5" y="5" width="22" height="24" rx="3" fill="white"/><rect x="5" y="3" width="22" height="22" rx="3" fill="#BDADFF"/><path d="M10 4v20m4-11q5-7 9 0-4 7-9 0Z" fill="white"/>`,
  bait:`<path d="M4 13C6 1 25-1 28 12c2 11-10 14-14 10l-3-5c13 1 5-11-7-4Z" fill="#FF9473"/><path d="M14 22q-9-4-8 5 4 3 8-5ZM19 5l-2 6m9-3-6 6m7 4-6-2M11 9h.1"/>`,
  chum:`<path d="M6 12v-1Q6 3 16 3t10 9M5 12h22l-4 16H9Z" fill="#FF8565"/><path d="M4 12h24M9 18h14l-1 5H10Z" fill="white"/>`,
  market:`<path d="M5 14h22v14H5Z" fill="#FFD377"/><path d="M6 4h20l4 9Q28 19 22 15q-6 5-12 0-6 4-8-2Z" fill="#FF604D"/><path d="M12 5l-2 9m10-9 2 9" stroke="white" stroke-width="3"/><path d="M13 27v-7h6v7" fill="white"/>`,
  upgrade:`<path d="M14 28H6V13H2L12 3l10 10h-6v15Z" fill="#92DFFA"/><path d="M23 17v11m-5-5h10" stroke-width="3"/>`,
  ferry:`<path d="M4 6h24v7q-5 3 0 6v7H4v-7q5-3 0-6Z" fill="#FFB58C"/><path d="M20 9v2m0 4v2m0 4v2M10 15h5"/>`,
  anchor:`<circle cx="16" cy="6" r="4" fill="#8BE7FB"/><path d="M16 10v18M9 14h14M3 19q3 9 13 9t13-9M3 24v-6l5 2m16 0 5-2v6" stroke-width="2.8"/>`,
  star:`<path fill="#FFD957" d="m16 2 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z"/>`,
  moon:`<path fill="#B4A3FF" d="M19 3a13 13 0 1 0 10 17Q13 21 19 3Z"/><path d="M24 5v6m-3-3h6"/>`,
  chat:`<path d="M3 6h26v17H16l-9 6v-6H3Z" fill="#87E9CA"/><path d="M10 14h.1m6 0h.1m6 0h.1" stroke-width="3"/>`,
  gear:`<path d="M13 3h6l1 4 4 2 4-1 2 5-4 3 1 4 2 3-4 4-4-2-3 1-1 4h-5l-1-5-4-2-3 1-2-5 3-3v-3l-2-3 4-5 4 2Z" fill="#AFA4FF"/><circle cx="16" cy="16" r="5" fill="white"/>`,
  pad:`<path d="M4 10q2-5 7-3l5 1 5-1q5-2 7 3l2 12q0 7-7 1l-3-3h-8l-3 3q-7 6-7-1Z" fill="#8AE8F9"/><path d="M8 14h6m-3-3v6m9-3h.1m4-2h.1"/>`,
  arrow:`<path d="M10 6l11 10-11 10" stroke-width="4"/>`,
  cross:`<path d="M7 7l18 18M7 25 25 7" stroke-width="4"/>`,
  cloud,
  rain: cloud + '<path d="M9 24l-2 4m10-4-2 4m10-4-2 4"/>',
  storm: cloud + '<path fill="#ffd957" d="M15 15l-6 9h6l-2 6 10-10h-6l3-5Z"/>',
  warn: '<path fill="#ff604d" d="M13 5q3-5 6 0l11 20q1 3-3 3H5q-4 0-3-3Z"/><path stroke-width="3" d="M16 12v6m0 5v.1"/>',
  reel: '<circle cx="16" cy="16" r="13" fill="#ff604d"/><circle cx="16" cy="16" r="8" fill="white"/><path d="M16 16l6-6" stroke-width="4"/><circle cx="22" cy="10" r="3" fill="#ffd957"/>',
  radio: '<path d="M6 10L22 2"/><rect x="3" y="9" width="26" height="18" rx="4" fill="#87e9ca"/><circle cx="12" cy="18" r="5" fill="white"/><path d="M21 15h4m-4 5h2"/>',
  lock: '<path d="M9 14V9a7 7 0 1 1 14 0v5"/><rect x="5" y="13" width="22" height="16" rx="4" fill="#d7d4ec"/><path d="M16 19v4" stroke-width="4"/>',
  island: '<path d="M3 27Q15 16 29 27Z" fill="#ffd957"/><path d="M15 23L18 9"/><path d="M17 8Q6 4 5 15l11-5 10 6Q28 7 17 8Q15 3 9 3" fill="#87e9ca"/>',
  fleet: '<path d="M3 9h25l-4 7H7Z" fill="#ff604d"/><path d="M16 4v5M9 22h21l-5 6H13ZM19 17v5" fill="#8edeff"/>',
};
stickers.hold = stickers.bag;
stickers.hull = stickers.heart;
stickers.rod = stickers.float;
stickers.shrimp = stickers.bait;
const svg = (body: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="#292345" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);

type Mat = number;

// materials only icons use
const X = {
  brass: mat(['#8a6a1e', '#c9a24a', '#f0d27a']),
  pink: mat(['#a8564a', '#e08a78', '#f4b8a8']),
  green: mat(['#2e5a3a', '#3f7a4a', '#5a9a62']),
  paper: mat(['#b8a07a', '#e6d6b0', '#f6ecd4']),
  glowy: mat(['#e2b94a', '#f8e08a', '#fff6d6'], true),
  hose: mat(['#1b2a33', '#2b3a44', '#3d4c56']),
  blue: mat(['#26405e', '#3f5f8a', '#5b7fae']),
  silver: mat(['#6d7780', '#a9b1b7', '#d3d8da']),
};

// a horizontal disc of radius r around (cx, cy), filling layers z0..z1
function disc(V: Vox, cx: number, cy: number, z0: number, z1: number, r: number, m: Mat): void {
  for (let z = z0; z <= z1; z++) for (let v = -6; v <= 6; v++) for (let u = -6; u <= 6; u++) {
    if (Math.hypot(u - cx, v - cy) <= r) V.set(u, v, z, m);
  }
}

// a standing crew member, `tall` extra layers of hat
function person(V: Vox, coat: Mat, hat: Mat, tall = 0): void {
  V.box(-1, 0, -1, 0, 0, 2, M.pants);
  V.box(-1, 0, -1, 0, 3, 5, coat);
  V.box(-2, 1, -1, 0, 4, 5, coat);
  V.box(-1, 0, -1, 0, 6, 7, M.skin);
  V.box(-1, 0, -1, 0, 8, 8 + tall, hat);
}

// a head-and-shoulders figure for the story portraits: coat, hair (or hat brim) and an optional hat crown
function bust(coat: Mat, hair: Mat, hat: Mat | null, souwester = false): Vox {
  const V = new Vox(-5, 5, -4, 4, 14);
  for (let u = -4; u <= 4; u++) for (let v = -2; v <= 2; v++) for (let z = 0; z <= 4; z++) {
    if (Math.abs(u) <= 4 - Math.max(0, z - 3)) V.set(u, v, z, coat);
  }
  V.box(-2, 2, -2, 2, 5, 9, M.skin);
  V.box(-2, 2, -2, 2, 10, 10, hair);
  V.box(-2, 2, -2, -2, 7, 9, hair);
  V.box(-2, -2, -2, 1, 8, 9, hair);
  V.box(2, 2, -2, 1, 8, 9, hair);
  V.set(-1, 2, 8, M.iron); V.set(1, 2, 8, M.iron); V.set(0, 2, 6, M.redp);   // eyes and a smile face the viewer (south)
  if (hat) {
    V.box(-3, 3, -3, 3, 11, 11, hat);
    V.box(-2, 2, -2, 2, 12, 12 + (souwester ? 0 : 1), hat);
    if (souwester) V.box(-3, 3, -3, -3, 8, 10, hat);
  }
  return V;
}

const BUILD: Record<string, () => Vox> = {
  prop: () => {
    const V = new Vox(-6, 6, -6, 6, 6);
    V.box(-1, 1, -1, 1, 2, 3, M.iron);
    // four blades, the two on the +u/+v side pitched one layer up
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const z = 2 + (a + b > 0 ? 1 : 0);
      V.box(a > 0 ? 2 : a < 0 ? -5 : -1, a > 0 ? 5 : a < 0 ? -2 : 1, b > 0 ? 2 : b < 0 ? -5 : -1, b > 0 ? 5 : b < 0 ? -2 : 1, z, z, X.brass);
    }
    return V;
  },
  bilge: () => {
    const V = new Vox(-5, 5, -3, 3, 9);
    V.box(-1, 1, -1, 1, 0, 6, M.redp);
    V.box(-1, 1, -1, 1, 7, 7, M.iron);
    V.line([0, 0, 8], [3, 0, 8], M.iron);
    V.line([2, 0, 2], [5, 0, 0], X.hose);
    return V;
  },
  net: () => {
    const V = new Vox(-5, 5, -3, 3, 7);
    for (let u = -4; u <= 4; u++) for (let v = -2; v <= 2; v++) for (let z = 0; z <= 4; z++) {
      if (Math.hypot(v, z - 2) <= 2.4 && (u + v + z) % 2 === 0) V.set(u, v, z, M.net);
    }
    V.box(-5, -5, 0, 0, 2, 2, M.post);
    V.box(5, 5, 0, 0, 2, 2, M.post);
    return V;
  },
  line: () => {
    const V = new Vox(-4, 4, -4, 4, 8);
    disc(V, 0, 0, 0, 0, 3.6, X.brass);
    disc(V, 0, 0, 1, 5, 3.2, M.blade);
    disc(V, 0, 0, 6, 6, 3.6, X.brass);
    V.line([3, 0, 4], [4, 4, 1], M.blade);
    return V;
  },
  tackle: () => {
    const V = new Vox(-4, 4, -3, 3, 8);
    V.box(-4, 4, -3, 3, 0, 4, X.green);
    V.box(-4, 4, -3, 3, 4, 4, M.tackle);
    V.box(-1, 1, 0, 0, 5, 6, M.iron);
    V.set(0, 3, 2, X.brass);
    return V;
  },
  ice: () => {
    const V = new Vox(-4, 4, -3, 3, 8);
    V.box(-4, 4, -3, 3, 0, 4, M.white);
    V.box(-4, 4, -3, 3, 5, 5, M.stripe);
    V.box(-1, 1, -3, -3, 3, 3, M.stripe);
    return V;
  },
  sonar: () => {
    const V = new Vox(-5, 5, -5, 5, 8);
    V.box(-3, 3, -2, 2, 0, 2, M.iron);
    V.box(-2, 2, -2, -2, 1, 2, M.window);
    for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {   // the dish
      const d = Math.hypot(u, v);
      if (d <= 3.2) V.set(u, v, 3 + Math.round(d * d / 6), M.white);
    }
    V.box(0, 0, 0, 0, 3, 6, M.iron);
    return V;
  },
  lantern: () => {
    const V = new Vox(-3, 3, -3, 3, 11);
    V.box(-2, 2, -2, 2, 0, 0, M.iron);
    V.box(-1, 1, -1, 1, 1, 5, M.lamp);
    for (const [u, v] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) V.box(u, u, v, v, 1, 5, M.iron);
    V.box(-2, 2, -2, 2, 6, 6, M.iron);
    V.box(-1, 1, -1, 1, 7, 7, M.iron);
    V.box(0, 0, 0, 0, 8, 9, M.iron);
    return V;
  },
  spyglass: () => {
    const V = new Vox(-7, 7, -2, 2, 9);
    for (let u = -6; u <= 6; u++) {
      const r = u < -2 ? 1.2 : u < 2 ? 1.6 : 2.1;               // three telescoping sections
      for (let v = -2; v <= 2; v++) for (let z = 0; z <= 5; z++) {
        if (Math.hypot(v, z - 2.5) <= r) V.set(u, v, Math.round(z + (u + 6) * 0.3), u % 4 === 0 ? M.post : X.brass);
      }
    }
    return V;
  },
  sextant: () => {
    const V = new Vox(-6, 6, -1, 1, 10);
    for (let a = 0; a <= 12; a++) {                              // the arc
      const t = -1.0 + a / 12 * 2.0;
      V.set(Math.round(Math.sin(t) * 5), 0, 3, X.brass);
    }
    V.line([0, 0, 9], [-5, 0, 1], X.brass);
    V.line([0, 0, 9], [5, 0, 1], X.brass);
    V.line([0, 0, 9], [2, 0, 1], M.post);
    V.set(0, 0, 9, M.redp);
    return V;
  },
  deckhand: () => { const V = new Vox(-3, 3, -3, 3, 11); person(V, M.stripe, M.hat); return V; },
  cook: () => { const V = new Vox(-3, 3, -3, 3, 12); person(V, M.white, M.white, 2); return V; },
  quarter: () => {
    const V = new Vox(-3, 3, -3, 3, 11);
    person(V, M.redp, M.iron);
    V.box(-2, 1, -2, 1, 8, 8, M.iron);
    V.box(1, 2, 1, 1, 3, 5, X.paper);
    return V;
  },
  glow: () => {
    const V = new Vox(-5, 5, -2, 2, 8);
    V.box(-3, 2, -1, 0, 2, 4, X.glowy);
    V.set(3, 0, 3, M.redp);
    V.line([-3, 0, 3], [-5, 0, 6], M.iron);
    V.box(1, 1, -1, 0, 1, 1, M.iron);
    return V;
  },
  repair: () => {
    const V = new Vox(-6, 6, -1, 1, 10);
    V.line([-4, 0, 1], [3, 0, 8], X.silver);
    V.box(2, 5, 0, 0, 7, 9, X.silver);
    V.set(4, 0, 8, 0);                                           // the spanner's jaw
    V.box(-5, -3, 0, 0, 0, 2, M.post);
    return V;
  },
  pots: () => {
    const V = new Vox(-6, 6, -4, 4, 10);
    for (let u = -4; u <= 4; u++) for (let v = -3; v <= 3; v++) for (let z = 0; z <= 5; z++) {
      const edge = Math.abs(u) === 4 || Math.abs(v) === 3 || z === 0 || z === 5, rim = z === 0 || z === 5;
      if (edge && ((u + v + z) % 2 === 0 || rim)) V.set(u, v, z, rim ? M.post : M.net);
    }
    V.line([4, 0, 5], [6, 0, 8], M.net);
    V.box(5, 6, -1, 0, 8, 9, M.redp);
    return V;
  },
  keel: () => {
    const V = new Vox(-6, 6, -3, 3, 10);
    for (let u = -6; u <= 6; u++) { const w = Math.max(0, 3 - Math.abs(u) * 0.4); V.box(u, u, -Math.round(w), Math.round(w), 6, 7, M.paint); }
    for (let u = -4; u <= 3; u++) { const d = Math.round(5 - Math.abs(u + 0.5) * 0.8); V.box(u, u, 0, 0, 6 - d, 5, M.iron); }
    V.box(-1, 1, -1, 1, 0, 1, M.copper);
    return V;
  },
  harpoon: () => {
    const V = new Vox(-7, 7, -2, 2, 10);
    V.line([-6, 0, 2], [6, 0, 8], M.iron);
    V.line([4, 0, 7], [7, 0, 9], X.silver);
    V.set(5, 1, 8, X.silver); V.set(5, -1, 8, X.silver);
    V.box(-5, -3, -1, 1, 0, 3, M.post);
    V.box(-4, -4, -2, 2, 2, 2, X.brass);
    V.line([-6, 0, 2], [-3, 2, 0], M.net);
    return V;
  },
  bell: () => {
    const V = new Vox(-5, 5, -5, 5, 12);
    for (let z = 0; z <= 9; z++) {
      const r = z < 7 ? 4.6 - z * 0.12 : 4.2 - (z - 6) * 1.1;   // flared lip, rounded crown
      for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) {
        const d = Math.hypot(u, v);
        if (d <= r && d > r - 1.3 || (z === 9 && d <= r)) V.set(u, v, z, X.brass);
      }
    }
    for (const [u, v] of [[0, 4], [4, 0], [-4, 0]]) V.set(u, v, 4, X.blue);
    V.box(0, 0, 0, 0, 10, 11, M.iron);
    return V;
  },

  // story portraits: head and shoulders, facing the viewer
  maren: () => bust(M.navy, M.iron, M.iron),
  ida: () => bust(X.green, M.post, null),
  tobias: () => bust(M.coat, M.coat, M.coat, true),
  wren: () => bust(M.gun, M.white, M.white),
  nell: () => bust(M.stone, M.white, null),
  cannon: () => {                                       // a cannon on its wooden carriage, muzzle up and to the right
    const V = new Vox(-7, 7, -3, 3, 8);
    V.box(-5, 2, -2, 2, 0, 2, M.gun); V.box(-4, 1, -3, 3, 0, 0, M.post);
    for (let k = 0; k <= 9; k++) { const u = -5 + k, z = 3 + Math.floor(k * 0.4); V.box(u, u, -1, 1, z, z + 1, M.iron); }
    V.box(5, 5, -1, 1, 7, 7, M.ironp);
    for (const v of [-3, 3]) { V.box(-4, -3, v, v, 0, 1, M.plank2); V.box(0, 1, v, v, 0, 1, M.plank2); }
    return V;
  },
  swivel: () => {                                       // a swivel gun on its post
    const V = new Vox(-6, 6, -2, 2, 9);
    V.box(0, 0, -1, 1, 0, 5, M.post); V.box(-1, 1, -1, 1, 5, 5, M.iron);
    for (let k = 0; k < 8; k++) V.box(-3 + k, -3 + k, 0, 0, 6 + Math.floor(k * 0.3), 6 + Math.floor(k * 0.3), M.iron);
    return V;
  },
  mortar: () => {                                       // a squat mortar, mouth up, on a timber bed
    const V = new Vox(-5, 5, -5, 5, 8);
    V.box(-5, 5, -4, 4, 0, 1, M.gun);
    for (let z = 2; z <= 7; z++) for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) {
      const d = Math.hypot(u, v), r = z < 6 ? 3.8 : 4.3;
      if (d <= r && (d > r - 1.3 || z < 4)) V.set(u, v, z, z === 7 ? M.ironp : M.iron);
    }
    return V;
  },
  torpedo: () => {                                      // a torpedo: a long steel cigar, a red warhead, fins and a screw
    const V = new Vox(-8, 8, -2, 2, 5);
    for (let u = -6; u <= 6; u++) for (let v = -1; v <= 1; v++) for (let z = 1; z <= 3; z++) if (Math.abs(v) + Math.abs(z - 2) <= 1 + (Math.abs(u) < 5 ? 1 : 0)) V.set(u, v, z, u >= 5 ? M.redp : M.steel);
    V.set(7, 0, 2, M.redp); V.box(-7, -7, -2, 2, 2, 2, M.iron); V.box(-7, -7, 0, 0, 0, 4, M.iron); V.set(-8, 0, 2, M.gilt);
    return V;
  },
  plane: planeVox,                                      // a carrier's jet
  heli: () => {                                         // a superyacht's helicopter from above, white to read on a dark button
    const V = new Vox(-9, 7, -7, 7, 3);                 // to u = 7, where the rotor's far tips reach
    for (let u = -2; u <= 4; u++) for (let v = -2; v <= 2; v++) if (Math.hypot((u - 1) / 3.5, v / 2.5) <= 1) V.box(u, u, v, v, 0, 1, u >= 3 ? M.window : M.white);
    V.box(-8, -3, 0, 0, 1, 1, M.white); V.box(-9, -9, -2, 2, 1, 1, M.gilt);                 // tail boom and tailplane
    for (let k = -6; k <= 6; k++) { V.set(1 + k, k, 2, M.stone); V.set(1 + k, -k, 2, M.stone); }   // the rotor, light on a dark button
    return V;
  },
  boost: () => {                                        // full throttle: a lightning bolt
    const V = new Vox(-4, 4, -1, 1, 9);
    ['....##', '...##.', '..##..', '.#####', '...##.', '..##..', '.##...', '##....'].forEach((row, i) => [...row].forEach((c, j) => { if (c === '#') V.box(j - 3, j - 3, 0, 0, 8 - i, 8 - i, M.lamp); }));
    return V;
  },
  spinnaker: () => {                                    // a spinnaker filling, face on: a striped balloon of sail
    const V = new Vox(-5, 5, -1, 1, 11), bands = [M.sailred, M.sailred, M.white, M.white, X.blue, X.blue, M.white, M.white, M.sailred, M.sailred, M.sailred];
    for (let z = 0; z <= 10; z++) {
      const w = Math.round(5 * Math.sin(Math.PI * (0.18 + 0.72 * (1 - z / 10))) * (z === 0 ? 0.85 : 1));
      V.box(-w, w, 0, 0, z, z, bands[z]);
    }
    return V;
  },
  horn: () => {                                         // a ship's horn, face on: a brass trumpet flaring to the right
    const V = new Vox(-5, 5, -1, 1, 7);
    ['.........#', '.......###', '##########', '##########', '.......###', '.........#'].forEach((row, i) => [...row].forEach((c, j) => { if (c === '#') V.box(j - 5, j - 5, 0, 0, 6 - i, 6 - i, X.brass); }));
    return V;
  },
  kegs: () => {                                         // a powder keg, its fuse alight
    const V = new Vox(-4, 4, -4, 4, 10);
    for (let z = 0; z <= 7; z++) for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) {
      const r = 3.2 + (z > 1 && z < 6 ? 0.7 : 0);
      if (Math.hypot(u, v) <= r) V.set(u, v, z, z === 2 || z === 5 ? M.band : M.crate);
    }
    V.box(0, 0, 0, 0, 8, 8, M.rope); V.set(0, 0, 9, M.lamp);
    return V;
  },
  ram: () => {                                          // an iron ram on a bow
    const V = new Vox(-7, 7, -3, 3, 6);
    V.box(-7, 0, -3, 3, 0, 4, M.plank);
    for (let k = 0; k < 7; k++) { const w = Math.max(0, 2 - Math.floor(k / 2)); V.box(k, k, -w, w, 1, 2, M.iron); }
    return V;
  },
  chainshot: () => {                                    // two balls joined by a chain
    const V = new Vox(-7, 7, -3, 3, 6);
    for (const c of [-4, 4]) disc(V, c, 0, 0, 4, 2.6, M.iron);
    V.line([-2, 0, 2], [2, 0, 3], M.ironp);
    return V;
  },
  grapeshot: () => {                                    // a bag of small shot spilling
    const V = new Vox(-6, 6, -6, 6, 5);
    for (const [u, v, z] of [[0, 0, 0], [2, 1, 0], [-2, 1, 0], [1, -2, 0], [-1, -1, 1], [1, 1, 1], [3, -1, 0], [-3, -1, 0], [0, 2, 1], [0, 0, 2]]) V.box(u, u + 1, v, v + 1, z, z + 1, M.iron);
    return V;
  },
  fireshot: () => {                                     // a red-hot ball trailing flame
    const V = new Vox(-6, 6, -4, 4, 8);
    disc(V, 2, 0, 0, 5, 3, M.redp);
    for (const [u, z] of [[-1, 3], [-2, 4], [-3, 3], [-4, 5], [-2, 6]]) V.set(u, 0, z, M.lamp);
    return V;
  },
  skull: () => {                                        // the Jolly Roger's skull and crossed bones
    const V = new Vox(-6, 6, -1, 1, 12);
    for (let k = -5; k <= 5; k++) { V.set(k, 0, 1 + Math.round((k + 5) * 0.9), M.bone); V.set(k, 0, 10 - Math.round((k + 5) * 0.9), M.bone); }
    V.box(-3, 3, -1, 1, 4, 9, M.bone); V.box(-2, 2, -1, 1, 3, 3, M.bone);
    V.box(-2, -1, -1, -1, 6, 7, M.iron); V.box(1, 2, -1, -1, 6, 7, M.iron); V.set(0, -1, 5, M.iron);
    return V;
  },

};

// every icon is rendered once and kept as a data URL
const cache = new Map<string, string>();
const memo = (key: string, make: () => string): string => { let url = cache.get(key); if (url === undefined) cache.set(key, url = make()); return url; };
// portraits and side-on drawings are drawn face-on; everything else at a three-quarter turn
const FACE_ON = new Set(['maren', 'ida', 'tobias', 'wren', 'nell', 'boost', 'spinnaker', 'horn']);

// render, then crop to the drawn pixels so icons fill their boxes
function toURL(V: Vox, angle = -0.55): string {
  V.finalize();
  const c: HTMLCanvasElement = renderVox(V, angle, { outlineZ: 2, shadow: false }).img;
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] === 0) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return c.toDataURL();
  // a square canvas with a one-pixel margin around the cropped sprite (CPU-backed, so toDataURL doesn't wait on the GPU)
  const w = x1 - x0 + 3, h = y1 - y0 + 3, s = Math.max(w, h), o = document.createElement('canvas');
  o.width = s;
  o.height = s;
  o.getContext('2d', { willReadFrequently: true })!.drawImage(c, x0, y0, w - 2, h - 2, Math.floor((s - w) / 2) + 1, Math.floor((s - h) / 2) + 1, w - 2, h - 2);
  return o.toDataURL();
}

/** Data URL for a named icon (upgrade keys, bait, weather, portraits...); '' for an unknown key. */
export const icon = (key: string): string => memo(key, () => stickers[key] ? svg(stickers[key]) : BUILD[key] ? toURL(BUILD[key](), FACE_ON.has(key) ? 0 : -0.55) : '');

// fish: the species sprite extruded into a voxel slab, seen side-on
const matCache = new Map<string, Mat>();
function matFor(c: string): Mat {
  let m = matCache.get(c);
  if (m === undefined) {
    const [r, g, b] = hex(c);
    m = mat([toHex([r * 0.72, g * 0.72, b * 0.72]), c, toHex([r * 1.15, g * 1.15, b * 1.15])]);
    matCache.set(c, m);
  }
  return m;
}

/** Data URL for a species' icon, by index into SPECIES. */
export const fishIcon = (spIdx: number): string => memo('fish:' + spIdx, () => {
  const sp = SPECIES[spIdx], rows = FISH_T[sp.shape], h = rows.length, w = rows[0].length;
  // sprite letters -> palette: top, mid, belly, fins (F is a single-layer fin), eye
  const col: Record<string, string> = { T: sp.c[0], M: sp.c[1], B: sp.c[2], F: sp.c[3], G: sp.c[3], S: sp.c[0], E: '#1b2a33' };
  const V = new Vox(-Math.ceil(w / 2), Math.ceil(w / 2), -1, 1, h + 1);
  // the body's span (for markings), and its middle row, where a stripe runs
  let first = w, last = 0, top = h, bot = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ('TMB'.includes(rows[j][i])) { first = Math.min(first, i); last = Math.max(last, i); top = Math.min(top, j); bot = Math.max(bot, j); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = rows[j][i];
    if (ch === '.') continue;
    const mark = ch === 'T' || ch === 'M' ? markAt(sp.mark, (i - first) / Math.max(1, last - first), i, j - (top + bot) / 2, hash01(i * 7 + 3, j * 13 + 5, 11)) : null;
    const m = matFor(mark ?? col[ch] ?? sp.c[1]), u = i - (w >> 1), z = h - 1 - j;
    V.set(u, 0, z, m);
    if (ch !== 'F') V.set(u, -1, z, m);
  }
  return toURL(V, 0);
});
