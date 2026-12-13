// The default compass needs the sextant but not the chart renderer, its WebGL context or terrain sampler.
import { G } from '../game/state';
import { trackFailure } from '../analytics';
import { lockedAt } from '../game/regions';
import { poisNear } from '../world';
import type { Poi } from '../types';
import type { TerrainCache } from './chart';

/** How many chunks have been built since the page loaded (window.BR.ZONES, for the tests: a settled chart builds none). */
export const zoneStats = { built: 0 };
export const terrainCache = (): TerrainCache => ({ c: null, x: 0, y: 0, wpp: 0, w: 0, h: 0 });

/** The nearest uncharted landmark, for the sextant. */
export function nearestUncharted(): { p: Poi; d: number } | null {
  const b = G.boat;
  let best: Poi | null = null, bd = 1e9;
  for (const p of poisNear(b.x, b.y, 2600)) {
    if (G.found.has(p.id) || lockedAt(p.x, p.y)) continue;
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best ? { p: best, d: bd } : null;
}

// Returning minimap users start this during warm-up. Otherwise the setting's first draw
// starts the import, and subsequent draws use the real function directly. A failed fetch
// (a dropped connection) is tried again by a draw five seconds later.
let loading: Promise<void> | undefined, failed = false;
export function loadMinimap(): Promise<void> {
  return loading ??= import('./chart').then(m => { drawChart = m.drawChart; }, () => {
    if (!failed) { failed = true; trackFailure('chart_load'); }
    setTimeout(() => { loading = undefined; }, 5000);
  });
}
export let drawChart: typeof import('./chart').drawChart = () => { void loadMinimap(); };
