import { useLayoutEffect, useRef } from 'preact/hooks';
import { clamp, dirTo, money } from '../config';
import { G, logged, cap, boatDef, equipment, fishValue, speedMul, deckLvl, deckBoat, gearLvl, smallFry, releaseSmallFry, toggleHelper, SMALL_FRY, buyFishChart, fishChartPrice, chartable } from '../game';
import { track } from '../analytics';
import { isRunningNow } from '../tides';
import { SPECIES, UPGRADES, PAINTS, SUPPLIES, fmtKg } from '../econ';
import { homePort, heightAt } from '../world';
import { regionAt } from '../biome';
import { opensAfter, regionAbout, regionInfo } from '../game/regions';
import { livesAt, VARIANTS, type VariantId } from '../species';
import { setWaypoint, clearWaypoint, sailToWaypoint, waypointMetres } from '../waypoint';
import { openIsland } from './island';
import { NET } from '../net';
import { QUESTS, CHAPTERS, PEOPLE, currentQuest, questProgress, story } from '../story';
import { guide, stepLine } from '../game/guide';
import { SET } from '../prefs';
import { openChart, closeChart } from '../game/chart';
import { chartPerks } from '../game/rules';
import { GRADES, grade } from '../game/mastery';
import { Stories } from './stories';
import { Face } from './faces';
import { ADMIN, teleport } from './admin';
import type { Mode, UpgradeKey } from '../types';
import { drawChart, compassRose, zoneKnown, chartAt, drawn, onObjectiveMark, type Legend } from './chart';
import { Canvas, Cell, Fish, Heading, Hint, HullStat, Icon, Key, Pips, Stat, keyed, forTouch, type DrawFn } from './parts';
import { BoatPortrait } from './boats';
import type { ComponentChildren } from 'preact';

// ---------- chart ----------
// Drag (or the arrow keys) to look around, Z or the buttons to zoom. Hovering says what a spot is and what a click
// does there: islands open their card, the waypoint clears, anywhere else gets the waypoint (snapped onto a port's
// dock or a wreck). On touch the tip shows for a moment after each tap.
let drag: [number, number] | null = null, moved = 0;
let tip: { x: number; y: number; cx: number; cy: number; w: number; h: number; until: number } | null = null;   // pointer in wrap and canvas CSS px
const LEGEND: [Legend, ComponentChildren][] = [
  ['you', <><i class="lg you" />You</>], ['target', <><i class="lg target" />Next step</>], ['waypoint', <><i class="wp-glyph" />Your waypoint</>],
  ['port', <><i class="lg port" />Port</>], ['shipyard', <><i class="lg yard" />Shipyard</>], ['light', <><i class="lg light" />Lighthouse</>], ['wreck', <><i class="lg wreck" />Wreck</>], ['cove', <><i class="lg cove" />Pirate cove</>], ['pirate', <><i class="lg pirate" />Pirate ship</>],
  ['treasure', <><i class="lg treasure" />Treasure</>], ['escaped', <><i class="lg escaped" />Got away</>], ['frenzy', <><Icon k="star" size="s" />Feeding frenzy</>], ['school', <><i class="lg school" />Fish</>],
  ['sailor', <><i class="lg sailor" />Sailors</>], ['owned', <><i class="lg owned" />Claimed island</>], ['island', <><i class="lg island" />Island for sale</>], ['uncharted', <><i class="lg unknown" />Uncharted</>],
];
function pointAt(e: PointerEvent): void {
  const until = e.pointerType === 'mouse' ? Infinity : performance.now() + 2500, c = (e.currentTarget as HTMLElement).getBoundingClientRect(), w = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
  tip = { x: e.clientX - w.left, y: e.clientY - w.top, cx: e.clientX - c.left, cy: e.clientY - c.top, w: c.width, h: c.height, until };
}
export function Chart() {
  const wrap = useRef<HTMLDivElement>(null);
  const cover = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    const card = wrap.current!.querySelector('.region-card')!;
    const ro = new ResizeObserver(() => { cover.current = card.getBoundingClientRect(); });
    ro.observe(card); ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);
  const m = G.map, base = m.zoom === 1 ? 2.2 : 4.6;           // world units per CSS pixel
  const step = guide(), on = SET.guide, target = on ? step.at ?? null : null;
  const draw: DrawFn = (ctx, w, h, dpr) => {
    // the region card, in canvas pixels, so region names don't sit under it
    const card = cover.current;
    const avoid = card && card.width ? { x0: (card.left) * dpr, y0: (card.top) * dpr, x1: (card.right) * dpr, y1: (card.bottom) * dpr } : null;
    drawChart(ctx, w, h, G.boat.x + m.x, G.boat.y + m.y, base / dpr, { dpr, labels: true, grid: true, budget: 10, sextant: G.up.sextant, target, waypoint: G.waypoint, islands: true, zone: m.zoneSp, avoid });
    compassRose(ctx, w - 34 * dpr, 42 * dpr, 20 * dpr);
  };
  if (tip && performance.now() > tip.until) tip = null;
  // what's under the pointer, worked out again on a click since a tap has no hover before it
  const pick = () => {
    if (!tip) return null;
    const at = { x: G.boat.x + m.x + (tip.cx - tip.w / 2) * base, y: G.boat.y + m.y + (tip.cy - tip.h / 2) * base };
    // the objective's triangle stands above its spot, so a click on the triangle picks the objective too
    const mark = target && onObjectiveMark((at.x - target.x) / base, (at.y - target.y) / base);
    const p = mark ? target : at;
    return { at, spot: chartAt(p.x, p.y, 12 * base, target && { at: target, text: stepLine(step) }) };
  };
  const hover = pick(), spot = hover?.spot;
  const click = (): void => {
    const { at, spot } = pick() ?? {};
    if (!spot || !at) return;
    if (ADMIN.clickTeleport) { ADMIN.clickTeleport = false; teleport(at.x, at.y); return; }   // the admin panel's click-to-teleport
    if (spot.island) openIsland(spot.island, 'map');
    else if (spot.clear) clearWaypoint();
    else if (!spot.none) { const to = spot.snap && heightAt(spot.snap.x, spot.snap.y) < -0.05 ? spot.snap : at; setWaypoint(to.x, to.y); }
  };
  const hp = homePort(), flip = tip && tip.x > tip.w * 0.62;
  return (
    <div class="screen paper doc chart-screen">
      <header class="head">
        <Heading icon="sextant">Sea chart</Heading>
        <div class="legend chip">{LEGEND.filter(([k]) => drawn.has(k)).map(([k, el]) => <span key={k}>{el}</span>)}</div>
      </header>
      <div class="chartwrap" ref={wrap}>
        <div class="chart-chips">
          {G.waypoint && <ChartWaypoint />}
          {m.zoneSp != null && <ZoneChip sp={m.zoneSp} />}
        </div>
        <Canvas
          draw={draw}
          style={{ cursor: drag && moved > 6 ? 'grabbing' : spot?.island || spot?.clear ? 'pointer' : 'crosshair' }}
          onPointerDown={e => { if (e.button !== 0) return; drag = [e.clientX, e.clientY]; moved = 0; e.currentTarget.setPointerCapture(e.pointerId); pointAt(e); }}
          onPointerMove={e => {
            if (e.pointerType === 'mouse' || drag) pointAt(e);
            if (!drag) return;
            m.x -= (e.clientX - drag[0]) * base;
            m.y -= (e.clientY - drag[1]) * base;
            moved += Math.hypot(e.clientX - drag[0], e.clientY - drag[1]);
            drag = [e.clientX, e.clientY];
          }}
          onPointerUp={() => { if (drag && moved < 6) click(); drag = null; }}
          onPointerLeave={e => { if (e.pointerType === 'mouse') tip = null; }}
          onContextMenu={e => { e.preventDefault(); clearWaypoint(); }}
          onWheel={e => { m.zoom = e.deltaY > 0 ? 2 : 1; }}
        />
        {spot && tip && !(drag && moved > 6) && (
          <div class="chart-tip chip" style={{ left: tip.x + (flip ? -14 : 14) + 'px', top: tip.y + (tip.y > tip.h * .6 ? -14 : 14) + 'px', transform: `translate(${flip ? '-100%' : '0'}, ${tip.y > tip.h * .6 ? '-100%' : '0'})` }}>
            <b>{spot.title}</b>{spot.sub && <span class="muted">{spot.sub}</span>}{spot.act && <span class="gold">{spot.act}</span>}
          </div>
        )}
        <RegionCard at={hover?.at ?? G.boat} />
        <div class="chart-ctl">
          {(m.x || m.y) ? <button data-track="chart-recentre" class="btn small-btn" onClick={() => { m.x = m.y = 0; }}>Recentre</button> : null}
          <button data-track="chart-zoom-in" class="btn small-btn" aria-label="Zoom in" disabled={m.zoom === 1} onClick={() => { m.zoom = 1; }}>+</button>
          <button data-track="chart-zoom-out" class="btn small-btn" aria-label="Zoom out" disabled={m.zoom === 2} onClick={() => { m.zoom = 2; }}>−</button>
        </div>
      </div>
      <footer class="foot">
        <span>{on ? <><span class="gold">Next:</span> {stepLine(step)}</> : `${hp.name} is ${Math.round(Math.hypot(G.boat.x - hp.x, G.boat.y - hp.y) / 10)} m away`}</span>
        <span class="hints-inline"><span class="hint">Drag to pan</span><Hint k="z">Zoom</Hint><Hint k="c">Recentre</Hint></span>
        <button data-track="chart-close" class="btn small-btn" onClick={closeChart}>{m.back === 'journal' ? 'Back to journal' : m.back === 'log' ? 'Back to logbook' : 'Close chart'}<Key k="m" pad="Y" /></button>
      </footer>
    </div>
  );
}
/** The waypoint on the chart: how far and which way, Sail there (the autopilot takes the route), and clear. */
function ChartWaypoint() {
  const w = G.waypoint!;
  return (
    <div class="chip waypoint">
      <i class="wp-glyph" /><span>Waypoint</span><span class="gold">{waypointMetres()} m</span><span class="muted">{dirTo(G.boat.x, G.boat.y, w.x, w.y)}</span>
      <button data-track="chart-waypoint-sail" class="go" onClick={() => { sailToWaypoint(); G.mode = 'play'; }}>Sail there</button>
      <button data-track="chart-waypoint-clear" class="x" aria-label="Clear waypoint" onClick={clearWaypoint}>×</button>
    </div>
  );
}

// the species the chart is showing the waters of
function ZoneChip({ sp }: { sp: number }) {
  const e = G.log[SPECIES[sp].id], home = nearestHome(sp);
  return (
    <div class="chip zone-on"><Fish sp={sp} size="s" /><span>{e ? SPECIES[sp].name : 'Unknown fish'}{zoneKnown(sp) ? ': gold water is where it lives' : ''}{e?.at?.length ? ', pins are where you caught it' : ''}</span>
      {home && <button class="btn small-btn" onClick={() => setWaypoint(home.x, home.y)}>Mark nearest</button>}
      <button class="x" aria-label="Stop showing this fish" onClick={() => { G.map.zoneSp = null; }}>×</button></div>
  );
}

// ---------- fish charts ----------
/** Where to centre the chart for a species: your nearest catch spot, else the nearest water it lives in (searched outward). */
let homeKey = '', homeAt: { x: number; y: number } | null = null;   // the search below is too slow to repeat every frame
function nearestHome(sp: number): { x: number; y: number } | null {
  const b = G.boat, spots = G.log[SPECIES[sp].id]?.at ?? [];
  const key = `${sp}:${Math.round(b.x / 100)},${Math.round(b.y / 100)}:${spots.join(';')}:${zoneKnown(sp)}`;
  if (key === homeKey) return homeAt;
  homeKey = key;
  return homeAt = findHome(sp, spots);
}
function findHome(sp: number, spots: [number, number][]): { x: number; y: number } | null {
  const b = G.boat;
  if (spots.length) { const [x, y] = spots.reduce((a, s) => Math.hypot(s[0] - b.x, s[1] - b.y) < Math.hypot(a[0] - b.x, a[1] - b.y) ? s : a); return { x, y }; }
  if (!zoneKnown(sp) || SPECIES[sp].special) return null;
  for (let r = 150; r <= 6000; r += 150) for (let k = 0, n = Math.ceil(r / 40); k < n; k++) {
    const a = k / n * Math.PI * 2, x = b.x + Math.cos(a) * r, y = b.y + Math.sin(a) * r, h = heightAt(x, y);
    if (h < -0.07 && livesAt(sp, x, y, h)) return { x, y };
  }
  return null;
}
/** Open the sea chart on a species: its waters (if known), your catch spots, centred on the nearest of them. */
function showOnChart(sp: number): void {
  openChart(nearestHome(sp) ?? G.boat, 'log');
  G.map.zoneSp = sp; G.map.zoom = 2;
  track('fish_chart_opened', { species: SPECIES[sp].id, how: 'logbook' });
}
function FishChartRow({ sp }: { sp: number }) {
  const s = SPECIES[sp], e = G.log[s.id], known = zoneKnown(sp), price = fishChartPrice(sp), spots = e?.at?.length ?? 0;
  return (
    <div class="fish-chart">
      {(e || known) && <button data-track="fish-show-on-chart" class="btn primary small-btn" onClick={() => showOnChart(sp)}><Icon k="map" size="s" />Show on chart</button>}
      {chartable(sp) && !known && <button data-track="fish-chart-buy" class="btn small-btn" disabled={G.coins < price} onClick={() => buyFishChart(sp)}>Buy chart · {money(price)}</button>}
      <span class="muted small">{s.legend ? 'Legends are on no chart. Follow the stories.'
        : known ? `Its waters are on your chart${spots ? `, with ${spots} spot${spots === 1 ? '' : 's'} where you caught it` : ''}.`
        : e ? `Catch ${5 - e.n} more to learn where it lives, or buy its chart.`
        : 'Buy a chart to find its waters.'}</span>
    </div>
  );
}
// ---------- logbook ----------
const WHEN: Record<string, string> = { any: 'Any time', day: 'By day', night: 'At night', twilight: 'At dusk or dawn' };
const WX_TXT: Record<string, string> = { any: '', rain: ', in rain', storm: ', in storms' };
const FIGHTS: Record<string, string> = {
  steady: 'Pulls steadily', darter: 'Darts off suddenly', generic: 'Pulls hard in bursts', jumper: 'Stop reeling when it jumps', erratic: 'Pulls in random directions', boss: 'Fights in three rounds',
};
const Close = ({ k, pad }: { k: string; pad: string }) => (
  <button class="btn" onClick={() => G.pressed.add('Escape')}>Close<Key k={k} pad={pad} /></button>
);

// Store pane positions only across a chart excursion, never across a new voyage.
let bookPosition: { name: 'log' | 'journal'; offsets: number[]; open: boolean[] } | null = null;
/** The saved page lasts while the chart, or an island card opened over it, is up; reaching any other screen (Sail
 *  there, the sea, a new voyage) ends the excursion and forgets it. */
export function endReadingExcursion(mode: Mode): void {
  if (bookPosition && mode !== bookPosition.name && mode !== 'map' && mode !== 'island') bookPosition = null;
}
function useReadingPosition(name: 'log' | 'journal') {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current!;
    const panes = () => [...node.querySelectorAll<HTMLElement>('.page, .journal-list, .detail')];
    const groups = () => [...node.querySelectorAll('details')];
    const saved = bookPosition;
    bookPosition = null;
    if (saved?.name === name) {
      groups().forEach((group, i) => { group.open = saved.open[i] ?? group.open; });
      panes().forEach((pane, i) => { pane.scrollTop = saved.offsets[i] ?? 0; });
    }
    return () => {
      if (G.mode === 'map' && G.map.back === name) {
        bookPosition = { name, offsets: panes().map(el => el.scrollTop), open: groups().map(el => el.open) };
      }
    };
  }, [name]);
  return root;
}

export function Logbook() {
  const root = useReadingPosition('log');
  const sel = clamp(G.logSel || 0, 0, SPECIES.length - 1), s = SPECIES[sel], e = G.log[s.id], world = NET.records[s.id];
  return (
    <div class="screen doc album" ref={root}>
      <header class="head">
        <Heading icon="book">Logbook</Heading>
        <span class="chip"><Icon k="book" size="s" />{logged()} of {SPECIES.length} species</span>
        <Close k="l" pad="LB" />
      </header>
      <div class="journal panel">
        <div class="page">
          <div class="row wrap"><h2 class="title">Fish &amp; creatures</h2><span class="muted small">{G.stats.caught} caught · {G.stats.trophies} trophies · {money(G.earned)} earned</span></div>
          {!logged() && <p class="muted small">Cast in the ripples to log your first fish.</p>}
          <div class="lgrid">{SPECIES.map((sp, i) => (
            <Cell cls="lcell" sel={i === sel} onClick={() => { G.logSel = i; }}>
              <Fish sp={i} size="l" cls={G.log[sp.id] ? '' : 'sil'} />{G.log[sp.id]?.trophy && <Icon k="star" size="s" cls="corner" />}
              {isRunningNow(sp.id) && <span class="running-dot" title="Running this week" />}
            </Cell>
          ))}</div>
        </div>
        <div class="page subject" key={sel}>
          <div class="hero"><Fish sp={sel} cls={'huge' + (e ? '' : ' sil')} /></div>
          <div class="row wrap"><h2>{e ? s.name : 'Unknown species'}</h2>
            {e && <span class="chip"><Icon k="star" size="s" />{e.n} caught</span>}
          </div>
          {e && <dl class="grade-line"><dt>Mastery</dt><dd><Mastery n={e.n} /></dd></dl>}
          <div class="center-t">{isRunningNow(s.id) && <span class="stamp good" title="Sells for a quarter more this week, and has its own weekly board">Running this week</span>}{s.legend && <span class="stamp gold">Legend</span>}{e?.trophy && <span class="stamp bad">Trophy caught</span>}</div>
          <dl class="facts">
            <dt>Where</dt><dd>{s.where}</dd>
            <dt>When</dt><dd>{WHEN[s.time]}{WX_TXT[s.weather]}</dd>
            <dt>Rod</dt><dd class={s.rod > G.up.rod ? 'bad' : 'good'}>Level {s.rod + 1}{s.rod > G.up.rod ? '. Yours is too weak' : ''}</dd>
            {s.deck > 0 && <><dt>Boat</dt><dd class={s.deck > deckLvl() ? 'bad' : 'good'}>{deckBoat(sel).name}{s.deck < 2 ? ' or larger' : ''}{s.deck > deckLvl() ? '. Yours is too small' : ''}</dd></>}
            <dt>Worth</dt><dd class="gold">About {money(s.base)}</dd>
            <dt>Behaviour</dt><dd>{FIGHTS[s.fight]}</dd>
            {e && <><dt>Your best</dt><dd>{fmtKg(e.best)}</dd></>}
            {world && <><dt>World record</dt><dd class="gold">{fmtKg(world.kg)} by {world.name}</dd></>}
          </dl>
          {e && !s.legend && <Variants sp={sel} got={e.vars ?? []} />}
          <FishChartRow sp={sel} />
        </div>
      </div>
      <footer class="foot">
        <span class="hints-inline"><Hint k="ArrowLeft" k2="ArrowRight" pad="D-pad">Browse species</Hint></span>
      </footer>
    </div>
  );
}

// ---------- ship + hold ----------
/**
 * The region under the pointer (else the one you're in): its name and what it's like, whether it's open, how much of it
 * you've seen and charted, and its fish, the ones you've logged in colour and the rest as silhouettes.
 */
function RegionCard({ at }: { at: { x: number; y: number } }) {
  const r = regionAt(at.x, at.y), shut = opensAfter(r), info = regionInfo(r), here = regionAt(G.boat.x, G.boat.y).id === r.id;
  const logged = info.fish.filter(f => f.logged).length;
  return (
    <div class={'region-card chip' + (shut ? ' shut' : '')}>
      <div class="rc-head"><b>{r.name}</b><span class={'rc-tag' + (shut ? ' shut' : '')}>{shut ? 'Closed' : here ? 'You are here' : 'Open'}</span></div>
      <div class="muted">{shut ?? regionAbout(r)}</div>
      {!shut && <div class="rc-stats"><span>Seen <b>{info.seenPct}%</b></span><span>Charted <b>{info.charted}/{info.places}</b></span><span>Fish <b>{logged}/{info.fish.length}</b></span></div>}
      <div class="rc-fish">{info.fish.slice(0, 12).map(f => <span title={f.logged ? SPECIES[f.sp].name : 'Not logged yet'}><Fish sp={f.sp} size="s" cls={f.logged ? '' : 'sil'} /></span>)}{info.fish.length > 12 && <span class="muted">+{info.fish.length - 12}</span>}</div>
    </div>
  );
}
/** What charting the coast has earned so far, and what the next lighthouse or landmark adds. */
function ChartedPerks() {
  const { speed, hold } = chartPerks(), places = Math.max(0, G.found.size - 1), lights = [...G.found].filter(id => id.startsWith('light:')).length;
  const next = speed < 0.12 ? 'each new place adds 1% speed' : hold < 3 ? `${4 - lights % 4} more lighthouse${4 - lights % 4 === 1 ? '' : 's'} for another hold slot` : 'every perk earned';
  return (
    <span class="perks chip" title="Charting the coast makes you faster, and every 4 lighthouses add a slot to your hold">
      <Icon k="map" size="s" /><span>{places} {places === 1 ? 'place' : 'places'} charted: <span class="gold">+{Math.round(speed * 100)}% speed{hold ? `, +${hold} hold` : ''}</span> <span class="muted">({next})</span></span>
    </span>
  );
}
/** How many you've caught, its mastery grade (Bronze 5, Silver 25, Gold 100), and how many to the next. */
function Mastery({ n }: { n: number }) {
  const g = grade(n), next = GRADES[g];
  return <>{g > 0 && <span class={'stamp grade g' + g}>{GRADES[g - 1].name}</span>}{next && <span class="muted small">{next.at - n} more for {next.name}</span>}</>;
}
/** Every variant a species can come in: the ones you've caught by name, the rest as silhouettes to look for. */
function Variants({ sp, got }: { sp: number; got: readonly string[] }) {
  return (
    <div class="variants"><span class="caps">Variants {got.length}/{VARIANT_IDS.length}</span>
      {VARIANT_IDS.map(v => { const has = got.includes(v); return <span class={'var' + (has ? ' got' : '')} title={has ? VARIANTS[v].name : 'Not caught yet'}><Fish sp={sp} size="s" cls={has ? '' : 'sil'} />{has ? VARIANTS[v].name : '?'}</span>; })}
    </div>
  );
}
const VARIANT_IDS = Object.keys(VARIANTS) as VariantId[];
/** A non-interactive list row: icon, name over a line of detail, then whatever goes on the right. */
const Item = ({ k, face, name, sub, cls = '', children }: { k: string; face?: { name: string; role: string }; name: string; sub: string; cls?: string; children?: ComponentChildren }) =>
  <div class={'item static' + cls}>{face ? <Face name={face.name} role={face.role} size="s" /> : <Icon k={k} />}<div class="grow"><div>{name}</div><div class="sub">{keyed(sub)}</div></div>{children}</div>;
// a golden fish (always a trophy too) gets a small gold coin badge in place of the trophy star
const GOLD_DOT = { display: 'inline-block', width: '0.75em', height: '0.75em', borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, #fff6d6, #f0cf6a 45%, #b0832a)', boxShadow: '0 0 0 0.1em #1b2a33', verticalAlign: 'middle' } as const;
const BAITS = ['shrimp', 'glow', 'chum'] as const;
export function Ship() {
  const bd = boatDef(), cp = cap(), sel = G.hold[G.shipSel];
  let tot = 0, kg = 0;
  for (const f of G.hold) { tot += fishValue(f); kg += f.kg; }
  // species index -> fish wanted by active contracts
  const need = new Map<number, number>();
  for (const c of G.active) need.set(c.sp, (need.get(c.sp) || 0) + c.n);
  const fitted = (Object.keys(UPGRADES) as UpgradeKey[]).filter(k => G.up[k] > 0);
  // helpers you own (or your boat carries) can be switched off without selling them
  const helpers = ([['deckhand', 'Deckhand', 'Sometimes lands a second, smaller fish from the same school'], ['net', 'Drift net', 'Catches small fish while you drift slowly over them'], ['pots', 'Crab pots', 'Haul a crab into your hold now and then']] as const).filter(([k]) => gearLvl(k) > 0);
  const fry = smallFry().length;
  return (
    <div class="screen doc ship">
      <header class="head">
        <Heading icon="ship">{bd.name}</Heading>
        <div class="chip"><Icon k="hold" size="s" />{money(tot)} · {fmtKg(kg)}</div>
        <Close k="Tab" pad="B" />
      </header>
      <div class="body panel">
        <div class="col side">
          <BoatPortrait id={bd.id} fit={equipment()} />
          <div class="sub">{PAINTS.find(p => p.id === G.paint)?.name} paint. {keyed(bd.what)}.</div>
          <Stat label="Speed" k={speedMul() / 3.1}>{Math.round(speedMul() * 100)}%</Stat>
          <HullStat />
          <Stat label="Hold" k={G.hold.length / cp} tone="gold">{G.hold.length}/{cp}</Stat>
          <div class="row wrap">
            {BAITS.map(k => <span class="row" title={SUPPLIES[k].name}><Icon k={k} size="s" />{G.bait[k] || 0}</span>)}
            <span class="row" title="Treasure maps"><Icon k="map" size="s" />{G.maps.length}</span>
          </div>
          {G.pet && <div class="well pad row"><span class="cat-dot" />Ship's cat: <span class="gold">{G.pet.name}</span><span class="grow" /><Hint k="p">Pet</Hint></div>}
        </div>
        <div class="col">
          <div class="list-head caps">Fish in the hold · {G.hold.length}/{cp}</div>
          {G.hold.length > 0 && <div class="hold-grid">{Array.from({ length: cp }, (_, i) => {
            const f = G.hold[i];
            if (!f) return <div class="fcard empty" />;
            return (
              <Cell cls="fcard" sel={i === G.shipSel} onClick={() => { G.shipSel = i; }}>
                <Fish sp={f.sp} size="l" /><div><div>{fmtKg(f.kg)}</div><div class="gold">{money(fishValue(f))}</div></div>
                <span class="badges">{f.gold ? <i style={GOLD_DOT} title="Golden" /> : f.trophy && <Icon k="star" size="s" />}{need.get(f.sp) && <Icon k="map" size="s" />}</span>
              </Cell>
            );
          })}</div>}
          <div class="well pad row wrap">{sel
            ? <>
              <Fish sp={sel.sp} size="s" /><span class="gold">{SPECIES[sel.sp].name}</span>
              <span>{fmtKg(sel.kg)}{sel.gold ? ', golden' : ''}{sel.trophy ? ', trophy' : ''}{need.get(sel.sp) ? ', wanted for a contract' : ''}</span><span class="grow" />
              <button data-track="release-fish" class="btn" onClick={() => { G.pressed.add('x'); }}>Release<Key k="x" /></button>
            </>
            : <><Icon k="hold" size="l" /><span class="grow">Hold empty. <span class="muted">Cast in the ripples to fill it.</span></span></>}</div>
          {fry > 0 && <div class="well pad row"><span class="grow">{fry} small fish worth under {money(SMALL_FRY)} each. Contract and harbour fish stay aboard.</span>
            <button data-track="release-small" class="btn" onClick={releaseSmallFry}>Release small fish</button></div>}
          <div class="list-head caps">Upgrades</div>
          {fitted.map(k => <Item k={k} name={UPGRADES[k].name(bd)} sub={UPGRADES[k].lv[G.up[k] - 1]}><Pips n={G.up[k]} of={UPGRADES[k].costs.length} /></Item>)}
          {!fitted.length && <p class="muted">Visit Upgrades at any port to fit new gear.</p>}
          {helpers.length > 0 && <>
            <div class="list-head caps">Helpers</div>
            {helpers.map(([k, name, what]) => (
              <Item cls=" helper" k={k} name={name} sub={what}>
                <button data-track={`helper-${k}`} class={'btn small-btn' + (G.gearOff[k] ? '' : ' on')} aria-pressed={!G.gearOff[k]} onClick={() => toggleHelper(k)}>{G.gearOff[k] ? 'Off' : 'On'}</button>
              </Item>
            ))}
          </>}
        </div>
      </div>
      <footer class="foot">
        <span class="hints-inline">{sel && <><Hint k="ArrowLeft" k2="ArrowRight" pad="D-pad">Choose fish</Hint><Hint k="x">Release</Hint></>}</span>
      </footer>
    </div>
  );
}

// ---------- journal ----------
function JournalNextStep() {
  const step = guide();
  const show = () => {
    const target = guide().at;
    if (G.mode === 'journal' && target) openChart(target, 'journal');
  };
  return <section class="journal-next" aria-label="Next step">
    <div class="caps small">Next step</div><p>{stepLine(step)}</p>
    {step.at && <button data-track="journal-show-on-chart" class="btn primary small-btn" onClick={show}>Show on chart</button>}
  </section>;
}

export function Journal() {
  const root = useReadingPosition('journal');
  const st = story(), cur = currentQuest(), pr = cur && questProgress(cur);
  return (
    <div class="screen doc diary" ref={root}>
      <header class="head"><Heading icon="book">Journal</Heading><span class="chip"> {Math.min(st.i, QUESTS.length)} of {QUESTS.length} quests</span><ChartedPerks /></header>
      <div class="body panel">
        <div class="col journal-list">
          {cur && <div>
            <div class="list-head caps">Chapter {cur.ch + 1}: {CHAPTERS[cur.ch]}</div>
            <Item cls=" sel" k={cur.by} face={PEOPLE[cur.by]} name={cur.title} sub={cur.goal}>
              {pr && <span class="num">{pr.have}/{pr.want}</span>}
            </Item>
          </div>}
          {!cur && <><p class="gold">The story is complete. Nell is home.</p><JournalNextStep /></>}
          <Stories />
          {st.i > 0 && <details class="story-dialogue main-story-history"><summary>Main story so far</summary>
            {QUESTS.slice(0, st.i).map(q => <div key={q.id}><h3>{q.title}</h3>
              {[...q.intro, ...q.outro].map(([by, line], i) => <p key={i}><b>{PEOPLE[by].name}:</b> {forTouch(line)}</p>)}
            </div>)}
          </details>}
        </div>
        {cur && (
          <aside class="detail paper">
            <h2>{cur.title}</h2>
            <JournalNextStep />
            <div class="row"><Face who={cur.by} name={PEOPLE[cur.by].name} role={PEOPLE[cur.by].role} size="s" /><span class="muted small">{PEOPLE[cur.by].name}, {PEOPLE[cur.by].role}</span></div>
            {cur.intro.map(([, line]) => <p>{forTouch(line)}</p>)}
            {cur.hint && <p class="muted">{keyed(cur.hint)}</p>}
          </aside>
        )}
      </div>
      <footer class="foot"><span class="muted small">Explore at your own pace. Your stories stay here.</span><button data-track="journal-close" class="btn small-btn" onClick={() => { G.mode = G.journalBack; }}>Close journal <Key k="j" /></button></footer>
    </div>
  );
}
