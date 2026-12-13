import type { JSX } from 'preact';
import type { Point } from '../types';
import { G, schoolActive } from '../game';
import { SPECIES } from '../econ';
import { poisNear, schoolsNear } from '../world';
import { SET } from '../settings';
import { EMOTES } from '../net';
import { KINDS, PIRATES, cannonTarget, flagOf, hailer, lengthOf, threat } from '../game/pirates';
import { pirateStatus } from './combat';
import { ONLINE } from '../online';
import { dismissSpeech, speech, voyage } from '../story';
import { markerTarget, type Step } from '../game/guide';
import { waypointRoute } from '../waypoint';
import { coursePath } from '../game/autopilot';
import { regionAt } from '../biome';
import { lockedAt, newWaters, regionAbout } from '../game/regions';
import { IslandSigns } from './island';
import { Face } from './faces';
import { BaitTag, Fish, Icon, Key, Wordmark, edgeFade, forTouch, keyed, pin, viewPct } from './parts';

export function SeaLayer({ step, wp }: { step: Step; wp: Step | null }) {
  const goal = wp ? null : markerTarget(step);
  return (
    <>
      <RouteDots />
      <Welcome />
      <RegionTitle />
      <Speech />
      <BoatPrompt />
      {worldLabels(goal)}
      <IslandSigns />
      <Marker step={wp ?? step} force={!!wp} />
    </>
  );
}

function Speech() {
  const s = speech();
  if (!s) return null;
  return (
    <div class="speech chip" role="status" aria-live="polite">
      <Face who={s.who} name={s.name} role={s.role} talking line={s.text} />
      <button data-track="speech-dismiss" class="x" aria-label="Dismiss story dialogue" title="Dismiss. Read again in the journal." onClick={dismissSpeech}>×</button>
      <span class="grow"><b class="gold">{s.name}</b><span class="saved" role="img" aria-label="Saved in your journal" title="Saved in your journal"><Icon k="book" size="s" /></span> {forTouch(s.text)}</span>
    </div>
  );
}
function Welcome() {
  const age = G.t - voyage.startedAt;
  if (age > 4 || age < 0) return null;
  return <div class={'region-title welcome' + (age > 3 ? ' out' : '')}><Wordmark /></div>;
}

// the objective on screen: a lime marker over it when it's in clear view, otherwise an arrow circling
// the boat that points to it, with the distance. Both keep clear of the HUD panels.
const TARGET_COL = '#d3f85a', WAYPOINT_COL = '#fffefc';   // lime for the guide's next step, white for your waypoint, as on the charts
let uiBox: DOMRect | null = null, panels: DOMRect[] = [], prompt: DOMRect | null = null, promptWasUp = false, em = 16, measuredAt = -1e9;
function measure(): DOMRect | null {
  const now = performance.now();
  if (now - measuredAt > 400 || !uiBox) {
    measuredAt = now;
    const root = document.getElementById('ui'), label = root?.querySelector('.prompt-world');
    uiBox = root?.getBoundingClientRect() ?? null;
    em = root ? parseFloat(getComputedStyle(root).fontSize) || 16 : 16;
    panels = root ? [...root.querySelectorAll('.hud-left, .mini, .hints, .chat, .toast, .speech, .save-warning, .gundeck')].map(e => e.getBoundingClientRect()) : [];
    panels.push(...[...document.querySelectorAll('#touch .tbar, #touch .tact')].map(e => e.getBoundingClientRect()));   // touch buttons
    prompt = label?.getBoundingClientRect() ?? null; promptWasUp = !!label?.classList.contains('up');
  }
  return uiBox;
}
const inside = (r: DOMRect, x: number, y: number, pad: number): boolean => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
const covered = (x: number, y: number, pad: number): boolean => panels.some(r => inside(r, x, y, pad)) || (!!prompt && inside(prompt, x, y, pad));
function Marker({ step, force }: { step: Step; force?: boolean }) {
  const p = force ? (G.fish || G.card || G.mode !== 'play' ? null : step.at ?? null) : markerTarget(step), box = p && measure();
  if (!p || !box) return null;
  const toPx = (wx: number, wy: number): [number, number] => {
    const [x, y] = viewPct(wx, wy);
    return [box.left + x / 100 * box.width, box.top + y / 100 * box.height];
  };
  const [tx, ty] = toPx(p.x, p.y), col = force ? WAYPOINT_COL : TARGET_COL;
  const pct = (x: number, y: number) => pin((x - box.left) / box.width * 100, (y - box.top) / box.height * 100);
  if (tx > box.left + 2 * em && tx < box.right - 2 * em && ty > box.top + 3 * em && ty < box.bottom - 2 * em && !covered(tx, ty - 1.6 * em, em)) {
    if (force || goalSign) return null;             // a waypoint in view has its diamond, a harbour its name sign
    return (
      <div key="guide-on" class="pin marker on" aria-hidden="true" style={pct(tx, ty)}>
        <svg viewBox="0 0 16 17.3" width="1.5em" height="1.62em">
          <path d="M2.5 4.3 L13.5 4.3 L8 13.8 Z" fill="#000a" stroke="#000a" stroke-width="1.5" stroke-linejoin="round" />
          <path d="M2.5 3 L13.5 3 L8 12.5 Z" fill={col} stroke="#292345" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
      </div>
    );
  }
  // off screen (or under a panel): an arrow on a ring around the boat, pointing the way, in whole degrees so it is
  // redrawn only when it visibly turns; its shadow is a second arrow just below, so it stays below as the arrow turns
  const [bx, by] = toPx(G.boat.x, G.boat.y), a = Math.atan2(ty - by, tx - bx), turn = `${Math.round(a * 180 / Math.PI)}deg`;
  let R = Math.min(box.width, box.height) * 0.3;
  while (R > 4 * em && covered(bx + Math.cos(a) * R, by + Math.sin(a) * R, 1.5 * em)) R -= em;   // pulled in past a panel
  if (covered(bx + Math.cos(a) * R, by + Math.sin(a) * R, 0.5 * em)) return null;   // nowhere clear: the objective still says which way
  return (
    <div key="guide-off" class="pin marker off" aria-hidden="true" style={pct(bx + Math.cos(a) * R, by + Math.sin(a) * R)}>
      <svg class="shade" viewBox="0 0 16 16" style={{ rotate: turn }}>
        <path d="M14.5 8 L2.5 2.5 L5.5 8 L2.5 13.5 Z" fill="#000a" stroke="#000a" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
      <svg viewBox="0 0 16 16" style={{ rotate: turn }}>
        <path d="M14.5 8 L2.5 2.5 L5.5 8 L2.5 13.5 Z" fill={col} stroke="#292345" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
    </div>
  );
}

// the name of a region as you sail into it, once, like an area title; it waits until you've stayed a few seconds
// so a wiggle along a border doesn't flash it
let region: string | null = null, entering: string | null = null, enterT = 0, titleT = -99, checkT = -1;
let openedFor = -99, openedT = -99;
function RegionTitle() {
  if (G.t - checkT > 0.5) {
    checkT = G.t;
    const here = regionAt(G.boat.x, G.boat.y).id;
    if (region === null) region = here;                          // where you start is never announced
    else if (here === region) entering = null;
    else if (here !== entering) { entering = here; enterT = G.t; }
    else if (G.t - enterT > 3) { region = here; entering = null; titleT = G.t; }
  }
  // new waters: once you're back at the helm (a quest's talk usually comes first), for five seconds
  if (newWaters.at > openedFor && G.mode === 'play') { openedFor = newWaters.at; openedT = G.t; }
  const age = G.t - titleT, opened = G.t - openedT;
  if (opened < 5 && G.mode === 'play') return <div class={'region-title' + (opened > 4 ? ' out' : '')} aria-live="polite">New waters open<small>Check the chart for new routes.</small></div>;
  if (age > 4.5 || !region || G.mode !== 'play') return null;
  const r = regionAt(G.boat.x, G.boat.y);
  return <div class={'region-title' + (age > 3.6 ? ' out' : '')} aria-live="polite">{r.name}<small>{regionAbout(r)}</small></div>;
}

// the line the boat is sailing itself (or, before it sets off, the way to the waypoint) as a trail of dots on the sea,
// rippling toward the end, with a buoy at the waypoint; the route already goes round islands, so the dots never cross land
const DOT_GAP = 13, MAX_DOTS = 80;
function RouteDots() {
  const sailing = coursePath(), path = sailing.length ? sailing : waypointRoute();
  if (!path.length || G.mode !== 'play' || G.fish) return null;
  const dots: JSX.Element[] = [], inView = (x: number, y: number) => x > -2 && x < 102 && y > -2 && y < 102;
  // dots sit at fixed distances back from the end, so they stay put on the water as the boat sails along them
  // (measured from the boat they'd slide every frame); the ones under or behind the bow are left out
  const xs = [G.boat.x, ...path.map(p => p.x)], ys = [G.boat.y, ...path.map(p => p.y)], cum = [0];
  for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
  const total = cum[cum.length - 1];
  const kMax = Math.floor((total - DOT_GAP * 1.5) / DOT_GAP);              // the dot nearest the bow, counted back from the end
  for (let k = kMax, seg = 0; k >= Math.max(0, kMax - MAX_DOTS + 1); k--) {
    const s = total - k * DOT_GAP;
    while (seg < xs.length - 2 && cum[seg + 1] < s) seg++;
    const t = (s - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1), [x, y] = viewPct(xs[seg] + (xs[seg + 1] - xs[seg]) * t, ys[seg] + (ys[seg + 1] - ys[seg]) * t);
    if (inView(x, y)) dots.push(<i key={k} style={{ ...pin(x, y), animationDelay: k * 0.11 + 's' }} />);
  }
  const end = G.waypoint, [ex, ey] = end ? viewPct(end.x, end.y) : [-9, -9];
  return (
    <div class="route" aria-hidden="true">
      {dots}
      {end && inView(ex, ey) && (
        <svg class="buoy" viewBox="0 0 16 24" style={pin(ex, ey)}>
          <path d="M8 1 15 9 8 17 1 9Z" fill="#fffefc" stroke="#292345" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
      )}
    </div>
  );
}

// chat lines over boats: each sailor's latest filtered message (uid 'me' is ours), shown for 6 s, then fading
const CHAT_MS = 6500, CHAT_MAX = 120;
function ChatBubble({ text, at, x, y, mine }: { text: string; at: number; x: number; y: number; mine?: boolean }) {
  const age = Date.now() - at, fade = Math.min(1, Math.max(0, (CHAT_MS - age) / 500));
  return (
    <div class={'bubble say' + (mine ? ' mine' : '')} style={{ ...pin(x, y), opacity: fade }}>
      {text.length > CHAT_MAX ? text.slice(0, CHAT_MAX - 1) + '…' : text}
    </div>
  );
}
// the species of nearby schools as a small fish, no words (spyglass 2), other sailors' name tags and greetings,
// and your own greeting
// a harbour the guide is sending you to (the step points at its pier, not at a school beside it) wears the mark on its
// name sign rather than a pennant on top of the sign, unless a panel hides the sign
let goalSign = false;
const near = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
function signHidden(x: number, y: number): boolean {
  const box = measure();
  return !box || covered(box.left + x / 100 * box.width, box.top + y / 100 * box.height, em);
}
function worldLabels(goal: Point | null): JSX.Element[] {
  const labels: JSX.Element[] = [];
  goalSign = false;
  // the spyglass reaches 120 units: fish fade in over its last 30, and at the view's edges, rather than blinking
  if (G.up.spyglass >= 2 && !G.fish) for (const s of schoolsNear(G.boat.x, G.boat.y, 120)) {
    if (!schoolActive(s) || s.boss) continue;
    const [x, y] = viewPct(s.x, s.y - 6), a = edgeFade(x, y, 4, 96, 30, 92) * Math.min(1, (120 - Math.hypot(s.x - G.boat.x, s.y - G.boat.y)) / 30);
    if (a > 0) labels.push(<div class="label-world bare" key={'f' + s.id} style={{ ...pin(x, y), opacity: 0.7 * a }} title={SPECIES[s.sp].name}><Fish sp={s.sp} size="s" /></div>);
  }
  // harbours name themselves as you come near, and a shipyard says so: from the water one pier looks much like another
  for (const p of poisNear(G.boat.x, G.boat.y, 300)) {   // over the pier's end, clear of the top HUD
    if (p.type !== 'port' || lockedAt(p.x, p.y) || (p.id === G.nearPort?.id && G.prompt?.includes('[E] Dock'))) continue;
    const [x, y] = viewPct(p.dock.x, p.dock.y - 16), a = edgeFade(x, y, 6, 94, 22, 92) * Math.min(1, (260 - Math.hypot(p.dock.x - G.boat.x, p.dock.y - G.boat.y)) / 40);
    const isGoal = !!goal && a > 0.6 && (near(goal, p.end) || near(goal, p.dock)) && !signHidden(x, y);
    goalSign ||= isGoal;
    if (a > 0) labels.push(<div class={'label-world chip port-sign' + (p.shipyard ? ' yard' : '') + (isGoal ? ' goal' : '')} key={'h' + p.id} style={{ ...pin(x, y), opacity: a }}>{p.name}{p.shipyard && <span class="tag">Shipyard</span>}</div>);
  }
  // other sailors: a name tag, plus a speech bubble for a few seconds after they greet or chat (the newer wins)
  const now = Date.now(), fresh = (at: number) => now - at < 4500, said = SET.chat === 'off' ? new Map<string, { text: string; at: number }>() : ONLINE.chat;
  for (const s of ONLINE.sailors) {
    const [x, y] = viewPct(s.x, s.y - 22), a = edgeFade(x, y, 2, 98, 6, 96, 3);
    if (!a) continue;
    labels.push(<div class="label-world chip sailor" key={'n' + s.uid} style={{ ...pin(x, y), opacity: a }}>{s.name}</div>);
    const line = said.get(s.uid), talking = line && now - line.at < CHAT_MS && (s.emote == null || line.at > s.emoteAt);
    if (talking) labels.push(<ChatBubble key={'c' + s.uid} text={line.text} at={line.at} x={x} y={y - 6.5} />);
    else if (s.emote != null && fresh(s.emoteAt)) {
      labels.push(<div class="bubble" key={'b' + s.uid} style={pin(x, y - 5)}>{EMOTES[s.emote]}</div>);
    }
  }
  // pirate ships: once she's shown her colours, her name and her condition as a lookout calls it (a ship shadowing you
  // under no colours is just a sail)
  const aim = cannonTarget();
  for (const p of PIRATES.ships) {
    const near = Math.hypot(p.x - G.boat.x, p.y - G.boat.y) < 320;
    if (flagOf(p) < 0 && p.role !== 'fireship') continue;                // a sail under no colours is just a sail (a fire ship is plain to see)
    if (!(p === aim || p.mood === 'surrender' || (p.mood === 'hail' && p.parley > 0) || ((p.mood === 'engage' || p.mood === 'chase' || p.mood === 'flee') && near))) continue;
    const [x, y] = viewPct(p.x, p.y - lengthOf(p) * 0.8 - 8), a = edgeFade(x, y, 2, 98, 6, 96, 3);
    if (!a) continue;
    labels.push(
      <div class={'label-world chip pirate' + (p.mood === 'surrender' ? ' yield' : '') + (p === aim ? ' aimed' : '')} key={'p' + p.id} style={{ ...pin(x, y), opacity: a }}>
        {p.role === 'fireship' ? 'Fire ship' : p.name}{p.role !== 'fireship' && <span class="pclass">{KINDS[p.kind].name}</span>}{pirateStatus(p) && <span class="pstatus">{pirateStatus(p)}</span>}
      </div>,
    );
  }
  const mine = said.get('me'), [mx, my] = viewPct(G.boat.x, G.boat.y - 24);
  const emoteAt = G.myEmote ? now - (G.t - G.myEmote.t) * 1000 : -Infinity;   // game time to wall-clock time
  if (mine && now - mine.at < CHAT_MS && mine.at > emoteAt) {
    labels.push(<ChatBubble key="me-chat" text={mine.text} at={mine.at} x={mx} y={my} mine />);
  } else if (G.myEmote && G.t - G.myEmote.t < 4.5) {
    labels.push(<div class="bubble mine" key="me" style={pin(mx, my)}>{EMOTES[G.myEmote.i]}</div>);
  }
  return labels;
}

// Just one verb: once a school is in reach, the cast key under the boat; resting about 6 s
// anywhere else, the steering key. The arrow round the boat already points at the school.
let movedAt = -1;
function FirstHint() {
  const b = G.boat;
  if (movedAt < 0 || Math.hypot(b.vx, b.vy) > 3) movedAt = G.t;
  if (G.fish || G.card || G.mode !== 'play') return null;
  const cast = !!G.prompt?.includes('[SPACE]');
  if (!cast && G.t - movedAt < 6) return null;
  const [x, y] = viewPct(b.x, b.y);
  return (
    <div class="prompt-world first-hint" style={pin(x, y)}>
      {cast ? <><Icon k="float" size="s" />Cast<Key k=" " pad="A" /></> : <>Row<Key k="ArrowUp" pad="LS" /></>}
    </div>
  );
}
function hasBait(): boolean {
  for (const k in G.bait) if (G.bait[k as keyof typeof G.bait] > 0) return true;
  return false;
}
// the label goes above the boat while a panel (a story line, the touch buttons, a notice) covers the spot under it,
// so the two never sit on each other; its size and gap below the boat come from how it last drew
let belowGap = 0;
function promptUp(x: number, y: number): boolean {
  const box = measure();
  if (!box) return false;
  const px = box.left + x / 100 * box.width, py = box.top + y / 100 * box.height;
  if (prompt && !promptWasUp) belowGap = prompt.top - py;
  const w = prompt?.width ?? 16 * em, h = prompt?.height ?? 2.75 * em, top = py + (belowGap || Math.min(innerHeight * 0.12, 108));
  return panels.some(r => px - w / 2 < r.right && px + w / 2 > r.left && top < r.bottom && top + h > r.top);
}
// what you can do right here (cast, dock, salvage) as a small label under the boat instead of a panel; the
// fishing prompts stay at the bottom, where a warning has to be loud
function BoatPrompt() {
  if (!G.stats.caught && !G.nearEncounter && !G.nearPort && !G.nearWreck && !G.nearTreasure && !threat() && !hailer()) return <FirstHint />;
  if (!G.prompt || G.fish || G.card || G.mode !== 'play') return null;
  const [x, y] = viewPct(G.boat.x, G.boat.y);
  const battle = hailer() || threat();
  // by a school, the bait on the hook and the chum aboard with their keys, once there is any (touch has its own bait buttons)
  const baited = G.nearSchool && !battle && hasBait();
  return <div class={'prompt-world' + (battle ? ' battle' : '') + (promptUp(x, y) ? ' up' : '')} style={pin(x, y)}>
    {battle && <Icon k="warn" size="s" />}{keyed(G.prompt)}{baited && <BaitTag />}
  </div>;
}
