// The admin panel: for accounts the server says are admins (NET.profile.admin), opened with F9 or the shield chip.
// Find sailors (online ones from the relay, and any captain by name once the server search is there) and sail or
// jump to them; teleport to coordinates, a region, a village or legend, home, or wherever you click on the chart;
// and fun: weather, time of day, a frenzy, a golden school, lifting the fog, opening every region. Moving about and
// the weather leave a save as it is; anything that hands out coins, gear or fish goes through the cheat console's
// codes, which mark the save as cheated (off the world records and the coastwide fund), as cheats always have.
import { G, toast, saveGame } from '../game';
import { NET } from '../net';
import { W, H } from '../config';
import { heightAt } from '../world';
import { regionAt } from '../biome';
import { reveal } from '../game/explore';
import { sfx } from '../audio';
import { deferred } from './deferred';

const Panel = deferred(() => import('./adminPanel').then(m => m.AdminPanel), () => { ADMIN.open = false; });
export const AdminPanel = () => isAdmin() && ADMIN.open ? <Panel /> : null;   // the tools' code loads when they are opened
export const isAdmin = (): boolean => !!NET.profile?.admin;
/** The panel's state: open, and whether the next chart click teleports instead of setting a waypoint. */
export const ADMIN = { open: false, clickTeleport: false };

if (typeof window !== 'undefined') window.addEventListener('keydown', e => {
  if (e.key !== 'F9' || !isAdmin() || e.repeat) return;
  e.preventDefault(); ADMIN.open = !ADMIN.open; sfx('select');
});

/** Jump the boat to (x, y): onto the nearest open water, its region opened so rough water doesn't push it back, the sea round it seen. */
export function teleport(x: number, y: number, why = ''): void {
  let at = { x, y };
  found: for (let r = 0; r <= 400; r += 20) for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (heightAt(px, py) < -0.08) { at = { x: px, y: py }; break found; }
  }
  const id = regionAt(at.x, at.y).id;
  if (!G.unlocked.includes(id)) G.unlocked.push(id);
  const b = G.boat;
  Object.assign(b, { x: at.x, y: at.y, px: at.x, py: at.y, vx: 0, vy: 0, w: 0, helm: 0, thr: 0 });
  G.cam.x = b.x - W / 2; G.cam.y = b.y - H / 2; G.look.x = G.look.y = 0;
  G.fish = null; G.waypoint = null;
  reveal(at.x, at.y, 400);
  if (G.mode === 'map' || G.mode === 'port') G.mode = 'play';
  toast(`Teleported${why ? ' to ' + why : ''} (${Math.round(at.x)}, ${Math.round(at.y)})`, 'good'); sfx('discover'); saveGame();
}

/** The shield chip in the corner that opens the panel (admins only). */
export function AdminChip() {
  if (!isAdmin() || ADMIN.open) return null;
  return <button class="chip admin-chip-open" data-track="admin-open" title="Admin tools (F9)" onClick={() => { ADMIN.open = true; sfx('select'); }}>Admin</button>;
}
