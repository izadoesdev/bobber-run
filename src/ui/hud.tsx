import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import { clamp, money, dirTo, W, H } from '../config';
import { G, cap, hpMax, boatDef, isNight, dayNum, dayFrac, windAngle, sailEfficiency, lineMax, fishValue } from '../game';
import { SPECIES, fmtKg } from '../econ';
import { VARIANTS, type VariantId } from '../species';
import { featuredToday } from '../today';
import { WX } from '../weather';
import { SET } from '../settings';
import { savePrefs } from '../prefs';
import { currentQuest, questProgress, speech } from '../story';
import { guide, markerTarget, stepLine, tip, whereText, type Step } from '../game/guide';
import type { CatchCard as CatchCardState, FishLine, Point, Toast } from '../types';
import { drawChart, nearestUncharted, terrainCache } from './compass';
import { fishIcon } from './icons';
import { SeaLayer } from './overlay';
import { GunDeck } from './combat';
import { ShareButton } from './share';
import { clearWaypoint, sailToWaypoint, waypointMetres } from '../waypoint';
import { courseTarget } from '../game/autopilot';
import { hailer, threat } from '../game/pirates';
import { openChart } from '../game/chart';
import { SPOOL } from '../game/fishing';
import { CARD_HOLD } from '../game/sailing';
import { BaitTag, Canvas, Fish, Icon, Key, WX_ICON, cap1, clockText, keyed, type DrawFn } from './parts';

// stable keys so a toast keeps its element (and its fade) as older ones leave
const toastIds = new WeakMap<Toast, number>();
let toastN = 0;
const TOAST_ICON: Partial<Record<Toast['kind'], string>> = { good: 'star', bad: 'warn' };

const READING_SCREENS = new Set(['journal', 'map', 'log', 'ship']);

export function Toasts({ low }: { low: boolean }) {
  // warnings show at once; other notices one at a time, oldest first (feedback.ts gives a later one time to wait), and
  // none over the reading screens or a story line, which says more than a toast would
  const reading = READING_SCREENS.has(G.mode), talking = G.mode === 'play' && !!speech();
  let one = false;
  const shown = G.toasts.filter(t => {
    if (t.kind === 'bad') return true;
    if (one || reading || talking || (t.scope === 'sailing' && (low || !!G.fish || !!G.card))) return false;
    return one = true;
  }).slice(-2);
  return (
    <div class={'toasts' + (low ? ' low' : '')} role="status" aria-live="polite">
      {shown.map(t => {
        if (!toastIds.has(t)) toastIds.set(t, ++toastN);
        const ic = TOAST_ICON[t.kind];
        return (
          <div key={toastIds.get(t)} class={`toast chip ${t.kind}` + (t.t < 0.4 ? ' fade' : '')}>
            {ic && <Icon k={ic} size="s" />}<span>{/\[[A-Z]+\]/.test(t.s) ? keyed(t.s) : t.s}</span>
          </div>
        );
      })}
    </div>
  );
}

function Captions() {
  return G.captions.length > 0 && <div class="captions">{G.captions.map(c => <div class="caption">[{c.s}]</div>)}</div>;
}

// The status bar never changes shape: coins, hold and hull, always. Bait and chum belong to fishing, so they show
// with the cast prompt by a school and on the fishing dial, not here.
const segments = [0, 1, 2, 3, 4];
function Status() {
  const cp = cap(), k = clamp(G.boat.hp / hpMax(), 0, 1), held = G.hold.length, gold = G.hold.some(f => f.gold);
  const coins = Math.round(G.coinsShown);
  return useMemo(() => (
    <div class="hud-bar">
      <span class="seg"><Icon k="coin" size="s" /><span class="coins num">{money(coins)}</span>
        {G.floaters.map((f, i) => <span key={i} class={'floater ' + f.kind}>{f.s}</span>)}</span>
      <span class={'seg' + (held >= cp ? ' bad' : '')} title="Fish in your hold"><Icon k="hold" size="s" /><span class="num hold">{held}/{cp}</span>{gold && <span class="gold">★</span>}</span>
      <span class="seg" title={`Hull · ${Math.ceil(k * 100)}%`}><Icon k="hull" size="s" /><span class="mini-bar" role="img" aria-label={`Hull ${Math.ceil(k * 100)}%`}>{segments.map(i => <i style={{ '--hp': `${clamp(k * 5 - i, 0, 1) * 100}%`, '--fill': k > .5 ? '#32c6a0' : k > .25 ? 'var(--golden)' : 'var(--coral)' }} />)}</span></span>
    </div>
  ), [cp, k, held, gold, coins, G.floaters.length, G.floaters.at(-1)]);
}

// the minimap redraws whenever the boat has moved a tenth of a world unit or the clock a frame's worth (it used to step
// at 10 Hz, which read as stutter: the whole map jumped a few pixels at a time), and when the waypoint moves
const miniKey = (): string => { const b = G.boat; return `${Math.round(b.x * 10)},${Math.round(b.y * 10)},${Math.round(b.a * 100)},${Math.floor(G.t * 30)},${G.waypoint?.x},${G.waypoint?.y}`; };
// The rose never turns. Keep these graduations out of the per-frame UI work.
const rose = (
  <svg viewBox="-50 -50 100 100">
    {Array.from({ length: 16 }, (_, i) => i % 4 !== 0 && (
      <path transform={`rotate(${22.5 * i})`} d={i % 2 ? 'M0-44v4' : 'M0-44v7'} stroke="#797293" stroke-width="2" stroke-linecap="round" />
    ))}
    <text x="40" class="cpt">E</text><text y="38" class="cpt">S</text><text x="-40" class="cpt">W</text>
  </svg>
);
const openDial = () => { if (G.mode === 'play') openChart(); };
/**
 * The compass, the default dial: north up, your heading, and on the rim a lime pointer toward the next step, the
 * white diamond of your waypoint and (with the sextant) a grey square toward the nearest uncharted place, the same
 * marks as the chart. The minimap setting swaps in the map.
 */
function CompassFace({ target, un }: { target: Point | null; un: Point | null }) {
  // the face is drawn once; the heading and each rim mark are their own layer turned by CSS (see .compass .turn), so
  // a turning boat only moves layers (it redrew the compass, ring and shadow included, every degree it turned)
  const deg = (a: number) => `${Math.round(a * 180 / Math.PI)}deg`;
  const b = G.boat, at = (p: Point) => deg(Math.atan2(p.y - b.y, p.x - b.x)), far = (p: Point) => Math.hypot(p.x - b.x, p.y - b.y) > 20;
  const turn = (a: string, mark: JSX.Element) => <svg class="turn" viewBox="-50 -50 100 100" style={{ rotate: a }}>{mark}</svg>;
  const heading = deg(b.a), unknown = un && at(un), waypoint = G.waypoint && far(G.waypoint) && at(G.waypoint), next = target && far(target) && at(target);
  return useMemo(() => (
    <div class="compass" role="img" aria-label="Compass: open chart" onClick={openDial} data-track="compass-open">
      {rose}
      {turn(heading, <><path d="M28 0 -16 -12 -10 0 -16 12Z" fill="#ff604d" stroke="var(--ink)" stroke-linejoin="round" stroke-width="2.6" /><path d="M20 0 -11 -8 -7 0Z" fill="#ffaa7e" /></>)}
      {unknown && turn(unknown, <rect x="48" y="-3.5" width="7" height="7" fill="#b8c0c6" stroke="#292345" stroke-width="1.5" />)}
      {waypoint && turn(waypoint, <path d="M52 -5.5 L57.5 0 L52 5.5 L46.5 0 Z" fill="#fffefc" stroke="#292345" stroke-width="1.5" />)}
      {next && turn(next, <path d="M58 0 L48 -7 L48 7 Z" fill="#d3f85a" stroke="#292345" stroke-width="1.8" stroke-linejoin="round" />)}
    </div>
  ), [heading, unknown, waypoint, next]);
}
/**
 * World units across the minimap: three times the sea in view (it was a fixed 300, less than the view itself), so it
 * shows what's past the screen's edge at any ship or zoom.
 */
const miniSpan = (): number => clamp(Math.max(W, H) * 3, 1000, 4200);
const miniTerrain = terrainCache();
/** The dial top right: the compass, or the minimap if the player chose it; both open the chart. */
function Minimap({ step }: { step: Step }) {
  const un = G.up.sextant > 0 ? nearestUncharted() : null, target = markerTarget(step);
  const draw: DrawFn = (ctx, w, h, dpr) => {
    const b = G.boat;
    drawChart(ctx, w, h, b.x, b.y, miniSpan() / w, { dpr, budget: 4, target, round: true, waypoint: G.waypoint, keep: miniTerrain });
    if (!un) return;
    // the nearest uncharted landmark: a grey square on the rim, like uncharted marks on the chart (arrows mean where you're headed)
    const a = Math.atan2(un.p.y - b.y, un.p.x - b.x), r = w / 2 - 5 * dpr, s = 3 * dpr;
    const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
    ctx.fillStyle = '#292345'; ctx.fillRect(x - s - dpr, y - s - dpr, 2 * (s + dpr), 2 * (s + dpr));
    ctx.fillStyle = '#b8c0c6'; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
  };
  const night = isNight(), c = dayFrac();
  const sail = boatDef().prop === 'SAIL', eff = sail ? sailEfficiency() : 0;
  const wxIcon = WX.state === 'clear' && night ? 'moon' : WX_ICON[WX.state];
  const part = night ? ', night' : c > 0.55 ? ', dusk' : '';   // the icon already shows it; the words go in the tooltip so the label never grows into the wind dial
  return (
    <div class="mini">
      <div class="ring">
        {SET.minimap ? <Canvas draw={draw} when={miniKey} live onClick={openDial} title="Open chart" data-track="minimap-open" /> : <CompassFace target={target} un={un?.p ?? null} />}
        <span class="n">N</span>
        <div class={'wind' + (sail ? '' : ' quiet')} title={`${windWord()}${sail ? `, sails at ${Math.round(eff * 100)}%` : ''}`}>
          <WindVane sail={sail} eff={eff} />
          {sail && <span class={'pct ' + (eff > 0.9 ? 'good' : eff > 0.6 ? '' : 'bad')}>{Math.round(eff * 100)}%</span>}
        </div>
        <span class="day" title={`Day ${dayNum()}${part}`}><Icon k={wxIcon} size="s" />Day {dayNum()}</span>
      </div>
      {G.up.radio >= 2 && <div class="chip muted forecast"><Icon k="radio" size="s" />{cap1(WX.upcoming)} in {clockText(WX.next)}</div>}
    </div>
  );
}

// the wind relative to your boat (bow up), Valheim-style: an arrow blowing across the dial, longer and with more
// streaks the stronger it blows. For sails the rim shows how well you're using it; oars and engines get a quiet version.
const windWord = (): string => WX.wind < 0.1 ? 'Light breeze' : WX.wind < 0.35 ? 'Breeze' : WX.wind < 0.7 ? 'Fresh wind' : 'Gale';
function WindVane({ sail, eff }: { sail: boolean; eff: number }) {
  // in whole degrees and quarter units: the wind eases forever, and every hair it moved redrew the vane each frame
  const rel = Math.round((windAngle() - G.boat.a) * 180 / Math.PI), len = Math.round((7 + 6 * (0.35 + 0.65 * WX.wind)) * 4) / 4;
  const rim = !sail ? '#c7bdff' : eff > 0.9 ? '#87e9ca' : eff > 0.6 ? '#ffd957' : '#ff604d';
  const label = `Wind ${windWord().toLowerCase()}${sail ? `, sails at ${Math.round(eff * 100)}%` : ''}`, streaks = WX.wind > 0.35;
  return useMemo(() => (
    <div class="vane" role="img" aria-label={label}>
      <svg viewBox="-20 -20 40 40">
        <circle r="18" fill={rim} stroke="#292345" stroke-width="2.4" />
      </svg>
      <svg class="turn" viewBox="-20 -20 40 40" style={{ rotate: `${rel}deg` }}>
        {streaks && [-5, 5].map(o => <line x1={o} y1={len - 2} x2={o} y2={-len + 6} stroke="#292345" stroke-width="1" />)}
        <line x1="0" y1={len} x2="0" y2={-len + 2} stroke="#292345" stroke-width="1.8" stroke-linecap="round" />
        <path d={`M0 ${-len - 2} L4 ${-len + 4} L-4 ${-len + 4} Z`} fill="#292345" />
      </svg>
    </div>
  ), [label, rim, rel, len, streaks]);
}

// line tension: colour plus position, tick marks, a pattern and a word, so it reads without colour
// The fishing dial: a half float at the bottom, the same size from cast to landing, hidden when you
// aren't fishing. In a fight its needle reads the strain on the line over green, amber and a painted red; the outer
// rim fills gold as the fish comes in (red while it takes line back). At the bite the dial becomes the strike
// window: a sweep running down, brightest while a strike would be perfect. A plaque under the needle names the fish
// and the key; hints and warnings float above, so nothing in the dial changes size.
const R0 = 62, R1 = 76, RP = 84;                             // zone band inner/outer radius, progress ring radius
const ang = (v: number) => Math.PI * (1 - clamp(v, 0, 1));    // 0 at the left end of the dial, 1 at the right
const pt = (r: number, v: number) => `${(r * Math.cos(ang(v))).toFixed(2)} ${(-r * Math.sin(ang(v))).toFixed(2)}`;
/** An annular slice of the dial from value a to b between radii r0 and r1. */
const band = (a: number, b: number, r0 = R0, r1 = R1) => b <= a ? '' : `M${pt(r1, a)} A${r1} ${r1} 0 0 1 ${pt(r1, b)} L${pt(r0, b)} A${r0} ${r0} 0 0 0 ${pt(r0, a)} Z`;
const ring = (a: number, b: number, r: number) => b <= a ? '' : `M${pt(r, a)} A${r} ${r} 0 0 1 ${pt(r, b)}`;
const ticks = Array.from({ length: 11 }, (_, k) => <path key={k} class={'tick' + (k % 5 ? '' : ' big')} d={`M${pt(R0 - (k % 5 ? 5 : 8), k / 10)} L${pt(R0 - 1, k / 10)}`} />);
const dialBase = <>
  <defs>
    <pattern id="stop" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(35)">
      <rect width="6" height="6" fill="#ff604d" /><path d="M1 0V6" stroke="#292345" stroke-width="1.4" />
    </pattern>
  </defs>
  <path class="face" d="M-93 0 A93 93 0 0 1 93 0Z" />
</>;
function FishPanel() {
  const f: FishLine | null = G.mode === 'play' ? G.fish : null;
  if (!f) return null;
  const sp = SPECIES[f.s.sp], lm = lineMax(), reel = f.st === 'reel', bite = f.st === 'bite', surge = reel && (f.cue ?? 0) > 0;
  const warn = reel && (surge || f.warn || f.jump || f.jumpWarn), red = clamp(f.redAt ?? 0.8 / lm, 0.56, 0.99);   // new captains get a later red
  const grace = reel && (f.grace ?? 0) > 0;                  // the first moments after the hook: the strain can't pass the amber
  let needle = 0, icon: JSX.Element = <Icon k="rod" size="s" />, title: string = f.st === 'cast' ? 'Casting…' : 'Waiting…', right: JSX.Element | null = null;
  let face: JSX.Element;
  if (bite) {
    const [perfect, total] = f.win ?? [0.3, 1], left = SET.strike === 'auto' ? 1 : clamp(1 - f.t / total, 0, 1), cut = 1 - perfect / total, now = f.t < perfect;
    needle = left; icon = <Icon k="warn" size="s" />; title = SET.strike === 'auto' ? 'Auto strike' : 'Bite!';
    right = <span class={now ? 'gold' : 'good'}>{now ? 'Perfect' : 'Good'}</span>;
    face = <>
      <path class="trk" d={band(0, 1)} />
      <path class="sweep" d={band(0, Math.min(left, cut))} /><path class="sweep perfect" d={band(cut, left)} />
      <g transform={`translate(${pt(69, (cut + 1) / 2)})`}><path fill="#292345" d="M0-6L2-2 6-2 3 1 4 5 0 3-4 5-3 1-6-2-2-2Z" /></g>
      <path class="tick big" d={`M${pt(R0 - 4, cut)} L${pt(R1 + 3, cut)}`} />
    </>;
  } else if (reel) {
    const t = clamp(f.tension / lm, 0, 1), prog = clamp(f.prog, 0, 1);
    needle = t; icon = <Fish sp={f.s.sp} />; title = sp.name + (f.kg ? ` ~${fmtKg(f.kg)}` : '');
    const spool = f.tow ? clamp(1 - f.tow.len / SPOOL, 0, 1) : null;
    right = warn ? <span class="bad">{f.jump || f.jumpWarn ? 'Jump!' : 'Surge!'}</span> : spool != null ? <span class={spool < 0.15 ? 'bad' : 'muted'}>Spool {Math.round(spool * 100)}%</span>
      : f.stars ? <span class="stars" title={`${f.stars} of 3 stars`}>{'★'.repeat(f.stars)}<span class="off">{'★'.repeat(3 - f.stars)}</span></span> : null;
    face = <>
      <path class="z safe" d={band(0, 0.55)} /><path class="z strain" d={band(0.55, red)} /><path class="z danger" d={band(red, 1)} />
      <path class="prog-bg" d={ring(0, 1, RP)} /><path class={'prog' + (f.taking ? ' taking' : '')} d={ring(0, Math.max(0.001, prog), RP)} />
      {/* the fish itself rides the rim as it comes in, so the catch ring never reads as another strain zone */}
      <g transform={`translate(${pt(RP, prog).replace(' ', ',')})`}><circle class={'prog-head' + (f.taking ? ' taking' : '')} r="8.5" /><image href={fishIcon(f.s.sp)} x="-7" y="-7" width="14" height="14" /></g>
    </>;
  } else {
    right = f.fakeT != null && G.t - f.fakeT < 0.7 ? <span class="bad">Not yet</span> : <BaitTag />;   // a fake-out dip costs time; otherwise the bait on the hook
    face = <path class="trk" d={band(0, 1)} />;
  }
  const strain = SET.reelAssist ? 'Easy reel' : warn || needle >= red ? 'Stop' : needle >= .55 ? 'Tight' : SET.reelToggle && f.reeling ? 'Reeling' : 'Reel';
  const tip = SET.strike === 'auto' && bite ? null : G.prompt;
  return (
    <>
      <div class={'fishtip' + (tip ? '' : ' off') + (bite || warn ? ' hot' : '')} aria-live="polite"><span>{tip ? keyed(tip) : ''}</span></div>
      <div class={'fishdial' + (warn ? ' alert' : '') + (surge ? ' surge' : '') + (bite ? ' bite' : '') + (grace ? ' grace' : '') + (reel && f.stars === 3 ? ' q3' : '')}>
        <svg viewBox="-96 -96 192 104" class="dial">
          {dialBase}
          {face}
          {ticks}
          {reel && <>
            {[.25, .5, .75].map(k => <path class="tick" d={`M${pt(R0, .55 + k * (red - .55))} L${pt(R1, .55 + k * (red - .55))}`} />)}
            <g transform={`translate(${pt(69, (1 + red) / 2)})`}><circle r="6" fill="#292345" /><path d="M-3 0H3" stroke="white" stroke-width="2" /></g>
          </>}
          <g class="needle" style={{ transform: `rotate(${(needle * 180 - 90).toFixed(1)}deg)` }}>
            <path d="M-4 0 L0 -70 L4 0 Z" /><circle class="hook" cy="-70" r="2.4" />
          </g>
          <circle class="hub" r="8" /><circle class="hub-in" r="3.2" />
        </svg>
        <div class="reading">{reel ? strain : <Icon k="float" />}</div>
        <div class="plaque"><span class="ic">{icon}</span><span class="title">{title}</span><span class="grow" /><span class="right">{right}</span></div>
      </div>
    </>
  );
}

// After a line snaps (the fish was on and the line at breaking strain), offer Easy reel once, unless it's on
const OFFER_KEY = 'bobber-easy-reel-offered';
let reeling: FishLine | null = null, easyOffer = false;
function EasyReelOffer() {
  if (G.fish?.st === 'reel') reeling = G.fish;
  else if (reeling) {
    let asked = true;
    try { asked = !!localStorage.getItem(OFFER_KEY); } catch { }
    if (!G.fish && !G.card && reeling.tension >= lineMax() * 0.97 && !SET.reelAssist && !asked) {
      easyOffer = true;
      try { localStorage.setItem(OFFER_KEY, '1'); } catch { }
    }
    reeling = null;
  }
  if (!easyOffer || G.fish || SET.reelAssist) return null;
  return (
    <div class="chip easy-offer" role="status">
      <Icon k="reel" size="s" /><span>Line snapped. Easy reel keeps it safe.</span>
      <button data-track="easy-reel-on" class="go" onClick={() => { SET.reelAssist = true; savePrefs(); easyOffer = false; }}>Turn on</button>
      <button data-track="easy-reel-no" class="x" aria-label="No thanks" onClick={() => { easyOffer = false; }}>×</button>
    </div>
  );
}

function CatchCard({ c }: { c: CatchCardState }) {
  const f = c.fish, sp = SPECIES[f.sp], firstEver = G.stats.caught === 1 && !G.stats.sold;
  const worth = money(fishValue(f)), vr = f.variant ? VARIANTS[f.variant as VariantId]?.name : null;   // what the market pays: today's featured x2 and the variant included
  return (
    <div class={'card' + (firstEver ? ' first' : '')}>
      <div class="specimen"><Fish sp={f.sp} size="xl" /></div>
      <div class="grow">
        <div class={'title' + (sp.legend ? ' gold' : '')}>{vr && <span class="gold">{vr} </span>}{sp.name}{c.stars && <span class="stars" title={`${c.stars} of 3 stars`}> {'★'.repeat(c.stars)}<span class="off">{'★'.repeat(3 - c.stars)}</span></span>}</div>
        <div class="row">{fmtKg(f.kg)}{!firstEver && <span class="gold">{worth}</span>}</div>
        <div>
          {c.first && <span class="stamp good">New species</span>}
          {c.record && <span class="stamp good">New best</span>}
          {f.trophy && <span class="stamp gold">Trophy</span>}
          {c.perfect && <span class="stamp sea">Perfect</span>}
          {f.gold && <span class="stamp gold">Golden</span>}
          {featuredToday(f.sp) && <span class="stamp good" title="Today's featured fish sell for double">×2 today</span>}
        </div>
        {c.back && <div class="small gold">Still carrying your hook from day {c.back.day}{c.back.lost > 1 ? `, ${c.back.lost} times,` : ''}</div>}
        {c.bonus && <div class="small gold">{c.bonus}</div>}
        {firstEver && <div class="small">First catch · About <span class="gold">{worth}</span> at market</div>}
        <div class="row wrap"><ShareButton c={c} /><button class="btn primary small-btn continue" disabled={c.t <= CARD_HOLD} onClick={() => G.pressed.add(' ')}>Continue<Key k=" " pad="A" /></button></div>
      </div>
    </div>
  );
}

// past the opening quests the objective folds to its icon and distance; it opens for a few seconds when it
// changes, and on hover, and the journal (J) always has it in full. While someone is speaking it stays folded: the
// story line already says what to do next
let shownText = '', changedAt = -99;
function Objective({ step, prog, quiet }: { step: Step; prog?: string | null; quiet: boolean }) {
  if (step.text !== shownText) { shownText = step.text; changedAt = G.t; }
  const open = !quiet && ((G.story?.i ?? 0) < 2 || G.t - changedAt < 8), w = whereText(step);
  return (
    <button data-track="objective" class={'chip objective' + (open ? '' : ' folded')} onClick={() => { G.journalBack = 'play'; G.mode = 'journal'; }}
      title="Open journal" aria-label={stepLine(step)}>
      <span class="obj-full"><NextLine step={step} prog={prog} /></span>
      <span class="obj-short row"><Icon k={step.icon} size="s" />{w ? <span class="gold">{w.split(' ').slice(0, 2).join(' ')}</span> : prog}</span>
    </button>
  );
}
function NextLine({ step, prog }: { step: Step; prog?: string | null }) {
  const w = whereText(step);
  return (
    <div class="row">
      <Icon k={step.icon} size="s" />
      <span>{step.text}{w && <>, <span class="gold" style={{ whiteSpace: 'nowrap' }}>{w}</span></>}{prog && <span class="muted"> ({prog})</span>}</span>
    </div>
  );
}

// the waypoint: how far by the route and which way it lies, a Sail button that lets the autopilot take the route,
// and a clear button
function WaypointChip() {
  const w = G.waypoint!, b = G.boat;
  const sailing = courseTarget(), there = !!sailing && Math.hypot(sailing.x - w.x, sailing.y - w.y) < 30;
  return (
    <div class="chip waypoint small">
      <i class="wp-glyph" /><span class="gold">{waypointMetres()} m</span><span class="muted">{dirTo(b.x, b.y, w.x, w.y)}</span>
      {there ? <span class="muted">sailing</span> : <button data-track="waypoint-sail" class="go" onClick={sailToWaypoint}>Sail</button>}
      <button data-track="waypoint-clear" class="x" aria-label="Clear waypoint" onClick={clearWaypoint}>×</button>
    </div>
  );
}

// a gentle first-session tip, once each
function Tip() {
  const t = tip();
  if (!t) return null;
  return (
    <div class={'chip sail-tip small' + (t.fade ? ' fade' : '')} role="status">
      <Icon k="map" size="s" /><span>{keyed(t.text)}</span>
    </div>
  );
}

// the strike window as a draining bar: the gold stretch at the start is a perfect strike
// the catch card, captions and the fishing panel; shown even with the interface hidden (H)
function Fishing() {
  return (
    <>
      {G.card && <CatchCard c={G.card} />}
      <div class="captions-stack"><Captions /></div>
      <FishPanel />
    </>
  );
}
export function Hud() {
  if (!SET.hud) return <div><Fishing /></div>;
  const quest = currentQuest(), step = guide(), pr = quest && questProgress(quest);
  const sailing = !G.fish && !G.card && G.mode === 'play' && !threat() && !hailer();
  // a waypoint the player set takes over the on-screen arrow from the guide
  const wp: Step | null = G.waypoint ? { text: 'Waypoint', at: G.waypoint, icon: 'map', near: 25 } : null;
  return (
    <div>
      <SeaLayer step={step} wp={wp} />
      <div class="hud-left">
        <Status />
        {sailing && G.stats.caught > 0 && <Objective step={step} prog={pr && pr.want > 1 ? `${pr.have}/${pr.want}` : null} quiet={!!speech()} />}
        {wp && <WaypointChip />}
        {G.active.length > 0 && (
          <div class="chip contracts small">
            {G.active.map(c => { const n = Math.min(G.hold.filter(f => f.sp === c.sp).length, c.n);
              return <span class={n >= c.n ? 'good' : ''}><Fish sp={c.sp} size="s" />{n}/{c.n}</span>; })}
          </div>
        )}
        {sailing && <Tip />}
        <EasyReelOffer />
      </div>
      <Minimap step={step} />
      <GunDeck />
      <Fishing />
    </div>
  );
}
