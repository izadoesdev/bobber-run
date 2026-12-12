// DOM UI (Preact), rendered from the live game state; Preact diffs the changes. While sailing it renders every
// frame (labels pinned to the moving world must keep up with the sea); on other screens only after input, a change
// of screen, or 15 times a second for small animations, since restyling the UI every frame was most of the CPU.
import '../../styles/menus.css';
import '../../styles/screens.css';
import '../../styles/hud.css';
import '../../styles/chat.css'; // Also styles the title, logbook and leaderboard.
import { deferred } from './deferred';
import { NET } from '../net';
import { Leaderboard } from './leaders';
import { IslandDialog } from './island';
import { SailorCard } from './sailorcard';
import { render } from 'preact';
import { G } from '../game';
import { SPECIES } from '../econ';
import { fishIcon } from './icons';
import { Hud, Toasts } from './hud';
import { Combat } from './combat';
import { AdminChip, AdminPanel } from './admin';
import { Cheats, Controls, EmotePick, Finale, Online, Pause, SaveWarning, Settings, Sunk, Talk, Title } from './menus';

const Port = deferred(() => import('./port').then(m => m.Port));
const EncounterDialog = deferred(() => import('./encounter').then(m => m.EncounterDialog));
// Fetch the reading screens together. Until the first visit there is no page to restore.
let books: typeof import('./screens') | undefined;
const loadBooks = async () => books ??= await import('./screens');
const Chart = deferred(async () => (await loadBooks()).Chart);
const Journal = deferred(async () => (await loadBooks()).Journal);
const Logbook = deferred(async () => (await loadBooks()).Logbook);
const Ship = deferred(async () => (await loadBooks()).Ship);
// The online dock is part of the first sailing frame, and '/' must work as soon as auth completes.
// A failed fetch (a dropped connection) is tried again a few times, further apart each time.
let OnlineChat: typeof import('./chat').Chat | undefined;
function loadChat(tries = 0): void {
  void import('./chat').then(m => { OnlineChat = m.Chat; }, () => { if (tries < 4) setTimeout(() => loadChat(tries + 1), 3000 * (tries + 1)); });
}
if (NET.on) loadChat();
const Chat = () => OnlineChat ? <OnlineChat /> : null;

let root: HTMLElement | null = null, dirty = true, lastMode = '', lastAt = 0;
const LIVE = new Set(['play', 'sunk', 'emote']);   // the sailing view: world-pinned labels move with the camera
export function initUI(el: HTMLElement): void {
  root = el;
  const poke = (): void => { dirty = true; };
  for (const ev of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'wheel', 'input', 'resize']) addEventListener(ev, poke, { capture: true, passive: true });
}
export function drawUI(): void {
  if (!root) return;
  const now = performance.now();
  if (!LIVE.has(G.mode) && !dirty && !G.pad && G.mode === lastMode && now - lastAt < 66) return;   // a gamepad sends no events: render every frame
  if (lastMode !== G.mode) books?.endReadingExcursion(G.mode);
  dirty = false; lastMode = G.mode; lastAt = now;
  render(<App />, root);
  if (G.mode === 'play' && !fetched) {
    fetched = true;
    if (typeof requestIdleCallback === 'function') requestIdleCallback(fetchScreens, { timeout: 2000 }); else setTimeout(fetchScreens, 1000);
  }
  if (G.mode === 'play' && nextFish < SPECIES.length && !warming && typeof requestIdleCallback === 'function') {
    warming = true;
    requestIdleCallback(warmFish);
  }
}

// The screens a voyage opens first (the port, the books, a sea encounter) load once sailing has started and the page
// is idle (within two seconds on a device that never is): off the first frame's path, yet in place before the player
// docks or opens the journal.
let fetched = false;
function fetchScreens(): void {
  for (const screen of [Port, Journal, Chart, Logbook, Ship, EncounterDialog]) screen.preload().catch(() => {});
}

// The logbook needs every voxel sprite on its first frame. Populate the shared
// icon cache in small idle slices after the first sailing frame instead.
let nextFish = 0, warming = false;
function warmFish(idle: IdleDeadline): void {
  warming = false;
  if (document.hidden || G.mode !== 'play') return;
  const stop = performance.now() + 2;
  while (nextFish < SPECIES.length && idle.timeRemaining() > 2 && performance.now() < stop) fishIcon(nextFish++);
}

function App() {
  const m = G.mode;
  return (
    <div class="app">
      {m === 'title' && <Title />}
      {m === 'play' && <Combat />}
      {(m === 'play' || m === 'sunk') && <Hud />}
      {m === 'play' && <><Chat /><SailorCard /></>}
      {m === 'port' && G.menu.port && <Port p={G.menu.port} />}
      {m === 'map' && <Chart />}
      {m === 'log' && <Logbook />}
      {m === 'ship' && <Ship />}
      {m === 'pause' && <Pause />}
      {m === 'settings' && <Settings />}
      {m === 'controls' && <Controls />}
      {m === 'sunk' && G.sunkT > 1 && <Sunk />}
      {m === 'finale' && <Finale />}
      {m === 'cheat' && <Cheats />}
      {m === 'account' && <Online />}
      {m === 'emote' && <><Hud /><EmotePick /></>}
      {m === 'talk' && G.talk && <Talk t={G.talk} />}
      {m === 'journal' && <Journal />}
      {m === 'leaders' && <Leaderboard />}
      {m === 'island' && <IslandDialog />}
      {m === 'encounter' && <EncounterDialog />}
      {m !== 'title' && <><AdminChip /><AdminPanel /></>}
      {m !== 'title' && <Toasts low={m !== 'play' && m !== 'sunk'} />}
      {m !== 'pause' && <SaveWarning />}
    </div>
  );
}
