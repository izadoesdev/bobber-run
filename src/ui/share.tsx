// Sharing a catch worth showing off: a picture card (the fish, its name and weight, stars, variant, who caught it
// and where to play) sent through the device's share sheet, or, where that can't take a file, the link copied and the
// picture downloaded. The card offers it while it shows, and a small chip keeps the offer for a while afterwards.
import { G } from '../game';
import { NET } from '../net';
import { SPECIES, fmtKg } from '../econ';
import { VARIANTS, type VariantId } from '../species';
import { toast } from '../game/feedback';
import { track } from '../analytics';
import type { CatchCard } from '../types';
import { Fish } from './parts';

type Why = 'legend' | 'variant' | 'stars' | 'first' | 'record';
/** Why a catch is worth sharing (the best reason), or null if it's an everyday fish. */
function shareWhy(c: CatchCard): Why | null {
  const sp = SPECIES[c.fish.sp];
  return sp.legend ? 'legend' : c.fish.variant ? 'variant' : (c.stars ?? 0) >= 2 ? 'stars' : c.first ? 'first' : c.record ? 'record' : null;
}
export const variantName = (v?: string): string | null => v ? VARIANTS[v as VariantId]?.name ?? v : null;
export const byName = (): string => NET.profile?.name || 'a captain';

/** The link that opens the game on this catch (the game reads it on load). */
function link(c: CatchCard): string {
  const q = new URLSearchParams({ catch: SPECIES[c.fish.sp].id, v: c.fish.variant ?? '', kg: String(c.fish.kg), at: `${Math.round(G.boat.x)},${Math.round(G.boat.y)}`, by: byName() });
  return `${location.origin}/?${q}`;
}
// Resolve the link synchronously on click; only the asynchronous PNG renderer needs this chunk.
const picture = (c: CatchCard) => import('./postcard').then(m => m.picture(c));

let busy = false;
async function share(c: CatchCard): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const sp = SPECIES[c.fish.sp], v = variantName(c.fish.variant), url = link(c);
    const text = `I caught a ${fmtKg(c.fish.kg)} ${v ? v + ' ' : ''}${sp.name} in Bobber Run!`;
    // no picture (its code or images didn't load): the link is still worth sharing
    const blob = await picture(c).catch(() => null), file = blob && new File([blob], `bobber-run-${sp.id}.png`, { type: 'image/png' });
    let how: 'native' | 'copy' = 'copy';
    if (file ? navigator.canShare?.({ files: [file] }) : !!navigator.share) {
      try { await navigator.share(file ? { files: [file], text, url } : { text, url }); how = 'native'; } catch { return; }   // closing the sheet isn't a share
    } else {
      let copied = false;
      try { await navigator.clipboard.writeText(`${text} ${url}`); copied = true; } catch { /* no clipboard: the picture still saves */ }
      if (blob && file) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      if (!blob && !copied) { toast('Could not share this catch. Try again.', 'bad'); return; }
      toast(!blob ? 'Link copied' : copied ? 'Picture saved and link copied' : 'Picture saved', 'good');
    }
    track('share_clicked', { species: sp.id, how, why: shareWhy(c) ?? 'record', ...(c.stars && { stars: c.stars }), ...(c.fish.variant && { variant: c.fish.variant }) });
  } finally { busy = false; }
}

// the last catch worth sharing, offered by a chip for a while after its card goes
const OFFER_S = 15;
let offer: { c: CatchCard; until: number } | null = null;
/** The Share button on the catch card (only for catches worth sharing). */
export function ShareButton({ c }: { c: CatchCard }) {
  if (!shareWhy(c)) return null;
  if (offer?.c !== c) offer = { c, until: G.t + OFFER_S + 8 };
  return <button data-track="share-card" class="btn small-btn share" onClick={() => void share(c)}>Share ↗</button>;
}
/** After the card: a small chip to share it still. */
export function ShareChip() {
  if (!offer || G.card || G.t > offer.until || G.mode !== 'play') return null;
  const c = offer.c;
  return (
    <button data-track="share-chip" class="chip share-chip" onClick={() => void share(c)}>
      <Fish sp={c.fish.sp} size="s" /><span>Share your {variantName(c.fish.variant) ? variantName(c.fish.variant) + ' ' : ''}{SPECIES[c.fish.sp].name}</span><span class="gold">↗</span>
    </button>
  );
}
