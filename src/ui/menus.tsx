import type { ComponentChildren, TargetedMouseEvent, TargetedSubmitEvent } from 'preact';
import { CHEATS_ENABLED } from '../input';
import { G, hasSave, savedVoyage, dayNum, logged, loadGame, newGame, toast } from '../game';
import { saveGame, SAVE_STATUS } from '../game/save';
import { SPECIES } from '../econ';
import { ROWS, ACTIONS, SET } from '../settings';
import { CHEATS } from '../cheats';
import { NET, EMOTES, HAD_ACCOUNT_KEY, account, deleteAccount, onlineCount, signOut, setName } from '../net';
import { voyageStarted } from '../telemetry';
import { PEOPLE, currentQuest } from '../story';
import type { NetForm, Talk as TalkState } from '../types';
import { Cell, Heading, Hint, Icon, Key, Wordmark, byPointer, keyLabel, forTouch } from './parts';
import { Face } from './faces';
import { track } from '../analytics';
import { money } from '../config';

export const TITLE_ITEMS = () => [...(hasSave() ? ['CONTINUE'] : []), 'NEW VOYAGE', 'SETTINGS', 'CONTROLS', ...(NET.on ? ['ONLINE'] : [])];
export const PAUSE_ITEMS = ['RESUME', 'JOURNAL', ...(NET.on ? ['LEADERBOARD'] : []), 'SETTINGS', 'CONTROLS', ...(NET.on ? ['ONLINE'] : []), 'SAVE & QUIT'];

// Mouse picks go through the same input path as the keyboard: select the row, then press a key for menus.ts.
const press = (key: string) => { G.pressed.add(key); };
const pick = (set: (i: number) => void, i: number) => { set(i); press('Enter'); };

const menuIcons: Record<string, string> = {
  CONTINUE: 'spinnaker', RESUME: 'spinnaker', 'NEW VOYAGE': 'sextant', JOURNAL: 'map',
  SETTINGS: 'repair', CONTROLS: 'hull', ONLINE: 'radio', LEADERBOARD: 'star', 'SAVE & QUIT': 'anchor',
};
function Menu({ items, sel, set }: { items: string[]; sel: number; set: (i: number) => void }) {
  return (
    <div class="menu">
      {items.map((s, i) => <button data-track={`menu-${s}`} class={'item' + (i === sel ? ' sel' : '')} onMouseMove={byPointer(() => set(i))} onClick={() => pick(set, i)}>
        <Icon k={menuIcons[s]} size="s" />{s}
      </button>)}
    </div>
  );
}
/** A list row that a hover selects and a click picks, like Enter on it. */
const PickCell = ({ i, sel, set, cls, children }: { i: number; sel: number; set: (i: number) => void; cls?: string; children?: ComponentChildren }) =>
  <Cell cls={cls} sel={i === sel} onEnter={() => set(i)} onClick={() => pick(set, i)}>{children}</Cell>;

// "erase your save?": the answers go through the same keys as the keyboard (menus.ts), keeping the save picked first
function NewVoyageConfirm() {
  const v = savedVoyage(), set = (i: number) => { G.newConfirm = i; };
  return (
    <div class="panel rivets menu-box confirm" role="alertdialog" aria-labelledby="new-q">
      <h2 id="new-q">Start a new voyage?</h2>
      <p class="muted">{v ? `Your voyage on day ${v.day}, with ${v.caught} fish caught and ${v.species} species logged, will be erased.` : 'Your saved voyage will be erased.'} This can't be undone.</p>
      <div class="menu row">
        {['Keep my voyage', 'Start over'].map((s, i) => (
          <button data-track={i ? 'new-voyage-confirm' : 'new-voyage-keep'} class={'item' + (i === G.newConfirm ? ' sel' : '') + (i ? ' danger' : '')}
            onMouseMove={byPointer(() => set(i))} onClick={() => pick(set, i)}>{s}</button>
        ))}
      </div>
    </div>
  );
}

export function Title() {
  const saved = savedVoyage();
  return (
    <div class="center title-screen">
      <div class="logo"><Wordmark /></div>
      <div class="tagline">{saved ? `Day ${saved.day} · ${saved.boat} · ${saved.species} species logged` : 'Fish, sell, upgrade, and sail further'}</div>
      {G.newConfirm >= 0 ? <NewVoyageConfirm /> : <div class="panel rivets menu-box">
        <Menu items={TITLE_ITEMS()} sel={G.titleSel || 0} set={i => { G.titleSel = i; }} />
      </div>}
      <AccountCta from="title" />
      <OnlineNow />
      <div class="hints-inline shadowed"><Hint k="ArrowUp" k2="ArrowDown" pad="D-pad">Choose</Hint><Hint k="Enter" pad="A">Select</Hint></div>
    </div>
  );
}
// "12 sailors online now" under the title menu, asked again every 20 s while the title is showing
let onlineNow: number | null = null, onlineAt = 0;
function OnlineNow() {
  if (!NET.on) return null;
  if (Date.now() - onlineAt > 20_000) { onlineAt = Date.now(); void onlineCount().then(n => { onlineNow = n; }); }
  return onlineNow ? <p class="online-now shadowed"><span class="dot online" />{onlineNow} {onlineNow === 1 ? 'sailor' : 'sailors'} online now</p> : null;
}
/** Signing in is the main thing to do online: a big button while you're a guest, your name once signed in. */
export function AccountCta({ from }: { from: 'title' | 'play' }) {
  if (!NET.on) return null;
  const p = NET.profile, go = () => { G.accountBack = from; G.mode = 'account'; track('sign_in_opened', { from }); };
  if (p && !p.guest) return from === 'title' ? <p class="cta-signed">Signed in as <b>{p.name}</b></p> : null;
  return from === 'title'
    ? <button data-track="sign-in-title" class="btn primary cta" onClick={go}>Sign in or make an account<span class="cta-sub">Keep your boat and catch on any device</span></button>
    : <button data-track="sign-in-dock" class="dock-btn cta-link" title="You are playing as a guest. Sign in to keep your boat on any device" onClick={go}>Sign in</button>;
}
/** Online players with a generated name are sent to pick their own before sailing on (once per session if they skip offline). */
export function forceName(): void {
  const p = NET.profile;
  // a new captain fishes first: the name is asked once the first catch's card and Maren's welcome are done
  if (G.stats.caught < 1 || G.card) return;
  if (G.mode !== 'play' || G.needName || !NET.authed || !p || p.chosen || p.admin || NET.busy) return;
  G.needName = true; G.accountBack = 'play'; G.mode = 'account';
}

export function SaveWarning() {
  if (!SAVE_STATUS.failed) return null;
  return <div class="save-warning chip" role="status" aria-live="polite">
    <span><b>Progress is not being saved.</b> Storage is full or unavailable. Keep this tab open and enable site storage, then retry.</span>
    <button data-track="save-retry" class="btn small-btn" onClick={() => saveGame()}>Retry save</button>
  </div>;
}

export function Pause() {
  return (
    <div class="center dim-bg">
      <div class="logo still">Paused</div>
      <div class="panel rivets menu-box pause-box">
        <SaveWarning />
        <Menu items={PAUSE_ITEMS} sel={G.pauseSel || 0} set={i => { G.pauseSel = i; }} />
        {G.fish && <p class="small muted">Saving keeps your voyage, not a fish on the line. Resume to finish this catch.</p>}
      </div>
    </div>
  );
}

// a ten-step volume meter
const Volume = ({ v }: { v: number }) => (
  <div class="vol" title={`${v} of 10`}>{Array.from({ length: 10 }, (_, k) => <i class={k < v ? 'on' : ''} />)}</div>
);

export function Settings() {
  const sel = G.setSel || 1, cur = ROWS[sel];                    // row 0 is a section head
  // clicking the left part of a row steps the value down, the right part steps it up
  const stepByClick = (i: number) => (e: TargetedMouseEvent<HTMLDivElement>) => {
    G.setSel = i;
    const value = e.currentTarget.querySelector('.value');
    const b = (value ?? e.currentTarget).getBoundingClientRect();
    press(e.clientX < b.left + b.width * (value ? 0.5 : 0.7) ? 'ArrowLeft' : 'ArrowRight');
  };
  return (
    <div class="center dim-bg">
      <div class="panel rivets dialog">
        <Heading icon="repair">Settings</Heading>
        <div class="scroll">
          {ROWS.map((r, i) => r.head !== undefined
            ? <div class="list-head caps">{r.head}</div>
            : (
              <Cell sel={i === sel} onEnter={() => { G.setSel = i; }} onClick={stepByClick(i)}>
                <span>{r.label}</span>
                {r.type === 'slider'
                  ? <Volume v={Number(r.get())} />
                  : <span class="value"><Key k="ArrowLeft" />{r.get()}<Key k="ArrowRight" /></span>}
              </Cell>
            ))}
        </div>
        <p class="help">{cur?.help || ' '}</p>
        <footer class="foot">
          <span class="hints-inline"><Hint k="ArrowUp" k2="ArrowDown" pad="D-pad">Choose</Hint><Hint k="ArrowLeft" k2="ArrowRight">Change</Hint></span>
          <a class="small" href="/privacy.html" target="_blank" rel="noopener">Privacy</a>
          <button class={'btn' + (sel === ROWS.length ? ' sel' : '')} onClick={() => press('Escape')}>Back<Key k="Escape" pad="B" /></button>
        </footer>
      </div>
    </div>
  );
}

const CONTROLS_HELP = 'Choose an action and press Enter to change its key. The WASD keys also steer.' + (CHEATS_ENABLED ? ' Press ` or F2 while sailing for the cheat console.' : '') + ' Tab opens your ship and hold; Q chooses the next fish or sea creature. Gamepad: stick steers, A casts, X interacts, Y opens the chart, R3 chooses the next creature, Start pauses or resumes (including while fishing), B goes back.';
export function Controls() {
  const sel = G.ctlSel || 0, set = (i: number) => { G.ctlSel = i; };
  return (
    <div class="center dim-bg">
      <div class="panel rivets dialog">
        <Heading icon="hull">Controls</Heading>
        <div class="scroll">
          {ACTIONS.map((a, i) => (
            <PickCell i={i} sel={sel} set={set}>
              <span>{a.label}</span>
              <span class="value">{G.rebinding === a.id
                ? <span class="gold">Press a key</span>
                : <><Key k={a.key} />{SET.binds[a.id] && <span class="muted small">default {keyLabel(a.key)}</span>}</>}</span>
            </PickCell>
          ))}
          {/* Back retains its position in keyboard/pad navigation, but stays visible in the footer. */}
          <PickCell cls="item center-t" i={ACTIONS.length} sel={sel} set={set}>Reset to defaults</PickCell>
        </div>
        <p class="help">{G.rebinding ? 'Press the new key, or cancel to keep the old one.' :
          document.documentElement.classList.contains('touch')
            ? 'Tap the sea to steer. Tap Cast near a school, then Strike when the float dips. Menu pauses, even with a fish on the line. To rebind a key, tap a row and use a connected keyboard.'
            : CONTROLS_HELP}</p>
        <footer class="foot">
          <span class="hints-inline"><Hint k="ArrowUp" k2="ArrowDown">Choose</Hint><Hint k="Enter">Change key</Hint></span>
          <button class={'btn' + (sel === ACTIONS.length + 1 ? ' sel' : '')} onClick={() => {
            if (G.rebinding) G.rebinding = null;
            else press('Escape');
          }}>{G.rebinding ? 'Cancel' : 'Back'}<Key k="Escape" pad="B" /></button>
        </footer>
      </div>
    </div>
  );
}

/** After signing in or making an account: sail on with the (possibly just loaded) save. */
function enterGame(loaded: boolean): void {
  if (loaded || G.accountBack === 'title') {
    if (hasSave()) loadGame(); else newGame();
    voyageStarted(loaded || hasSave() ? 'continue' : 'new');
  }
  G.mode = 'play';
}
const hadAccount = (): boolean => { try { return !!localStorage.getItem(HAD_ACCOUNT_KEY); } catch { return false; } };
// The account form's email field takes focus when the form first appears, so typing (and Tab) works at once.
let focusedForm = false;
const focusOnce = (el: HTMLInputElement | null) => {
  if (!el) { focusedForm = false; return; }
  if (!focusedForm) { focusedForm = true; el.focus(); }
};
// online status, captain name and accounts. Form fields keep their text in G.netForm, so the per-frame redraw never
// wipes what you are typing.
export function Online() {
  const p = NET.profile;
  const f: NetForm = (G.netForm ||= { name: null, email: '', pass: '', show: false, mode: hadAccount() ? 'signIn' : 'signUp' });
  if (f.uid !== (p?.userId ?? null)) { f.uid = p?.userId ?? null; f.name = null; }   // a different account: forget a half-typed name
  const say = (msg: string, bad = false) => { G.netMsg = { msg, bad }; };
  const saveName = async () => {
    const r = await setName(f.name ?? p?.name ?? '');
    if (!r.ok) { say(r.why, true); return; }
    f.name = null; say(`Your captain name is now ${r.name}`);
    if (NET.profile && r.name) NET.profile = { ...NET.profile, name: r.name, chosen: true };   // don't wait for the server's copy, or the prompt comes back
    if (G.needName) { G.needName = false; G.netMsg = null; G.mode = G.accountBack || 'play'; }
  };
  // read the fields themselves: password managers often fill them without an input event
  const submit = async (e: TargetedSubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget), email = String(data.get('email') ?? ''), pass = String(data.get('password') ?? '');
    f.email = email; f.pass = pass;
    say(f.mode === 'signUp' ? 'Making your account...' : 'Signing in...');
    const r = await account(f.mode, email.trim(), pass);
    if (!r.ok) { say(r.why, true); return; }
    f.pass = ''; G.netMsg = null;
    enterGame(!!r.loaded);
    if (r.msg) toast(r.msg, 'good');                    // the screen closes, so say how it went out on the water
  };
  // deleting takes two presses within a few seconds
  const arming = !!f.delAt && Date.now() - f.delAt < 5000;
  const removeAccount = async () => {
    if (!arming) { f.delAt = Date.now(); say('This erases your account, cloud save and captain name. World records and chat history stay. Press again to delete', true); return; }
    f.delAt = undefined;
    const r = await deleteAccount();
    if (r.ok) say(r.msg ?? ''); else say(r.why, true);
  };
  const status = NET.status !== 'online'
    ? (NET.status === 'connecting' ? 'Connecting to the server...' : 'Offline. The game still works, just without online features.')
    : p?.guest ? 'You are sailing as a guest. Make an account to keep your save on any device.'
    : `Signed in as ${p?.email || 'a sailor'}. Your save follows you to any device.`;
  return (
    <div class="center dim-bg"><div class="panel rivets dialog online">
      <h1>{G.needName ? 'Choose your captain name' : 'Online'}</h1>
      {G.needName && <p class="good">Other sailors see this name over your boat and in chat. Pick your own to start sailing.</p>}
      {!G.needName && <p class="row"><span class={'dot ' + NET.status} />{status}</p>}
      {NET.authed && (
        <div class="form-row">
          <label class="caps" for="net-name">Captain</label>
          <input id="net-name" maxlength={18} autocomplete="off" value={f.name ?? p?.name ?? ''} ref={G.needName ? focusOnce : undefined}
            onInput={e => { f.name = e.currentTarget.value; }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void saveName(); } }} />
          <button data-track="name-save" class="btn" disabled={f.name === null || f.name === p?.name} onClick={saveName}>Save name</button>
        </div>
      )}
      {!G.needName && (NET.busy || (NET.authed && p?.guest)) && (   /* choosing a name shows just the name; the account can wait */
        <form class="account-box" onSubmit={submit}>
          <div class="seg-pick">
            {([['signUp', 'sign-up', 'Make an account'], ['signIn', 'sign-in', 'I have an account']] as const).map(([mode, id, label]) => (
              <button data-track={`mode-${id}`} type="button" class={'seg-btn' + (f.mode === mode ? ' on' : '')} onClick={() => { f.mode = mode; G.netMsg = null; }}>{label}</button>
            ))}
          </div>
          <div class="form-grid">
            <label class="caps" for="net-email">Email</label>
            <input id="net-email" name="email" ref={focusOnce} type="email" autocomplete="username" value={f.email}
              onInput={e => { f.email = e.currentTarget.value; }} />
            <label class="caps" for="net-pass">Password</label>
            <span class="row">
              {/* the cast: Preact's per-type input typings can't express a type that toggles on one element */}
              <input id="net-pass" name="password" type={(f.show ? 'text' : 'password') as 'text'} autocomplete={f.mode === 'signUp' ? 'new-password' : 'current-password'} value={f.pass}
                onInput={e => { f.pass = e.currentTarget.value; }} />
              <button data-track="password-show" type="button" class="btn small-btn" onClick={() => { f.show = !f.show; }} aria-label={f.show ? 'Hide password' : 'Show password'}>{f.show ? 'Hide' : 'Show'}</button>
            </span>
            <span /><span class="muted small">{f.mode === 'signUp' ? 'At least 8 characters. Your current progress moves to the new account.' : 'Signing in loads the save stored on that account.'}</span>
            <span /><button data-track="account-submit" type="submit" class="btn primary" disabled={NET.busy}>{NET.busy ? 'Working...' : f.mode === 'signUp' ? 'Make account' : 'Sign in'}</button>
          </div>
        </form>
      )}
      {NET.authed && p && !p.guest && !NET.busy && (
        <p class="row">
          <button data-track="sign-out" class="btn" onClick={async () => { const r = await signOut(); if (r.ok) say('Signed out. You are sailing as a guest again'); else say(r.why, true); }}>Sign out</button>
          <button data-track="account-delete" class={'btn' + (arming ? ' danger' : '')} onClick={removeAccount}>{arming ? 'Press again to delete' : 'Delete account'}</button>
        </p>
      )}
      {G.netMsg && <p class={G.netMsg.bad ? 'why left' : 'good'}>{G.netMsg.msg}</p>}
      {!G.needName && <p class="help">Online you share the sea with every other sailor. Greet them (G), chat (/), compare world records in the logbook, and give to the coastwide fund in Alderhaven's Harbour tab. <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p>}
      {!(G.needName && NET.authed) && <footer class="foot"><span /><button data-track="account-back" class="btn" onClick={() => { G.needName = false; G.mode = G.accountBack || 'play'; }}>Back<Key k="Escape" pad="B" /></button></footer>}
    </div></div>
  );
}

// pick a greeting
export function EmotePick() {
  const sel = G.emoteSel || 0;
  return (
    <div class="emote-pick panel">
      <div class="caps">Greet nearby sailors</div>
      {EMOTES.map((m, i) => (
        <PickCell i={i} sel={sel} set={j => { G.emoteSel = j; }}><span class="key">{i + 1}</span><span>{m}</span></PickCell>
      ))}
    </div>
  );
}

// a conversation: portrait, name, one line at a time
export function Talk({ t }: { t: TalkState }) {
  const [who, text] = t.lines[t.i], person = PEOPLE[who];
  return (
    <div class="talk-wrap" onClick={() => press(' ')}>
      <div class="talk panel rivets">
        <div class="portrait"><Face who={who} name={person.name} role={person.role} size="l" talking line={text} /></div>
        <div class="grow">
          <div class="row"><span class="title gold">{person.name}</span><span class="muted small">{person.role}</span></div>
          <p class="line">{forTouch(text)}</p>
        </div>
        <div class="talk-foot"><span class="muted small">{t.i + 1}/{t.lines.length}</span><Hint k=" " pad="A">Next</Hint><Hint k="Escape" pad="B">Skip</Hint></div>
      </div>
    </div>
  );
}

export function Cheats() {
  return (
    <div class="center dim-bg"><div class="panel rivets dialog cheats">
      <h1>Cheats</h1>
      <div class={'cheat-input' + (G.cheatErr ? ' err' : '')}>{G.cheatBuf || ''}<span class="caret" /></div>
      <p class="help">{G.cheatErr ? 'That code does not exist. Try one of these:' : 'Type a code and press Enter.'}</p>
      <div class="scroll"><dl class="facts">{CHEATS.map(c => <><dt class="code" onClick={() => { G.cheatBuf = c.code; }}>{c.code}</dt><dd>{c.what}</dd></>)}</dl></div>
      <footer class="foot"><Hint k="Enter">Use code</Hint><Hint k="Escape">Close</Hint></footer>
    </div></div>
  );
}

export function Finale() {
  return (
    <div class="center dim-bg"><div class="panel rivets dialog finale">
      <div class="logo still">The Grand Harbour</div>
      <p>Lanterns hang over every quay. The Old One watches from the harbour gate, and boats come from all along the coast to sell their catch in Alderhaven.</p>
      {!currentQuest() && <p>At the end of the quay, Nell sits with her feet over the water, telling anyone who will listen about her grandchild.</p>}
      <p class="gold">You are Harbourmaster now.</p>
      <dl class="facts">
        <dt>Days at sea</dt><dd>{dayNum()}</dd><dt>Fish caught</dt><dd>{G.stats.caught}</dd>
        <dt>Species logged</dt><dd>{logged()} of {SPECIES.length}</dd><dt>Coins earned</dt><dd>{money(G.earned)}</dd>
        <dt>Ships owned</dt><dd>{G.owned.length}</dd>
      </dl>
      <p class="muted">The sea goes on. Keep fishing, fill the logbook, and grow your fleet.</p>
      <footer class="foot"><span /><button data-track="keep-sailing" class="btn primary" onClick={() => { G.mode = 'play'; }}>Keep sailing<Key k="Enter" pad="A" /></button></footer>
    </div></div>
  );
}

export function Sunk() {
  return (
    <div class="sunk"><div class="panel rivets sunk-card">
      <Icon k="anchor" size="l" /><h1>Your boat sank</h1><p>{G.sunkMsg}.</p><p class="muted">Your hull has been repaired to 75%.</p>
    </div></div>
  );
}
