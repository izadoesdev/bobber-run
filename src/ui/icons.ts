import { Vox, mat, renderVox } from '../voxel';
import { M } from '../models';
import { SPECIES } from '../econ';
import { FISH_T, markAt } from '../fishart';
import { hash01 } from '../noise';
import { hex, toHex } from '../config';

// Die-cut controls. Only portraits, boats and fish use the world's pixel art.
const cloud = '<path fill="#8edeff" d="M8 21C0 21 1 11 8 11C8 2 22 2 23 12C32 11 32 21 24 21Z"/>';
const crew = '<path d="M5 29q0-9 11-9t11 9Z" fill="#8edeff"/><circle cx="16" cy="14" r="8" fill="#ffb275"/><path d="M13 15h.1m6 0h.1"/>';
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
  prop: '<path d="M14 14C3 10 5 3 12 3q7 0 6 11c7-9 13-4 11 3q-2 6-11 1c4 12-5 14-9 9q-4-5 5-9" fill="#87e9ca"/><circle cx="16" cy="16" r="4" fill="#ffd957"/>',
  bilge: '<path d="M16 3Q5 16 6 20a10 10 0 0 0 20 0Q26 15 16 3Z" fill="#8edeff"/><path d="M11 21q0 4 4 4" stroke="white"/>',
  net: '<path d="M4 28l9-9" stroke-width="5"/><ellipse cx="19" cy="13" rx="10" ry="10" fill="#8edeff"/><path d="M10 10h18m-18 6h18M16 4v18m6-18v18" stroke-width="1.5"/>',
  line: '<rect x="8" y="6" width="16" height="21" fill="#8edeff"/><path d="M5 4h22v4H5ZM5 24h22v4H5Z" fill="#ffd957"/><path d="M9 16l14-4M9 21l14-4 6 2"/>',
  tackle: '<rect x="3" y="9" width="26" height="18" rx="4" fill="#87e9ca"/><path d="M11 9V5h10v4M3 16h26"/><rect x="13" y="14" width="6" height="6" rx="1" fill="#ffd957"/>',
  ice: '<path fill="#8edeff" d="M4 9l12-6 12 6v14l-12 6-12-6ZM4 9l12 6 12-6M16 15v14"/><path stroke="#fff" d="M8 15v5"/>',
  sonar: '<circle cx="16" cy="16" r="13" fill="#87e9ca"/><circle cx="16" cy="16" r="7"/><path d="M16 16L25 7"/><circle cx="10" cy="21" r="3" fill="white"/>',
  lantern: '<path d="M11 10V6q5-7 10 0v4"/><rect x="7" y="11" width="18" height="15" rx="3" fill="#ffd957"/><path d="M5 11h22l-5-4H10ZM7 25h18l2 4H5Z" fill="#ff604d"/><path d="M12 15v5" stroke="white"/>',
  spyglass: '<path d="M3 19l20-15 7 12-22 11Z" fill="#ffd957"/><path d="M14 11l6 10m-12-5 5 9M21 6l6 10" stroke-width="3"/>',
  sextant: '<path d="M16 4L3 23q13 12 26 0L16 4Z" fill="#ffd957"/><path d="M10 20l6-10 6 10q-6 5-12 0Z" fill="white"/><path d="M4 14h24"/>',
  deckhand: crew + '<path d="M4 12q2-10 12-9 9 0 12 9Z" fill="#ffd957"/>',
  quarter: crew + '<path d="M6 11L3 4l7 2 6-3 6 3 7-2-3 7Z" fill="#c7bdff"/>',
  cook: crew + '<path d="M7 12V9q-6-7 5-5 4-5 8 0 11-2 5 5v3Z" fill="white"/>',
  glow: '<path d="M16 17v8q-8 8-10-4l4 2"/><path d="M19 4q15 7-1 16-13-1-6-11Z" fill="#ffd957"/><path d="M18 11h.2M4 6v6m-3-3h6m17 15h6m-3-3v6"/>',
  repair: '<path d="M18 14Q16 4 24 4l-2 6 6-2q1 9-9 10L9 29q-9-1-5-6Z" fill="#c7bdff"/><path d="M8 25h.1"/>',
  pots: '<path d="M3 25l5-17h16l5 17Z" fill="#ffb275"/><path d="M6 15h20M5 20h22M11 25l2-17m8 17L19 8M13 8V4h6v4"/>',
  keel: '<path d="M4 5h24L15 28H9L13 13Z" fill="#c7bdff"/><path d="M11 10h12" stroke="white"/>',
  harpoon: '<path d="M4 28L24 8" stroke-width="5"/><path fill="#8edeff" d="M12 9l16-6-6 16-3-8Z"/>',
  bell: '<path d="M13 5q3-6 6 0M4 27l3-15q9-15 18 0l3 15Z" fill="#ffd957"/><circle cx="16" cy="16" r="5" fill="#8edeff"/><path d="M3 28h26" stroke-width="4"/>',
  boost: '<path d="M17 2L4 19h10l-2 11 16-18H17l5-10Z" fill="#ffd957"/>',
  spinnaker: '<path fill="#ff604d" d="M5 25Q2 4 16 3q14 1 11 22-11-5-22 0Z"/><path d="M15 7q-5 5-4 13" stroke="white" stroke-width="4"/>',
  horn: '<path fill="#ffd957" d="M4 12h9L26 5v22l-13-7H4ZM9 21l3 6h5l-3-6"/><path d="M26 5v22" stroke-width="4"/>',
  skull: '<path d="M9 25v-4C-4 1 36 1 23 21v4Z" fill="white"/><path d="M13 23v2m6-2v2M11 16h2m6 0h2" stroke-width="3"/>',
  cannon: '<circle cx="15" cy="18" r="11" fill="#c7bdff"/><path d="M9 16q0-4 4-5" stroke="#fff"/><path d="M22 8l3-4m0 6h5"/>',
  swivel: '<path fill="#8edeff" d="M16 3l5 9 9 4-9 4-5 9-5-9-9-4 9-4Z"/><circle cx="16" cy="16" r="3" fill="#fff"/>',
  mortar: '<path d="M4 23Q8 0 25 11" stroke-dasharray="3 4"/><circle cx="24" cy="20" r="6" fill="#c7bdff"/>',
  torpedo: '<path d="M9 18Q21 1 28 4q3 7-14 19L4 28Z" fill="#c7bdff"/><path d="M18 9l5 5" stroke="#ff604d" stroke-width="4"/>',
  plane: '<path d="M14 13Q14 2 16 2t2 11l12 6v3l-12-2v6l4 3H10l4-3v-6L2 22v-3Z" fill="#8edeff"/>',
  heli: '<path d="M5 5h22M16 5v6M9 27h16"/><path fill="#ff604d" d="M11 12Q27 5 29 21q-7 7-18-2l-8-3v-5Z"/><path d="M20 14l4 4" stroke="white"/>',
  kegs: '<rect x="7" y="7" width="18" height="22" rx="5" fill="#ffb275"/><path d="M7 13h18M7 23h18M16 7l4-5"/>',
  ram: '<path fill="#c7bdff" d="M4 6l24 10L4 26l7-10Z"/>',
  chainshot: '<circle cx="9" cy="20" r="6" fill="#c7bdff"/><circle cx="22" cy="10" r="6" fill="#8edeff"/><path d="M10 19L21 11"/>',
  grapeshot: '<g fill="#c7bdff"><circle cx="10" cy="21" r="6"/><circle cx="22" cy="21" r="6"/><circle cx="16" cy="11" r="6"/></g>',
  fireshot: '<path d="M7 14Q18 9 13 2q17 8 12 21-9 13-19 0Z" fill="#ff604d"/><path d="M16 15q10 12 0 14-11-2 0-14Z" fill="#ffd957"/>',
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

const coatGreen = mat(['#1d5260', '#2da659', '#66ca41']);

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

const portraits: Record<string, () => Vox> = {
  maren: () => bust(M.navy, M.iron, M.iron),
  ida: () => bust(coatGreen, M.post, null),
  tobias: () => bust(M.coat, M.coat, M.coat, true),
  wren: () => bust(M.gun, M.white, M.white),
  nell: () => bust(M.stone, M.white, null),
};

// every icon is rendered once and kept as a data URL
const cache = new Map<string, string>();
const memo = (key: string, make: () => string): string => { let url = cache.get(key); if (url === undefined) cache.set(key, url = make()); return url; };

// render, then crop to the drawn pixels so icons fill their boxes
function toURL(V: Vox): string {
  V.finalize();
  const c: HTMLCanvasElement = renderVox(V, 0, { outlineZ: 2, shadow: false }).img;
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
export const icon = (key: string): string => memo(key, () => stickers[key] ? svg(stickers[key]) : portraits[key] ? toURL(portraits[key]()) : '');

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
  const col: Record<string, string> = { T: sp.c[0], M: sp.c[1], B: sp.c[2], F: sp.c[3], G: sp.c[3], S: sp.c[0], E: '#292345' };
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
  return toURL(V);
});
