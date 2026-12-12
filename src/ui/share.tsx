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
import { fishIcon } from './icons';
import { Fish } from './parts';

type Why = 'legend' | 'variant' | 'stars' | 'first' | 'record';
/** Why a catch is worth sharing (the best reason), or null if it's an everyday fish. */
function shareWhy(c: CatchCard): Why | null {
  const sp = SPECIES[c.fish.sp];
  return sp.legend ? 'legend' : c.fish.variant ? 'variant' : (c.stars ?? 0) >= 2 ? 'stars' : c.first ? 'first' : c.record ? 'record' : null;
}
const variantName = (v?: string): string | null => v ? VARIANTS[v as VariantId]?.name ?? v : null;
const byName = (): string => NET.profile?.name || 'a captain';

/** The link that opens the game on this catch (the game reads it on load). */
function link(c: CatchCard): string {
  const q = new URLSearchParams({ catch: SPECIES[c.fish.sp].id, v: c.fish.variant ?? '', kg: String(c.fish.kg), at: `${Math.round(G.boat.x)},${Math.round(G.boat.y)}`, by: byName() });
  return `${location.origin}/?${q}`;
}
const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** A postcard at link-preview size. Use the same sticker and tank as the in-game specimen card. */
async function picture(c: CatchCard): Promise<Blob> {
  const W = 1200, H = 630, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!, sp = SPECIES[c.fish.sp], v = variantName(c.fish.variant);
  const theme = getComputedStyle(document.getElementById('ui')!);
  const colour = (id: string) => theme.getPropertyValue('--' + id).trim();
  const [fish, mark] = await Promise.all([load(fishIcon(c.fish.sp)), load('/bobber.svg'),
    ...['64px Lilita', '700 40px Onest'].map(f => document.fonts.load(f).catch(() => []))] as const);
  const ink = colour('ink'), milk = colour('milk'), lime = colour('lime');
  const pill = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
    g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
  };
  g.fillStyle = '#6458c9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#766add';
  for (let y = 10; y < H; y += 24) for (let x = 10; x < W; x += 24) {
    g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
  }
  pill(40, 134, W - 80, 456, 42, ink);
  pill(40, 124, W - 80, 456, 42, milk);
  g.save();
  g.beginPath(); g.roundRect(68, 152, 442, 400, 28); g.clip();
  for (const [x, y, fill] of [[0, 180, '#cdf8ff'], [380, 435, '#86e3fa'], [80, 475, '#55c5f8']] as const) {
    g.fillStyle = fill; g.beginPath(); g.arc(x, y + 900, 1000, 0, Math.PI * 2); g.fill();
  }
  g.imageSmoothingEnabled = false;
  const s = 435 / fish.width;
  g.translate(289, 350); g.rotate(-.13);
  g.drawImage(fish, -fish.width * s / 2, -fish.height * s / 2, fish.width * s, fish.height * s);
  g.restore();
  g.drawImage(mark, 40, 12, 92, 92);
  g.fillStyle = milk; g.font = '68px Lilita'; g.lineWidth = 10; g.lineJoin = 'round';
  g.strokeText('Bobber Run', 144, 82); g.fillText('Bobber Run', 144, 82);
  g.font = '700 28px Onest'; g.textAlign = 'right';
  g.fillText(location.host || 'bobber.databuddy.cc', W - 50, 70, 660);
  g.textAlign = 'left';
  const x = 548, width = W - x - 70;
  const name = (v ? v + ' ' : '') + sp.name;
  g.fillStyle = ink;
  for (let size = 68; size >= 28; size -= 2) {
    g.font = `${size}px Lilita`; if (g.measureText(name).width <= width) break;
  }
  g.fillText(name, x, 234);
  g.font = '700 44px Onest'; g.fillText(fmtKg(c.fish.kg), x, 308);
  if (c.stars) { g.font = '48px sans-serif'; g.fillText('★'.repeat(c.stars) + '☆'.repeat(3 - c.stars), x + width / 2, 308); }
  const tags = [sp.legend && 'Legendary', c.first && 'New species', c.record && 'Personal best', c.fish.trophy && 'Trophy', c.fish.gold && 'Golden'].filter(Boolean) as string[];
  let tx = x, ty = 342;
  g.font = '700 24px Onest, sans-serif';
  for (const t of tags) {
    const w = g.measureText(t).width + 28;
    if (tx + w > x + width) { tx = x; ty += 54; }
    pill(tx, ty, w, 44, 22, lime); g.fillStyle = ink; g.fillText(t, tx + 14, ty + 31);
    tx += w + 12;
  }
  g.fillStyle = colour('divider'); g.fillRect(x, 480, width, 2);
  g.fillStyle = ink; g.font = '700 30px Onest, sans-serif'; g.fillText(`Caught by ${byName()}`, x, 536, width);
  return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('no image')), 'image/png'));
}

let busy = false;
async function share(c: CatchCard): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const sp = SPECIES[c.fish.sp], v = variantName(c.fish.variant), url = link(c);
    const text = `I caught a ${fmtKg(c.fish.kg)} ${v ? v + ' ' : ''}${sp.name} in Bobber Run!`;
    const blob = await picture(c), file = new File([blob], `bobber-run-${sp.id}.png`, { type: 'image/png' });
    let how: 'native' | 'copy' = 'copy';
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text, url }); how = 'native'; } catch { return; }   // closing the sheet isn't a share
    } else {
      let copied = false;
      try { await navigator.clipboard.writeText(`${text} ${url}`); copied = true; } catch { /* no clipboard: the picture still saves */ }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(copied ? 'Picture saved and link copied' : 'Picture saved', 'good');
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
