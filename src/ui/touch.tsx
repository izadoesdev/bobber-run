// Pointer sailing and touch controls. Clicking or tapping the sea sets a course there (hold and drag to steer
// continuously), with a pin on the target. On touch screens on-screen buttons stand in for the keyboard: they hold
// and press the same default keys in G.keys / G.pressed, so every rule that reads keys works unchanged.
// Lives in its own layer over the stage, rendered once per animation frame.
import { render, type ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { W, H } from '../config';
import { G, boatDef, gearLvl } from '../game';
import { courseTarget, dropCourse, setCourse } from '../game/autopilot';
import { stepZoom } from '../camera';
import { SET } from '../prefs';
import { NET } from '../net';
import { ONLINE } from '../online';
import { BOATS, SPECIES } from '../econ';
import { castPoint, castTargets } from '../game/fishing';
import { encountersNear, openEncounter } from '../game/encounters';
import { realmDockAt } from '../islands';
import { PIRATES, cannonTarget, chaserTarget, crewReload, hailer, launcher, mortarTarget, railsBearing, threat, turretOff } from '../game/pirates';
import { SHOTS, TURRET, type BoughtShot } from '../game/arms';
import { toast } from '../game/feedback';
import { heliReady } from '../game/heli';
import { SPECIAL, specialOf, type Special } from '../game/special';
import { unlockAudio } from '../audio';
import { Icon, viewPct } from './parts';

// ---------- touch mode ----------
// On from the first touch (or a coarse primary pointer at load), off again as soon as a mouse is used.
let touch = matchMedia('(pointer: coarse)').matches;
function setTouch(on: boolean): void {
  if (on === touch) return;
  touch = on;
  document.documentElement.classList.toggle('touch', on);
}

// ---------- virtual keys ----------
function keyDown(k: string): void { unlockAudio(); G.pad = false; G.keys[k] = true; G.pressed.add(k); }
function keyUp(k: string): void { G.keys[k] = false; }

// ---------- sea pointer ----------
let canvas: HTMLCanvasElement | null = null;
/** The pointer steering right now (held on the sea), and where it is on screen. */
let steering: number | null = null, sx = 0, sy = 0;

/** HUD panels let clicks through to the canvas; a click on one is not a click on the sea. */
const HUD_SOLID = '#ui .panel, #ui .chip, #ui .mini, #ui .hints, #ui .card, #ui .caption, #ui .bubble, #ui .chat-panel, #ui .sailor-card, #ui .island-sign';
function overHud(x: number, y: number): boolean {
  for (const el of document.querySelectorAll(HUD_SOLID)) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}
// A held drag updates the course every frame, but the stage only moves when it resizes.
let seaBounds: DOMRect | null = null;
function seaPoint(x: number, y: number): [number, number] {
  const r = seaBounds ??= canvas!.getBoundingClientRect();
  return [G.cam.x + (x - r.left) / r.width * W, G.cam.y + (y - r.top) / r.height * H];
}
// two fingers on the sea pinch the zoom, scaled like the wheel (a 1.25x spread is one zoom step)
const fingers = new Map<number, [number, number]>();
let pinchD = 0;
const spread = (): number => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
function pinch(e: PointerEvent, phase: 'down' | 'move' | 'up'): boolean {
  if (e.pointerType !== 'touch') return false;
  if (phase === 'up') { fingers.delete(e.pointerId); pinchD = 0; return false; }
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size !== 2) return false;
  if (phase === 'down' || !pinchD) { pinchD = spread(); steering = null; dropCourse(); return true; }   // a second finger ends steering
  const d = spread(), k = Math.log(d / pinchD) / Math.log(1.25) * 100;
  if (Math.abs(k) > 6 && (G.mode === 'play' || G.mode === 'sunk')) { stepZoom(k > 0 ? 1 : -1, Math.abs(k)); pinchD = d; }
  return true;
}
// clicking or tapping another sailor's boat goes to the online layer (a card with Wave, Follow, Mute) instead of setting a course
let boatClick: ((uid: string) => void) | null = null;
/** Set (or clear) what a click on another sailor's boat does. */
export function onBoatClick(fn: ((uid: string) => void) | null): void { boatClick = fn; }
/** The sailor whose boat is under world point (x, y), within its hull plus a little slack for fingers. */
function sailorAt(x: number, y: number): string | null {
  let best: string | null = null, bestD = Infinity;
  for (const s of ONLINE.sailors) {
    const L = BOATS.find(b => b.id === s.id)?.L ?? 14, d = Math.hypot(s.x - x, s.y - y);
    if (d < L * 0.6 + (touch ? 8 : 3) && d < bestD) { best = s.uid; bestD = d; }
  }
  return best;
}
function onSeaDown(e: PointerEvent): void {
  if (pinch(e, 'down')) return;
  if (e.button !== 0 || steering !== null || G.mode !== 'play' || overHud(e.clientX, e.clientY)) return;
  const at = seaPoint(e.clientX, e.clientY), uid = boatClick && sailorAt(...at);
  if (uid) { boatClick!(uid); return; }
  if (!G.fish && !G.card) {
    const origin = { x: at[0], y: at[1] };
    const target = castTargets().map(stock => ({ stock, at: castPoint(stock, origin) }))
      .filter(t => Math.hypot(t.at.x - origin.x, t.at.y - origin.y) < 9 + (t.stock.reach ?? 0))
      .sort((a, b) => Math.hypot(a.at.x - origin.x, a.at.y - origin.y) - Math.hypot(b.at.x - origin.x, b.at.y - origin.y))[0];
    if (target) {
      G.aim = target.stock.id; G.nearSchool = target.stock; dropCourse();
      toast(`${SPECIES[target.stock.sp].name} selected. Ready to cast.`);
      return;
    }
    const encounter = encountersNear().find(e => Math.hypot(e.x - origin.x, e.y - origin.y) < 18);
    if (encounter) { openEncounter(encounter); return; }
  }
  if (!setCourse(...at)) return;
  steering = e.pointerId; sx = e.clientX; sy = e.clientY;
  canvas!.setPointerCapture(e.pointerId);
}
function onSeaMove(e: PointerEvent): void { if (pinch(e, 'move')) return; if (e.pointerId === steering) { sx = e.clientX; sy = e.clientY; } }
function onSeaUp(e: PointerEvent): void { pinch(e, 'up'); if (e.pointerId === steering) steering = null; }

// ---------- the layer ----------
let layer: HTMLDivElement | null = null;
export function initTouch(): void {
  canvas = document.getElementById('screen') as HTMLCanvasElement | null;
  if (!canvas?.parentElement) return;
  new ResizeObserver(() => { seaBounds = null; }).observe(canvas);
  document.documentElement.classList.toggle('touch', touch);
  addEventListener('pointerdown', e => setTouch(e.pointerType !== 'mouse'), { capture: true });
  canvas.addEventListener('pointerdown', onSeaDown);
  canvas.addEventListener('pointermove', onSeaMove);
  canvas.addEventListener('pointerup', onSeaUp);
  canvas.addEventListener('pointercancel', onSeaUp);
  canvas.addEventListener('contextmenu', e => e.preventDefault());   // a long press steers; it shouldn't open a menu
  layer = document.createElement('div');
  layer.id = 'touch';
  canvas.parentElement.appendChild(layer);
  requestAnimationFrame(frame);
}
let uiK = 0, empty = true;
function frame(): void {
  if (document.hidden) {
    document.addEventListener('visibilitychange', () => requestAnimationFrame(frame), { once: true });
    return;
  }
  requestAnimationFrame(frame);
  if (steering !== null && G.mode === 'play') setCourse(...seaPoint(sx, sy), true);   // a held finger keeps steering
  else steering = null;
  if (SET.ui !== uiK) { uiK = SET.ui; document.documentElement.style.setProperty('--ui-k', String(uiK)); }
  const c = G.mode === 'play' ? courseTarget() : null;
  const controls = touch && (G.mode === 'play' || G.mode === 'emote' || G.mode === 'talk');
  if (empty && !c && !controls) return;
  empty = !c && !controls;
  render(<>{c && <Pin x={c.x} y={c.y} />}{controls && <Controls />}</>, layer!);
}

/** The course target: a small buoy-ring on the water. */
function Pin({ x, y }: { x: number; y: number }) {
  const [left, top] = viewPct(x, y);
  return (
    <svg class={'course-pin' + (SET.calm ? '' : ' live')} viewBox="0 0 20 20" style={{ left: left + '%', top: top + '%' }} aria-hidden="true">
      <circle cx="10" cy="10" r="7" fill="none" stroke="#292345" stroke-width="3.4" />
      <circle cx="10" cy="10" r="7" fill="none" stroke="#fffefc" stroke-width="1.8" />
      <circle cx="10" cy="10" r="2" fill="#fffefc" stroke="#292345" stroke-width="1" />
    </svg>
  );
}

// ---------- buttons ----------
interface BtnProps { k: string; label: string; cls?: string; off?: boolean; badge?: number | undefined; children?: ComponentChildren }
/** Holds key k while pressed (so hold-to-reel works) and presses it once on touch-down. */
function Btn({ k, label, cls = '', off, badge, children }: BtnProps) {
  return (
    <button
      class={'tb ' + cls + (off ? ' off' : '') + (G.keys[k] ? ' down' : '')} aria-label={label}
      onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); keyDown(k); }}
      onPointerUp={() => keyUp(k)} onPointerCancel={() => keyUp(k)} onLostPointerCapture={() => keyUp(k)}
      onContextMenu={e => e.preventDefault()}
    >
      {children}<span class="tl">{label}</span>{badge !== undefined && <span class="tbadge">{badge}</span>}
    </button>
  );
}

/** Is the action on this key offered right now? The sea prompt names its key as a [KEY] token when it is. */
const offered = (key: string): boolean => !!G.prompt?.includes(`[${key}]`);
/** Space: whatever it does right now, named for the moment. */
function mainAction(): { label: string; icon: string; off: boolean } {
  const f = G.fish;
  if (G.card) return { label: 'OK', icon: 'star', off: false };
  if (!f) return { label: 'Cast', icon: 'rod', off: !offered('SPACE') };
  if (f.st === 'reel') return { label: SET.reelAssist ? 'Auto' : SET.reelToggle && f.reeling ? 'Stop' : 'Reel', icon: 'reel', off: false };
  return { label: SET.strike === 'auto' ? 'Auto' : 'Strike', icon: 'rod', off: f.st !== 'bite' };
}
function useAction(): { label: string; icon: string } | null {
  if (G.fish || G.card) return null;
  if (G.nearPort) return { label: 'Dock', icon: 'anchor' };
  if (realmDockAt(G.boat.x, G.boat.y)) return { label: 'Land', icon: 'anchor' };
  if (G.nearPrize) return { label: G.nearPrize.mood === 'surrender' ? 'Board' : 'Grapple', icon: 'skull' };   // same order as E
  if (G.nearCove) return { label: 'Raid', icon: 'skull' };
  if (G.nearTreasure) return G.nearTreasure.buried ? (G.dig ? null : { label: 'Dig', icon: 'map' }) : { label: 'Haul up', icon: 'map' };
  if (G.nearWreck) return { label: 'Salvage', icon: 'coin' };
  if (G.nearEncounter) return { label: ['prop', 'habitat', 'plankton'].includes(G.nearEncounter.kind) ? 'Inspect' : 'Visit', icon: 'map' };
  return null;
}
const CLOSE_GLYPH = <svg class="tglyph" viewBox="0 0 10 10"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /></svg>;

function Controls() {
  const m = G.mode, close = (label: string) => <Btn k="Escape" label={label}>{CLOSE_GLYPH}</Btn>;
  if (m === 'play') return <PlayControls />;
  if (m === 'emote') return <div class="tcorner">{close('Close')}</div>;
  if (m === 'talk') return <div class="tcorner top">{close('Skip')}</div>;
  return null;
}

/** A fight is on: a ship after you or hailing you, or one (fleeing ones too) in your guns' arc. */
const fighting = (): boolean => !!(threat() || hailer() || cannonTarget() || chaserTarget());
/** In a fight: the broadside (lit when a pirate is in a loaded rail's arc), the mortar, a keg, and the shot being loaded. */
function ArmsButtons() {
  const me = PIRATES.me, bearing = railsBearing(), off = turretOff(), turret = boatDef().signature === 'turret', l = launcher();
  const ready = [0, 1].some(r => me.rails[r] <= 0 && bearing[r]) || (!!chaserTarget() && me.chaser <= 0) || (off !== null && me.turret <= 0 && Math.abs(off) <= TURRET.lay);
  const wait = turret ? me.turret : Math.min(...[0, 1].filter(r => bearing[r]).map(r => me.rails[r]));   // seconds till a gun bearing on her is loaded
  const aiming = turret ? off !== null : bearing.some(Boolean);
  return (
    <>
      {gearLvl('cannon') > 0 && <Btn k="z" label={SHOTS[me.shot].name.split(' ')[0]} badge={me.shot === 'round' ? undefined : G.ammo[me.shot as BoughtShot]}><Icon k={me.shot === 'round' ? 'cannon' : me.shot + 'shot'} /></Btn>}
      {gearLvl('kegs') > 0 && <Btn k="v" label="Keg" off={me.kegs <= 0} badge={me.kegs}><Icon k="kegs" /></Btn>}
      {l && <Btn k="y" label={me.loaded > 0 ? l.kind === 'torpedo' ? 'Torpedo' : l.kind === 'air' ? 'Launch' : 'Missile' : `${Math.ceil(l.reload * crewReload() - me.tubeT)}s`} off={me.loaded <= 0} badge={me.loaded}><Icon k={l.kind === 'air' ? 'plane' : 'torpedo'} /></Btn>}
      {gearLvl('mortar') > 0 && <Btn k="t" label={me.mortar > 0 ? `${Math.ceil(me.mortar)}s` : 'Mortar'} off={me.mortar > 0 || !mortarTarget()}><Icon k="mortar" /></Btn>}
      {(gearLvl('cannon') > 0 || turret) && <Btn k="r" label={ready ? 'Fire' : aiming && wait > 0 ? `${Math.ceil(wait)}s` : turret ? (off === null ? 'Closer' : 'Training') : 'Abeam!'} cls={'fire' + (ready ? ' pulse' : '')} off={!ready}><Icon k="cannon" /></Btn>}
    </>
  );
}
function PlayControls() {
  const main = mainAction(), use = useAction(), bait = G.baitSel, keys = G.keys;
  const bySchool = !!(G.fish || G.nearSchool);
  // Keep held-key feedback live without diffing every button on every display refresh.
  const bar = useMemo(() => (
    <div class="tbar">
      <Btn k="Escape" label="Menu"><Icon k="menu" /></Btn>
      <Btn k="m" label="Chart"><Icon k="map" /></Btn>
      <Btn k="Tab" label="Ship" badge={G.hold.length || undefined}><Icon k="ship" /></Btn>
      <Btn k="l" label="Log"><Icon k="book" /></Btn>
      {bySchool && <>   {/* bait and chum only matter by a school */}
        <Btn k="b" label="Bait" badge={bait === 'none' ? undefined : G.bait[bait]}>{bait === 'none' ? <Icon k="shrimp" cls="sil" /> : <Icon k={bait} />}</Btn>
        <Btn k="c" label="Chum" off={!G.bait.chum} badge={G.bait.chum}><Icon k="chum" /></Btn>
      </>}
    </div>
  ), [G.hold.length, bySchool, bait, bait !== 'none' && G.bait[bait], G.bait.chum, keys.Escape, keys.m, keys.Tab, keys.l, keys.b, keys.c]);
  const action = useMemo(() => (
    <Btn k=" " label={main.label} cls="main" off={main.off}><Icon k={main.icon} /></Btn>
  ), [main.label, main.off, main.icon, keys[' ']]);
  return (
    <>
      {bar}
      <div class="tact">
        <div class="extras">
          {NET.authed && ONLINE.sailors.length > 0 && <Btn k="g" label="Greet"><span class="tglyph text">Hi</span></Btn>}
          {G.pet && !G.fish && <Btn k="p" label="Pet"><span class="cat-dot" /></Btn>}
          {!G.fish && !G.card && castTargets().length > 1 && <Btn k="q" label="Next fish"><Icon k="rod" /></Btn>}
          <SpecialBtn />
          {use && <Btn k="e" label={use.label} cls="use" off={!offered('E')}><Icon k={use.icon} /></Btn>}
          {!G.fish && fighting() && <ArmsButtons />}
        </div>
        {action}
      </div>
    </>
  );
}

const SPECIAL_BTN: Record<Exclude<Special, 'heli'>, [string, string]> = { boost: ['Boost', 'boost'], sprint: ['Sprint', 'boost'], ping: ['Ping', 'sonar'], horn: ['Horn', 'horn'], spinnaker: ['Hoist', 'spinnaker'] };
/** The boat's special on K: the helicopter while there's a catch to fly, else whatever her rig or her build gives her. */
function SpecialBtn() {
  const sp = specialOf();
  if (G.fish || G.card || (sp === 'sprint' && G.stats.caught < 3)) return null;   // the first voyage keeps its bar to fishing
  if (sp === 'horn' && fighting()) return null;                          // the fight's buttons need the room
  if (sp === 'heli') return heliReady() ? <Btn k="k" label="Heli" badge={G.hold.length}><Icon k="heli" /></Btn> : null;
  const [name, icon] = SPECIAL_BTN[sp], wait = SPECIAL.cool > 0 && sp !== 'horn';
  const label = wait ? `${Math.ceil(SPECIAL.cool)}s` : sp === 'spinnaker' && SPECIAL.spinUp ? 'Douse' : name;
  return <Btn k="k" label={label} off={wait}><Icon k={icon} /></Btn>;
}
