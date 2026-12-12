// Settings screen model, key bindings, and applying preferences to audio, renderer and UI.
import { setVolumes } from './audio';
import { stepZoom } from './camera';
import { R } from './gl/renderer';
import { SET, savePrefs, type Settings } from './prefs';
export { SET };


export function applySettings(): void {
  setVolumes({ music: SET.music / 10, sfx: SET.sfx / 10, amb: SET.amb / 10 });
  R.quality = SET.quality;
  R.fx.tilt = SET.tilt ? 1 : 0;
  R.fx.bloom = SET.bloom ? 1 : 0;
  const ui = document.getElementById('ui');
  if (ui) {
    ui.classList.toggle('hc', SET.contrast);
    ui.classList.toggle('calm', SET.calm);
    ui.classList.toggle('plain', SET.font === 'plain');
    ui.classList.toggle('pixel', SET.font === 'pixel');
  }
  savePrefs();
}
export function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => { });
}

// ---------- settings rows ----------
/** A section title; the cursor skips it. */
interface SettingHead { head: string; label?: undefined; help?: undefined }
interface SettingRow {
  head?: undefined;
  label: string;
  type?: 'slider';
  /** current value: 0..10 for sliders, a display name otherwise */
  get(): string | number;
  /** step the value left (-1) or right (+1) */
  change(d: number): void;
  help?: string;
}
type SettingEntry = SettingHead | SettingRow;

type KeysWith<V> = { [K in keyof Settings]: Settings[K] extends V ? K : never }[keyof Settings];
type Control = Omit<SettingRow, 'label' | 'head' | 'help'>;

const slider = (k: 'music' | 'sfx' | 'amb'): Control => ({
  type: 'slider',
  get: () => SET[k],
  change: d => { SET[k] = Math.max(0, Math.min(10, SET[k] + d)); },
});
const toggle = (k: KeysWith<boolean>, on = 'On', off = 'Off'): Control => ({
  get: () => SET[k] ? on : off,
  change: () => { SET[k] = !SET[k]; },
});
/** Cycle through `list`, shown as `names` (the values capitalised unless given). */
const pick = <K extends keyof Settings>(k: K, list: Settings[K][], names = list.map(v => String(v)[0].toUpperCase() + String(v).slice(1))): Control => ({
  get: () => names[list.indexOf(SET[k])] ?? names[0],
  change: d => { SET[k] = list[(list.indexOf(SET[k]) + d + list.length) % list.length]; },
});

export const ROWS: SettingEntry[] = [
  { head: 'Sound' },
  { label: 'Music', ...slider('music'), help: 'Set the music volume. Move all the way left to mute.' },
  { label: 'Effects', ...slider('sfx'), help: 'Adjust bites, bells and other sound cues.' },
  { label: 'Ambience', ...slider('amb'), help: 'Set the volume of wind and waves.' },
  { label: 'Sound captions', ...toggle('captions'), help: 'Read sound cues like bites and thunder.' },
  { head: 'Display' },
  { label: 'Fullscreen', get: () => document.fullscreenElement ? 'On' : 'Off', change: toggleFullscreen, help: 'F switches fullscreen on or off.' },
  { label: 'Pixel style', ...pick('pixel', ['chunky', 'crisp', 'smooth']), help: 'Chunky uses large blocks. Crisp adds detail. Smooth uses screen resolution.' },
  { label: 'Graphics', ...pick('quality', ['auto', 'high', 'medium', 'low']), help: 'Smooth only. Auto lowers resolution if the game slows down.' },
  { label: 'Edge blur', ...toggle('tilt'), help: 'Soften the top and bottom of the view.' },
  { label: 'Glow', ...toggle('bloom'), help: 'Make lamps and bright water glow.' },
  { label: 'Screen shake', ...toggle('shake'), help: 'Let the camera shake on impact.' },
  { label: 'Reduce flashing', ...toggle('calm'), help: 'Dims lightning and keeps the interface still.' },
  { label: 'High contrast', ...toggle('contrast'), help: 'Darken quiet text and strengthen dividers.' },
  { label: 'Interface size', ...pick('ui', [0.85, 1, 1.15, 1.3, 1.5], ['85%', '100%', '115%', '130%', '150%']), help: 'Resize labels and controls without changing the sea view.' },
  { label: 'Sea zoom', get: () => `${Math.round(SET.zoom * 100)}%`, change: d => { stepZoom(d > 0 ? 1 : -1); }, help: 'Larger boats see farther. Pinch, scroll or use − and + to zoom.' },
  { label: 'Font', ...pick('font', ['harbour', 'pixel', 'plain'], ['Float', 'Pixel', 'Plain']), help: 'Float pairs rounded headings with clear text. Pixel changes headings. Plain uses your system font.' },
  { label: 'Chat messages', ...pick('chat', ['show', 'bubbles', 'off'], ['Show', 'Bubbles only', 'Off']), help: 'Show messages in the corner, only above boats, or hide them. / still opens chat.' },
  { label: 'Interface while sailing', ...toggle('hud', 'Shown', 'Hidden'), help: '[H] hides sailing controls. Fishing, captions and messages stay visible.' },
  { label: 'Compass or minimap', ...toggle('minimap', 'Minimap', 'Compass'), help: 'Choose directions or nearby waters. Select either dial to open the chart.' },
  { label: 'Objective marker', ...toggle('guide'), help: 'Follow the lime triangle on the water, dial and chart.' },
  { head: 'Sailing' },
  { label: 'Pirates', ...toggle('pirates'), help: 'Pirates may demand tribute or fight. Switch off to leave their coves empty.' },
  { label: 'Battle aids', ...toggle('aids'), help: 'Show range arcs and incoming hits on the water.' },
  { head: 'Fishing' },
  { label: 'Strike timing', ...pick('strike', ['normal', 'relaxed', 'auto'], ['Normal', 'Relaxed', 'Automatic']), help: 'Choose Relaxed for extra time or Automatic to set the hook for you.' },
  { label: 'Easy reel', ...toggle('reelAssist'), help: 'Reels safely between surges. Takes longer and caps catches at two stars.' },
  { label: 'Reeling', ...pick('reelToggle', [false, true], ['Hold button', 'Press to toggle']), help: 'Hold to reel, or toggle once to start and again to stop.' },
];

// ---------- key bindings ----------
// Each action has a default key. A custom binding translates the new key into the default one,
// so the rest of the game only ever checks the defaults.
interface Action { id: string; label: string; key: string }
export const ACTIONS: Action[] = [
  { id: 'up', label: 'Go forward', key: 'ArrowUp' }, { id: 'down', label: 'Go back', key: 'ArrowDown' },
  { id: 'left', label: 'Steer left', key: 'ArrowLeft' }, { id: 'right', label: 'Steer right', key: 'ArrowRight' },
  { id: 'cast', label: 'Cast, strike and reel', key: ' ' }, { id: 'use', label: 'Dock, salvage or interact', key: 'e' },
  { id: 'target', label: 'Next fish or creature (R3)', key: 'q' },
  { id: 'bait', label: 'Switch bait', key: 'b' }, { id: 'chum', label: 'Throw chum', key: 'c' }, { id: 'pet', label: 'Pet the cat', key: 'p' },
  { id: 'fire', label: 'Fire the broadside', key: 'r' }, { id: 'mortar', label: 'Fire the mortar', key: 't' }, { id: 'keg', label: 'Drop a powder keg', key: 'v' }, { id: 'launch', label: 'Fire a torpedo or missile, or launch a plane', key: 'y' }, { id: 'shot', label: 'Change shot', key: 'z' },
  { id: 'special', label: 'Boat special', key: 'k' },
  { id: 'ship', label: 'Ship and hold', key: 'Tab' }, { id: 'chart', label: 'Sea chart', key: 'm' }, { id: 'log', label: 'Logbook', key: 'l' },
  { id: 'hud', label: 'Show or hide interface', key: 'h' },
];
const sameKey = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Translate a pressed key into the default key of the action bound to it. */
export function remap(key: string): string {
  for (const a of ACTIONS) {
    const bound = SET.binds[a.id];
    if (bound && sameKey(bound, key)) return a.key;
  }
  return key;
}
/** Bind `key` to action `id`, taking it away from any other action; binding the default clears the custom key. */
export function bind(id: string, key: string): void {
  for (const k in SET.binds) if (sameKey(SET.binds[k], key)) delete SET.binds[k];
  const a = ACTIONS.find(q => q.id === id);
  if (a && !sameKey(a.key, key)) SET.binds[id] = key;
  else delete SET.binds[id];
  savePrefs();
}
export function resetBinds(): void { SET.binds = {}; savePrefs(); }
/** The key a player should press for a default key, for prompts and hints. */
export function boundKey(key: string): string {
  const a = ACTIONS.find(q => sameKey(q.key, key));
  return (a && SET.binds[a.id]) || key;
}
