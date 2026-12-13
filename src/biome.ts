// Regions: the sea is divided into large named regions, a few thousand units across, laid out in latitude bands so the
// climate runs smoothly from the ice of the far north through the temperate middle to the warm south. Each region has
// a biome (coral shallows, kelp coast, ember isles, mangroves, or none) and a family of island themes (see below);
// ember isles keep to the temperate middle, so they never touch ice or the warm south. Latitude also sets warm and cold
// water for the fish. Home waters stay plain.
import { createNoise2D } from 'simplex-noise';
import Alea from 'alea';
import { clamp, smooth01 } from './config';
import { hash01 } from './noise';
import { HOME_ISLAND as HOME } from '../convex/islandRules';

// latitude: home waters are temperate, the far north is cold, the far south warm
export const warmth = (y: number): number => clamp((y - 1500) / 1000, 0, 1);
export const coldness = (y: number): number => clamp((-y - 1300) / 1000, 0, 1);

/** Each biome's strength at a point, 0..1; together at most 1, and what's left over is plain temperate water. */
export interface BiomeMix { reef: number; kelp: number; volcanic: number; mangrove: number }
export type BiomeId = 'home' | 'reef' | 'kelp' | 'volcanic' | 'mangrove' | 'warm' | 'cold' | 'open';

const nBio = createNoise2D(Alea('bobber-run', 'biome'));

// ---------- regions ----------
type Mixed = keyof BiomeMix;
/** A kind of region: its name, dominant island theme, the related themes that turn up in it, and its biome. */
interface Template { name: string; theme: ThemeId; related: readonly ThemeId[]; biome: BiomeId }
const tpl = (name: string, theme: ThemeId, related: ThemeId[], biome: BiomeId): Template => ({ name, theme, related, biome });
const GLACIER = tpl('Glacier Sound', 'glacier', ['fjord'], 'cold'), FROZEN = tpl('Frozen Reach', 'glacier', ['fjord'], 'cold');
const FJORDS = tpl('Fjordlands', 'fjord', ['glacier', 'birch'], 'kelp');
const PINES = tpl('Pinewood Isles', 'pine', ['birch', 'autumn'], 'kelp'), BIRCHES = tpl('Birchholm', 'birch', ['pine', 'autumn'], 'open');
const CHALK = tpl('Chalk Downs', 'chalk', ['meadow', 'pine'], 'kelp'), BOG = tpl('Bogmoor', 'bog', ['pine', 'birch'], 'open');
const ALDER = tpl('Alderhaven Reach', 'meadow', ['blossom', 'autumn'], 'home'), AMBER = tpl('Amber Isles', 'autumn', ['meadow', 'pine'], 'open');
const EMBER = tpl('Ember Reach', 'blacksand', ['basalt', 'fungal'], 'volcanic'), BASALT = tpl('Basalt Shelf', 'basalt', ['blacksand'], 'volcanic'), FUNGAL = tpl('Fungal Hollows', 'fungal', ['basalt', 'bog'], 'volcanic');
const BLOSSOM = tpl('Blossom Coast', 'blossom', ['meadow', 'autumn'], 'reef'), MEADOW = tpl('Meadowmere', 'meadow', ['blossom', 'chalk'], 'open');
const MANGROVE = tpl('Mangrove Channels', 'mangrove', ['bog'], 'mangrove'), DELTA = tpl('Mangrove Delta', 'mangrove', ['bamboo'], 'mangrove');
const ATOLLS = tpl('Sunlit Atolls', 'atoll', ['dunes', 'bamboo'], 'reef'), DUNES = tpl('Dune Coast', 'dunes', ['mesa', 'atoll'], 'warm');
const MESAS = tpl('Red Mesas', 'mesa', ['dunes'], 'warm'), BAMBOO = tpl('Bamboo Reach', 'bamboo', ['atoll', 'mangrove'], 'reef');
/**
 * The bands, north to south: where each ends (y), how wide its regions run, and the kinds of region along it, in
 * order (a region k along the band takes kinds[k mod n], so neighbours differ). The middle band holds Alderhaven
 * (its region 0) and the ember isles; it touches only temperate bands.
 */
const BANDS: { y1: number; w: number; kinds: Template[] }[] = [
  { y1: -5200, w: 3000, kinds: [FROZEN, GLACIER] },
  { y1: -3200, w: 3200, kinds: [GLACIER, FJORDS, GLACIER, FJORDS, FJORDS] },
  { y1: -900, w: 3200, kinds: [PINES, BIRCHES, CHALK, PINES, BOG] },
  { y1: 1500, w: 3200, kinds: [ALDER, AMBER, FUNGAL, BLOSSOM, BASALT, EMBER] },
  { y1: 3300, w: 3200, kinds: [MEADOW, CHALK, MANGROVE, MEADOW, BLOSSOM] },
  { y1: 5600, w: 3200, kinds: [ATOLLS, MESAS, BAMBOO, DUNES, ATOLLS, DELTA] },
  { y1: Infinity, w: 3000, kinds: [DUNES, ATOLLS, MESAS] },
];
/** A named region. */
export interface Region { id: string; name: string; theme: ThemeId; related: readonly ThemeId[]; biome: BiomeId; centre: { x: number; y: number } }
const regions = new Map<number, Region>();
const bandTop = (b: number): number => b === 0 ? -Infinity : BANDS[b - 1].y1;
// band edges and region edges wander, so no border runs ruler-straight
const wobbleY = (x: number): number => 200 * nBio(x / 1900, 7.7);
const wobbleX = (y: number): number => 300 * nBio(3.3, y / 1700);
/** Where region k of band b is centred along it: Alderhaven's region sits on home, the rest jittered. */
const seedX = (b: number, k: number): number => HOME.x + k * BANDS[b].w + (k ? (hash01(b, k, 301) - 0.5) * 0.5 * BANDS[b].w : 0);
const kindOf = (b: number, k: number): Template => { const L = BANDS[b].kinds; return L[((k % L.length) + L.length) % L.length]; };
function region(b: number, k: number): Region {
  const key = b * 100000 + k;
  let r = regions.get(key);
  if (r) return r;
  const T = kindOf(b, k), top = Math.max(bandTop(b), -6000), bot = Math.min(BANDS[b].y1, 6000);
  // the regions in reach go by their plain name; a twin across home, or one far along the band, says which way it lies
  const side = k < 0 ? 'West ' : 'East ', name = (Math.abs(k) >= 2 ? 'Far ' + side : k && kindOf(b, -k) === T ? side : '') + T.name;
  r = { id: `${b}:${k}`, name, theme: T.theme, related: T.related, biome: T.biome, centre: { x: seedX(b, k), y: (top + bot) / 2 } };
  regions.set(key, r);
  return r;
}
/** Where a point lies: its band and region along it, and the nearest border: how far, and the region across it. */
interface Place { band: number; k: number; edge: number; nb: number; nk: number }
const place: Place = { band: 0, k: 0, edge: 0, nb: 0, nk: 0 };
const cell = { k: 0, side: 0, across: 0 };
/** Region index along band b at x (the nearest seed), how far its side edge is, and the region past that edge. */
function cellIn(b: number, x: number): typeof cell {
  const k0 = Math.round((x - HOME.x) / BANDS[b].w);
  let d1 = Infinity, d2 = Infinity;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const d = Math.abs(x - seedX(b, k));
    if (d < d1) { cell.across = cell.k; d2 = d1; cell.k = k; d1 = d; } else if (d < d2) { cell.across = k; d2 = d; }
  }
  cell.side = (d2 - d1) / 2;
  return cell;
}
function locate(x: number, y: number): Place {
  const yy = y + wobbleY(x), xx = x + wobbleX(y);
  let b = 0;
  while (yy >= BANDS[b].y1) b++;
  const c = cellIn(b, xx), up = yy - bandTop(b), down = BANDS[b].y1 - yy;
  place.band = b; place.k = c.k; place.edge = c.side; place.nb = b; place.nk = c.across;
  if (up < place.edge) { place.edge = up; place.nb = b - 1; place.nk = cellIn(b - 1, xx).k; }
  if (down < place.edge) { place.edge = down; place.nb = b + 1; place.nk = cellIn(b + 1, xx).k; }
  return place;
}
/** A stretch of border between regions a and b (ids), as world points [x0, y0, x1, y1, ...]. */
export interface RegionBorder { a: string; b: string; pts: number[] }
/**
 * The region borders within the box (x0, y0)-(x1, y1), traced from the same curves locate() uses: band edges where
 * y + wobbleY(x) reaches a band's end, and side edges where x + wobbleX(y) reaches the midpoint between two seeds.
 * A point every `step` units; a run splits where the regions either side change. For the chart, once per view.
 */
export function regionBorders(x0: number, y0: number, x1: number, y1: number, step = 32): RegionBorder[] {
  const out: RegionBorder[] = [];
  let run: RegionBorder | null = null;
  const end = (): void => { if (run && run.pts.length >= 4) out.push(run); run = null; };
  const add = (a: string, b: string, x: number, y: number): void => {
    if (!run || run.a !== a || run.b !== b) {
      const last = run?.pts.slice(-2);
      end();
      run = { a, b, pts: last ?? [] };                     // a new pair picks up where the last run stopped, so the line stays whole
    }
    run.pts.push(x, y);
  };
  // band edges: band b over band b + 1
  for (let b = 0; b < BANDS.length - 1; b++) {
    const edge = BANDS[b].y1;
    if (edge < y0 - 250 || edge > y1 + 250) continue;
    for (let x = x0; x <= x1 + step; x += step) {
      const y = edge - wobbleY(x);
      if (y < y0 || y > y1) { end(); continue; }
      const xx = x + wobbleX(y), up = cellIn(b, xx).k, down = cellIn(b + 1, xx).k;
      add(`${b}:${up}`, `${b + 1}:${down}`, x, y);
    }
    end();
  }
  // side edges inside each band: between region k and k + 1
  for (let b = 0; b < BANDS.length; b++) {
    const top = bandTop(b), bot = BANDS[b].y1;
    if (bot < y0 - 250 || top > y1 + 250) continue;
    const w = BANDS[b].w, k0 = Math.floor((x0 - HOME.x) / w) - 2, k1 = Math.ceil((x1 - HOME.x) / w) + 1;
    for (let k = k0; k <= k1; k++) {
      const m = (seedX(b, k) + seedX(b, k + 1)) / 2;
      for (let y = Math.max(y0, top - 250); y <= Math.min(y1, bot + 250) + step; y += step) {
        const x = m - wobbleX(y), yy = y + wobbleY(x);
        if (x < x0 || x > x1 || yy < top || yy >= bot) { end(); continue; }
        add(`${b}:${k}`, `${b}:${k + 1}`, x, y);
      }
      end();
    }
  }
  return out;
}
/** The named region at (x, y): for chart names, the entry banner, and everything that varies by region. */
export function regionAt(x: number, y: number): Region { const p = locate(x, y); return region(p.band, p.k); }


// Each island belongs to one region: around an island the field is read at its centre, so no island is half coral
// and half ash. world.ts registers how to find that island (it imports this file, so this one can't import it).
type Anchor = (x: number, y: number) => { x: number; y: number; w: number } | null;
let anchor: Anchor = () => null;
export function setBiomeAnchor(f: Anchor): void { anchor = f; }

export function biomeMix(x: number, y: number): BiomeMix {
  const at = anchor(x, y);
  if (at) { x += (at.x - x) * at.w; y += (at.y - y) * at.w; }
  return fieldMix(x, y);
}
const BLEND = 220;                                          // biomes blend over this far either side of a region border
function fieldMix(x: number, y: number): BiomeMix {
  const m = { reef: 0, kelp: 0, volcanic: 0, mangrove: 0 };
  const d = Math.hypot(x - HOME.x, y - HOME.y), away = smooth01((d - 650) / 550);
  if (away <= 0) return m;
  const p = locate(x, y), own = region(p.band, p.k).biome, across = region(p.nb, p.nk).biome, t = 0.5 + 0.5 * smooth01(p.edge / BLEND);
  if (own in m) m[own as Mixed] += t * away;
  if (across in m) m[across as Mixed] += (1 - t) * away;
  return m;
}

/** The region a point belongs to, for names, species and sea life. */
export function biomeAt(x: number, y: number): BiomeId {
  const m = biomeMix(x, y);
  if (m.reef > 0.5) return 'reef';
  if (m.kelp > 0.5) return 'kelp';
  if (m.volcanic > 0.5) return 'volcanic';
  if (m.mangrove > 0.5) return 'mangrove';
  if (coldness(y) > 0.5) return 'cold';
  if (warmth(y) > 0.5) return 'warm';
  return Math.hypot(x - HOME.x, y - HOME.y) < 1100 ? 'home' : 'open';
}


// ---------- island themes ----------
// Every main island gets one theme, mostly its region's (see islandTheme), and a whole island (and the islets that
// ring it) shares one look. A theme is data: ground and water
// colours for the ground shader and the chart, what grows there, what stands on its shores, and its air. Alderhaven
// keeps the plain home look. Adding a theme is adding a record here.
export type ThemeId = 'home' | 'meadow' | 'pine' | 'blossom' | 'autumn' | 'birch' | 'bog' | 'chalk' | 'bamboo' | 'atoll' | 'dunes'
  | 'mesa' | 'basalt' | 'blacksand' | 'fungal' | 'fjord' | 'glacier' | 'mangrove';
type RGB = readonly [number, number, number];
/** What grows or stands somewhere, with relative odds; kinds a mesh set lacks are swapped or skipped by the renderer. */
export type Odds = readonly (readonly [string, number])[];
/** A kind from weighted odds, by a roll r in [0, 1). */
export function pickOdds<K>(L: readonly (readonly [K, number])[], r: number): K {
  let t = 0; for (const [, w] of L) t += w;
  let v = r * t; for (const [k, w] of L) { v -= w; if (v <= 0) return k; }
  return L[0][0];
}
/** Ambient effects, each 0..1. */
export interface Atmos { fog: number; haze: number; snow: number; ash: number; leaves: number; petals: number; spores: number; fireflies: number }
export interface Theme {
  name: string;
  /** ground colours: wet sand, beach, the other beach (speckle and whole stretches), grass, its patches, forest floor, rock, cliff strata, flowers */
  wet: RGB; sand: RGB; sand2: RGB; grass: RGB; grass2: RGB; forest: RGB; rock: RGB; cliff: RGB; cliff2: RGB; accent: RGB;
  /** water around the island, shallow to deep */
  shallow: RGB; mid: RGB; deep: RGB;
  /** shape of the ground: extra beach width, grass2 patch share, flower density, sand2 speckle share */
  beach: number; patch: number; flowers: number; speckle: number;
  /** where bare rock starts (height), snow cover, rocky outcrops in the grass, night glow of the flowers */
  rockAt: number; snow: number; outcrops: number; glow: number;
  /** water clarity (0.5 as home), share of coast beached in sand2, cliff strata strength */
  clarity: number; altBeach: number; bands: number;
  /** vegetation per height band (shore, lowland, upland) with the chance a spot holds anything */
  shore: Odds; shoreD: number; low: Odds; lowD: number; high: Odds; highD: number;
  /** props on land and in the water round it, with the chance per spot */
  land: Odds; landD: number; sea: Odds; seaD: number;
  atmos: Partial<Atmos>;
}
const paint = (rgb: number): RGB => [(rgb >> 16) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255];
const BASE = { beach: 0, patch: 0.3, flowers: 0.015, speckle: 0, rockAt: 0.72, snow: 0, outcrops: 0, glow: 0, clarity: 0.5, altBeach: 0.15, bands: 0.5,
  shore: [] as Odds, shoreD: 0, land: [] as Odds, landD: 0, sea: [] as Odds, seaD: 0, atmos: {} };
export const THEMES: Record<ThemeId, Theme> = {
  home: { ...BASE, name: 'Home', wet: paint(0xf7b77f), sand: paint(0xffe29b), sand2: paint(0xfff0b7), grass: paint(0x9ddd4f), grass2: paint(0xbbe851),
    forest: paint(0x66ca41), rock: paint(0xb8b3cc), cliff: paint(0xdf8869), cliff2: paint(0xffb275), accent: paint(0xff785d), shallow: paint(0x63eacb), mid: paint(0x2185ec), deep: paint(0x315dd6),
    low: [['round', 2], ['bush', 2], ['berrybush', 1]], lowD: 0.17, high: [['pine', 2], ['round', 1]], highD: 0.72 },
  meadow: { ...BASE, name: 'Meadow', wet: paint(0xf7b77f), sand: paint(0xffe29b), sand2: paint(0xfff0b7), grass: paint(0xa9df51), grass2: paint(0xd1ed60),
    forest: paint(0x71c749), rock: paint(0xb8b3cc), cliff: paint(0xdf8869), cliff2: paint(0xffb275), accent: paint(0xfffc95),
    shallow: paint(0x65eccb), mid: paint(0x248aed), deep: paint(0x2c61da),
    beach: 0.02, patch: 0.5, flowers: 0.07, speckle: 0.15, outcrops: 0.15,
    low: [['round', 3], ['bush', 3], ['berrybush', 2], ['sunflower', 3], ['lavender', 2]], lowD: 0.13,
    high: [['round', 4], ['roundB', 2], ['pine', 1], ['blossom', 1]], highD: 0.45,
    land: [['standingStones', 1], ['hut', 1]], landD: 0.25, sea: [['log', 1]], seaD: 0.03, atmos: { fireflies: 0.6, petals: 0.15 } },
  pine: { ...BASE, name: 'Pinewood', wet: paint(0xd39b84), sand: paint(0xffd8a4), sand2: paint(0xe3d0b4), grass: paint(0x72bf54), grass2: paint(0x9cd651),
    forest: paint(0x299a5e), rock: paint(0xa8a2c5), cliff: paint(0x916781), cliff2: paint(0xd38f76), accent: paint(0xfff6cc),
    shallow: paint(0x53cbc0), mid: paint(0x1c80c9), deep: paint(0x2656c4),
    beach: -0.02, patch: 0.45, flowers: 0.01, speckle: 0.5, rockAt: 0.66, outcrops: 0.45, clarity: 0.4, altBeach: 0.35, bands: 0.3,
    shore: [['boulders', 1]], shoreD: 0.03, low: [['pine', 4], ['fern', 2], ['bush', 1], ['rock', 1]], lowD: 0.22,
    high: [['pine', 5], ['pineB', 3], ['round', 1]], highD: 0.82,
    land: [['log', 3], ['hut', 1], ['totem', 1]], landD: 0.35, sea: [['log', 2], ['weedMat', 1]], seaD: 0.09, atmos: { fog: 0.25 } },
  blossom: { ...BASE, name: 'Blossom', wet: paint(0xf6ae90), sand: paint(0xffe1ad), sand2: paint(0xffc9c5), grass: paint(0xb6e575), grass2: paint(0xffc1ac),
    forest: paint(0x80cb64), rock: paint(0xcdb4d1), cliff: paint(0xd97786), cliff2: paint(0xffaf8a), accent: paint(0xff7599),
    shallow: paint(0x77eed7), mid: paint(0x3391f3), deep: paint(0x365fdd),
    beach: 0.02, patch: 0.35, flowers: 0.1, speckle: 0.25, rockAt: 0.78, outcrops: 0.1, clarity: 0.55, altBeach: 0.2, bands: 0.2,
    low: [['blossom', 4], ['blossomB', 1], ['bush', 2], ['round', 1]], lowD: 0.17, high: [['blossom', 3], ['blossomB', 2], ['round', 2], ['pine', 1]], highD: 0.6,
    land: [['ruinColumn', 2], ['ruinArch', 1], ['standingStones', 1]], landD: 0.25, sea: [], seaD: 0, atmos: { petals: 1 } },
  autumn: { ...BASE, name: 'Autumn', wet: paint(0xf59d72), sand: paint(0xffda8d), sand2: paint(0xffb572), grass: paint(0xffc552), grass2: paint(0xf79044),
    forest: paint(0xda6947), rock: paint(0xc29398), cliff: paint(0xc1605c), cliff2: paint(0xfa9655), accent: paint(0xfff397),
    shallow: paint(0x70dac4), mid: paint(0x2281d3), deep: paint(0x3552c7),
    patch: 0.55, flowers: 0.08, speckle: 0.2, outcrops: 0.2, clarity: 0.45, altBeach: 0.15, bands: 0.3,
    low: [['maple', 3], ['mapleB', 1], ['berrybush', 2], ['round', 1]], lowD: 0.17, high: [['maple', 3], ['mapleB', 3], ['pine', 2], ['roundB', 1]], highD: 0.72,
    land: [['log', 2], ['standingStones', 1]], landD: 0.25, sea: [['log', 2]], seaD: 0.075, atmos: { leaves: 1, fog: 0.1 } },
  birch: { ...BASE, name: 'Birchwood', wet: paint(0xe3b68e), sand: paint(0xffe3ba), sand2: paint(0xf7d9b3), grass: paint(0xbae466), grass2: paint(0xe9ed87),
    forest: paint(0x83ba58), rock: paint(0xbbbad2), cliff: paint(0xbf8586), cliff2: paint(0xf9b884), accent: paint(0xffffff),
    shallow: paint(0x64e3c8), mid: paint(0x2186da), deep: paint(0x2b5dd3),
    beach: 0.01, patch: 0.45, flowers: 0.05, speckle: 0.35, outcrops: 0.25, altBeach: 0.25, bands: 0.2,
    low: [['birchW', 3], ['birch', 3], ['fern', 3], ['bush', 1]], lowD: 0.2, high: [['birchW', 3], ['birch', 3], ['pine', 2]], highD: 0.66,
    land: [['log', 2], ['standingStones', 1]], landD: 0.2, sea: [['log', 1]], seaD: 0.045, atmos: { leaves: 0.35 } },
  bog: { ...BASE, name: 'Bog', wet: paint(0x764e53), sand: paint(0xad7a63), sand2: paint(0x906560), grass: paint(0x829450), grass2: paint(0xa68550),
    forest: paint(0x366657), rock: paint(0x87778a), cliff: paint(0x76556b), cliff2: paint(0xac7372), accent: paint(0xffe2fd),
    shallow: paint(0x6cd18b), mid: paint(0x218786), deep: paint(0x274782),
    beach: -0.03, patch: 0.6, flowers: 0.05, speckle: 0.3, rockAt: 0.78, outcrops: 0.1, clarity: 0.25, altBeach: 0.1, bands: 0.1,
    shore: [['reeds', 4], ['fern', 1]], shoreD: 0.25, low: [['reeds', 4], ['fern', 2], ['deadtree', 1], ['bush', 1], ['willow', 1]], lowD: 0.2,
    high: [['willow', 2], ['pine', 2], ['deadtree', 1], ['fern', 2]], highD: 0.32,
    land: [['standingStones', 2], ['log', 2], ['shack', 1]], landD: 0.25, sea: [['lilyPad', 4], ['weedMat', 1], ['log', 1]], seaD: 0.24, atmos: { fog: 0.8, fireflies: 0.8 } },
  chalk: { ...BASE, name: 'Chalk downs', wet: paint(0xe2bfad), sand: paint(0xfff1d3), sand2: paint(0xf0daca), grass: paint(0xaedb51), grass2: paint(0xcfe678),
    forest: paint(0x67c55a), rock: paint(0xfffafa), cliff: paint(0xc2adbb), cliff2: paint(0xffeadb), accent: paint(0xc69aff),
    shallow: paint(0x7af4dd), mid: paint(0x30a5f6), deep: paint(0x346cde),
    beach: -0.01, patch: 0.3, flowers: 0.04, speckle: 0.4, rockAt: 0.6, outcrops: 0.35, clarity: 0.45, altBeach: 0.3, bands: 0.7,
    low: [['bush', 2], ['round', 1], ['rock', 1], ['lavender', 1]], lowD: 0.07, high: [['round', 3], ['roundB', 1], ['bush', 2]], highD: 0.25,
    land: [['chalkRock', 4], ['standingStones', 2]], landD: 0.35, sea: [['seastack', 2], ['weedMat', 1]], seaD: 0.09, atmos: { fog: 0.15 } },
  bamboo: { ...BASE, name: 'Bamboo', wet: paint(0xfca376), sand: paint(0xffd190), sand2: paint(0xffaf7e), grass: paint(0x83db44), grass2: paint(0xaadd45),
    forest: paint(0x2fa754), rock: paint(0xbdb3b6), cliff: paint(0xc46c58), cliff2: paint(0xf09660), accent: paint(0xff994e),
    shallow: paint(0x5aecbb), mid: paint(0x1f98cd), deep: paint(0x2f5dcb),
    patch: 0.4, flowers: 0.03, speckle: 0.2, rockAt: 0.7, outcrops: 0.2, clarity: 0.55, altBeach: 0.25, bands: 0.3,
    low: [['bamboo', 5], ['fern', 2], ['palm', 1]], lowD: 0.3, high: [['bamboo', 4], ['roundB', 2], ['fern', 1]], highD: 0.8,
    land: [['hut', 2], ['totem', 1], ['ruinColumn', 1]], landD: 0.25, sea: [['lilyPad', 1], ['log', 1]], seaD: 0.045, atmos: { haze: 0.3, fireflies: 0.5 } },
  atoll: { ...BASE, name: 'Atoll', wet: paint(0xfcc89f), sand: paint(0xfff4ce), sand2: paint(0xffdfc3), grass: paint(0x86e043), grass2: paint(0xb3f05a),
    forest: paint(0x2eb875), rock: paint(0xd8ccbe), cliff: paint(0xe7a17f), cliff2: paint(0xffd097), accent: paint(0xff6557),
    shallow: paint(0x53ffd7), mid: paint(0x16acee), deep: paint(0x227be0),
    beach: 0.06, patch: 0.3, flowers: 0.03, speckle: 0.15, rockAt: 0.78, outcrops: 0.05, clarity: 0.85, altBeach: 0.3, bands: 0.2,
    shore: [['palm', 4], ['fern', 1]], shoreD: 0.16, low: [['palm', 4], ['fern', 3], ['bush', 1]], lowD: 0.2, high: [['palm', 2], ['round', 2], ['fern', 2]], highD: 0.5,
    land: [['hut', 2], ['totem', 1]], landD: 0.2, sea: [['whaleBones', 1]], seaD: 0.024, atmos: { haze: 0.5 } },
  dunes: { ...BASE, name: 'Dunes', wet: paint(0xf4ae62), sand: paint(0xffe29b), sand2: paint(0xffc578), grass: paint(0xffd37d), grass2: paint(0xcece60),
    forest: paint(0xb4af54), rock: paint(0xd7976a), cliff: paint(0xe58f5c), cliff2: paint(0xffc379), accent: paint(0xfff88e),
    shallow: paint(0x69f3d5), mid: paint(0x219cec), deep: paint(0x256ddb),
    beach: 0.1, patch: 0.4, flowers: 0.008, speckle: 0.3, rockAt: 0.78, outcrops: 0.1, clarity: 0.7, altBeach: 0.1, bands: 0.5,
    shore: [['reeds', 1]], shoreD: 0.03, low: [['reeds', 3], ['ashbush', 2], ['cactus', 1], ['palm', 1]], lowD: 0.06, high: [['palm', 2], ['ashbush', 2], ['cactus', 1]], highD: 0.1,
    land: [['whaleBones', 2], ['ruinColumn', 1], ['ruinArch', 1]], landD: 0.2, sea: [['whaleBones', 1]], seaD: 0.024, atmos: { haze: 0.9 } },
  mesa: { ...BASE, name: 'Mesa', wet: paint(0xd4745d), sand: paint(0xffab6a), sand2: paint(0xee8051), grass: paint(0xde9058), grass2: paint(0xa3a641),
    forest: paint(0xa88054), rock: paint(0xc05f4e), cliff: paint(0xaf4952), cliff2: paint(0xf3884e), accent: paint(0xffc54e),
    shallow: paint(0x6ee1be), mid: paint(0x248ddd), deep: paint(0x305ccb),
    patch: 0.5, flowers: 0.015, speckle: 0.3, rockAt: 0.42, outcrops: 0.45, clarity: 0.55, altBeach: 0.2, bands: 1,
    low: [['cactus', 3], ['ashbush', 3], ['deadtree', 1], ['rock', 1]], lowD: 0.08, high: [['cactus', 2], ['rock', 2], ['ashbush', 2], ['boulders', 1]], highD: 0.1,
    land: [['mesaRock', 5], ['ruinArch', 1]], landD: 0.4, sea: [['seastack', 2]], seaD: 0.06, atmos: { haze: 0.7 } },
  basalt: { ...BASE, name: 'Basalt', wet: paint(0x48405e), sand: paint(0x736987), sand2: paint(0x897c99), grass: paint(0x58ac70), grass2: paint(0x89ba6e),
    forest: paint(0x387567), rock: paint(0x665c87), cliff: paint(0x473858), cliff2: paint(0x877297), accent: paint(0xffe2bc),
    shallow: paint(0x5fc7be), mid: paint(0x2163bc), deep: paint(0x31439b),
    beach: -0.02, patch: 0.5, flowers: 0.02, speckle: 0.4, rockAt: 0.5, outcrops: 0.6, clarity: 0.45, altBeach: 0.2, bands: 0.6,
    low: [['fern', 2], ['rock', 2], ['boulders', 2], ['bush', 1]], lowD: 0.1, high: [['pine', 2], ['rock', 2], ['boulders', 1]], highD: 0.18,
    land: [['basalt', 5]], landD: 0.5, sea: [['seastack', 2], ['basalt', 1]], seaD: 0.09, atmos: { fog: 0.3 } },
  blacksand: { ...BASE, name: 'Black sand', wet: paint(0x332745), sand: paint(0x514766), sand2: paint(0x6a5771), grass: paint(0x69b452), grass2: paint(0x99cc54),
    forest: paint(0x259364), rock: paint(0x655574), cliff: paint(0x453555), cliff2: paint(0x82566e), accent: paint(0xff7843),
    shallow: paint(0x63c6bd), mid: paint(0x3067c6), deep: paint(0x3a469d),
    beach: 0.02, patch: 0.35, flowers: 0.03, speckle: 0.4, rockAt: 0.45, outcrops: 0.3, clarity: 0.5, altBeach: 0.1, bands: 0.3,
    shore: [['palm', 2]], shoreD: 0.08, low: [['palm', 2], ['fern', 4], ['bush', 2]], lowD: 0.22, high: [['round', 3], ['roundB', 2], ['fern', 2], ['palm', 1]], highD: 0.7,
    land: [['basalt', 2], ['steamVent', 1], ['totem', 1]], landD: 0.25, sea: [['steamVent', 2], ['seastack', 1]], seaD: 0.09, atmos: { ash: 0.4, haze: 0.2 } },
  fungal: { ...BASE, name: 'Fungal', wet: paint(0x503557), sand: paint(0x7f5d85), sand2: paint(0x704774), grass: paint(0x507680), grass2: paint(0xa35991),
    forest: paint(0x45396c), rock: paint(0x6c5b92), cliff: paint(0x57436c), cliff2: paint(0x936cb0), accent: paint(0x57fff7),
    shallow: paint(0x68bdc4), mid: paint(0x4556b8), deep: paint(0x413692),
    beach: -0.01, patch: 0.55, flowers: 0.05, speckle: 0.4, rockAt: 0.5, outcrops: 0.25, glow: 1, clarity: 0.4, altBeach: 0.2, bands: 0.2,
    low: [['mushroom', 4], ['mushroomB', 1], ['fern', 3], ['snag', 1]], lowD: 0.14, high: [['mushroomB', 2], ['mushroom', 2], ['snag', 2], ['fern', 1]], highD: 0.3,
    land: [['crystal', 3], ['ruinColumn', 1]], landD: 0.25, sea: [['steamVent', 1]], seaD: 0.03, atmos: { spores: 1, ash: 0.15, fog: 0.2 } },
  fjord: { ...BASE, name: 'Fjord', wet: paint(0x777193), sand: paint(0xa5a0bb), sand2: paint(0x898699), grass: paint(0x77a670), grass2: paint(0x709671),
    forest: paint(0x307566), rock: paint(0x998eb3), cliff: paint(0x66638e), cliff2: paint(0x9b94b4), accent: paint(0xfafaff),
    shallow: paint(0x55bccc), mid: paint(0x2267b7), deep: paint(0x2a409c),
    beach: -0.03, patch: 0.3, flowers: 0.015, speckle: 0.5, rockAt: 0.55, snow: 0.25, outcrops: 0.45, clarity: 0.35, altBeach: 0.2, bands: 0.4,
    low: [['pine', 3], ['birch', 2], ['fern', 1], ['rock', 1]], lowD: 0.2, high: [['pine', 4], ['pineB', 3], ['snowpine', 1]], highD: 0.75,
    land: [['hut', 1], ['totem', 1], ['standingStones', 1]], landD: 0.2, sea: [['seastack', 2], ['log', 1], ['weedMat', 1], ['whaleBones', 1]], seaD: 0.09, atmos: { fog: 0.7, snow: 0.3 } },
  glacier: { ...BASE, name: 'Glacier', wet: paint(0xa6c5fb), sand: paint(0xd5eeff), sand2: paint(0xc1dbff), grass: paint(0xffffff), grass2: paint(0xd5eeff),
    forest: paint(0xb3d4ff), rock: paint(0x9aace3), cliff: paint(0xa6c5fb), cliff2: paint(0xd5eeff), accent: paint(0xffffff),
    shallow: paint(0x90eeff), mid: paint(0x5193f6), deep: paint(0x4c67df),
    beach: -0.02, patch: 0.4, flowers: 0.02, speckle: 0.2, rockAt: 0.7, snow: 1, outcrops: 0.35, clarity: 0.25, altBeach: 0.2, bands: 0.5,
    low: [['rock', 2], ['boulders', 1], ['snowpine', 1]], lowD: 0.05, high: [['snowpine', 1], ['rock', 1]], highD: 0.06,
    land: [['crystal', 2], ['whaleBones', 1]], landD: 0.2, sea: [['iceberg', 4], ['whaleBones', 1]], seaD: 0.15, atmos: { snow: 1, fog: 0.3 } },
  mangrove: { ...BASE, name: 'Mangrove', wet: paint(0x634755), sand: paint(0x825549), sand2: paint(0xa67354), grass: paint(0x56ab43), grass2: paint(0x77c345),
    forest: paint(0x21694f), rock: paint(0x84808c), cliff: paint(0x6d505a), cliff2: paint(0xad7563), accent: paint(0xffca4c),
    shallow: paint(0x76c494), mid: paint(0x32887e), deep: paint(0x284e85),
    beach: -0.02, flowers: 0.01, speckle: 0.5, clarity: 0.2, altBeach: 0, bands: 0.2,
    low: [['mangrove', 3], ['fern', 2], ['round', 1]], lowD: 0.3, high: [['roundB', 2], ['fern', 1], ['willow', 1]], highD: 0.6,
    land: [['shack', 2], ['log', 1]], landD: 0.2, sea: [['lilyPad', 3], ['log', 1]], seaD: 0.15, atmos: { fireflies: 1, haze: 0.3 } },
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
/** Each theme's row (its index in THEME_IDS), as packed into the theme textures. */
export const THEME_ROW: Record<string, number> = Object.fromEntries(THEME_IDS.map((t, i) => [t, i]));

// Which themes may sit side by side: neighbouring regions blend through these (the next theme along the shortest path
// from one region's theme toward the other's), so ice never meets sand and the ember isles meet only basalt, chalk or bog.
const NEXT_TO: [ThemeId, ThemeId][] = [
  ['glacier', 'fjord'], ['fjord', 'birch'], ['birch', 'pine'], ['pine', 'meadow'], ['meadow', 'blossom'], ['blossom', 'bamboo'],
  ['bamboo', 'atoll'], ['atoll', 'dunes'], ['dunes', 'mesa'], ['autumn', 'pine'], ['autumn', 'birch'], ['autumn', 'meadow'],
  ['chalk', 'meadow'], ['chalk', 'pine'], ['bog', 'pine'], ['bog', 'birch'], ['bog', 'mangrove'], ['mangrove', 'bamboo'], ['mangrove', 'blossom'],
  ['basalt', 'blacksand'], ['basalt', 'fungal'], ['basalt', 'chalk'], ['basalt', 'bog'], ['blacksand', 'chalk'], ['blacksand', 'bog'],
  ['fungal', 'bog'], ['fungal', 'chalk'], ['home', 'meadow'],
];
const steps = new Map<string, ThemeId>();
/** The theme one step from `a` toward `b` along NEXT_TO (b itself when they may touch, a when nothing links them). */
function stepToward(a: ThemeId, b: ThemeId): ThemeId {
  if (a === b) return a;
  const key = a + '>' + b, known = steps.get(key);
  if (known) return known;
  const prev = new Map<ThemeId, ThemeId>([[b, b]]), queue: ThemeId[] = [b];   // search back from b, so the first hop from a is read off directly
  while (queue.length && !prev.has(a)) {
    const t = queue.shift()!;
    for (const [u, v] of NEXT_TO) for (const [p, q] of [[u, v], [v, u]] as const) if (p === t && !prev.has(q)) { prev.set(q, t); queue.push(q); }
  }
  const next = prev.get(a) ?? a;
  steps.set(key, next);
  return next;
}
const BRIDGE = 200;                                          // how far inside a region its border islands turn toward the neighbour's theme
const themeCache = new Map<number, ThemeId>();
/**
 * The theme of the main island centred at (cx, cy). Most of a region's islands take its theme; patches of it (a slow
 * noise, so they cluster) take one of its related themes; and near a border with a region of another theme, islands
 * take the theme that bridges the two, so neighbouring regions meet through compatible looks.
 */
export function islandTheme(cx: number, cy: number): ThemeId {
  const ix = Math.round(cx), iy = Math.round(cy), key = ix * 65536 + iy;
  let t = themeCache.get(key);
  if (t) return t;
  if (Math.hypot(cx - HOME.x, cy - HOME.y) < 1) t = 'home';
  else {
    const p = locate(cx, cy), R = region(p.band, p.k), N = region(p.nb, p.nk);
    if (p.edge < BRIDGE && N.theme !== R.theme && stepToward(R.theme, N.theme) !== N.theme) t = stepToward(R.theme, N.theme);
    else {
      const n = 0.5 + 0.5 * nBio(cx / 1500 + 31.1, cy / 1500 - 17.3);
      t = n > 0.9 && R.related[0] ? R.related[0] : n < 0.08 && R.related[1] ? R.related[1] : R.theme;
    }
  }
  themeCache.set(key, t);
  return t;
}
/** A small per-island shade (0..1) that nudges its colours, so two islands of one theme still differ. */
const islandJitter = (cx: number, cy: number): number => hash01(Math.round(cx), Math.round(cy), 917);

/** A main island near a point: its centre and radius. */
export interface IslandRef { x: number; y: number; R: number }
/** The island theme holding a point, and how strongly (0 at sea .. 1 on and around the island). */
export interface ThemeHold { theme: ThemeId; w: number; jitter: number }
/** How much an island's theme holds s radii from its centre: all of it within 1.3, fading out by 2.2. */
const reach = (s: number): number => 1 - smooth01((s - 1.3) / 0.9);
/**
 * The theme at (x, y) given the main islands near it (from world.claimableNear). The island nearest in units of its
 * radius holds the point; where its land or water meets an island of another theme, it holds only by how much nearer
 * it is, so two themes never meet edge to edge (a narrow strip of the region's own look runs between them).
 * Alderhaven holds with weight 0, keeping the plain home look.
 */
export function themeHold(x: number, y: number, islands: readonly IslandRef[], out: ThemeHold): ThemeHold {
  let s1 = Infinity, best: IslandRef | null = null;
  for (const is of islands) { const s = Math.hypot(x - is.x, y - is.y) / is.R; if (s < s1) { s1 = s; best = is; } }
  if (!best || s1 > 2.2) { out.theme = 'home'; out.w = 0; out.jitter = 0; return out; }
  const theme = islandTheme(best.x, best.y);
  let s2 = Infinity;
  for (const is of islands) if (is !== best && islandTheme(is.x, is.y) !== theme) s2 = Math.min(s2, Math.hypot(x - is.x, y - is.y) / is.R);
  out.theme = theme; out.jitter = islandJitter(best.x, best.y);
  out.w = theme === 'home' ? 0 : reach(s1) * smooth01((s2 - s1) / 0.3);
  return out;
}
/**
 * The nearest island's theme and how strongly it holds at (x, y), through the same island anchor biomeMix uses (no
 * island list needed, but it switches islands abruptly where two meet: fine for ambience, not for colours).
 */
export function themeHoldAt(x: number, y: number, out: ThemeHold): ThemeHold {
  const at = anchor(x, y);
  out.theme = at ? islandTheme(at.x, at.y) : 'home'; out.jitter = at ? islandJitter(at.x, at.y) : 0;
  out.w = at && out.theme !== 'home' ? at.w : 0;
  return out;
}
/** The theme of the place at (x, y): its island's on and around an island (Alderhaven's is 'home'), else the sea region's. */
export function themeAt(x: number, y: number): ThemeId {
  const at = anchor(x, y);
  return at && at.w > 0.5 ? islandTheme(at.x, at.y) : regionAt(x, y).theme;
}
