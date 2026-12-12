import { SPECIES, fmtKg } from '../econ';
import type { CatchCard } from '../types';
import { fishIcon } from './icons';
import { byName, variantName } from './share';

const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** A postcard at link-preview size. Use the same sticker and tank as the in-game specimen card. */
export async function picture(c: CatchCard): Promise<Blob> {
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
