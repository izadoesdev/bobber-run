import type { TargetedSubmitEvent } from 'preact';
import { G, hasSave, loadGame, newGame, toast } from '../game';
import { NET, HAD_ACCOUNT_KEY, account, deleteAccount, signOut, setName } from '../net';
import { voyageStarted } from '../telemetry';
import type { NetForm } from '../types';
import { Key } from './parts';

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
    f.name = null; say(`Now sailing as ${r.name}`);
    if (NET.profile && r.name) NET.profile = { ...NET.profile, name: r.name, chosen: true };   // don't wait for the server's copy, or the prompt comes back
    if (G.needName) { G.needName = false; G.netMsg = null; G.mode = G.accountBack || 'play'; }
  };
  // read the fields themselves: password managers often fill them without an input event
  const submit = async (e: TargetedSubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget), email = String(data.get('email') ?? ''), pass = String(data.get('password') ?? '');
    f.email = email; f.pass = pass;
    say(f.mode === 'signUp' ? 'Creating account…' : 'Signing in…');
    const r = await account(f.mode, email.trim(), pass);
    if (!r.ok) { say(r.why, true); return; }
    f.pass = ''; G.netMsg = null;
    enterGame(!!r.loaded);
    if (r.msg) toast(r.msg, 'good');                    // the screen closes, so say how it went out on the water
  };
  // deleting takes two presses within a few seconds
  const arming = !!f.delAt && Date.now() - f.delAt < 5000;
  const removeAccount = async () => {
    if (!arming) { f.delAt = Date.now(); say('Delete your account, cloud save and name? Records and chat history stay.', true); return; }
    f.delAt = undefined;
    const r = await deleteAccount();
    if (r.ok) say(r.msg ?? ''); else say(r.why, true);
  };
  const status = NET.status !== 'online'
    ? (NET.status === 'connecting' ? 'Connecting…' : 'Offline. You can still sail on your own.')
    : p?.guest ? 'Guest voyage. Create an account to save across devices.'
    : `Signed in as ${p?.email || 'a sailor'}. Your save follows you to any device.`;
  return (
    <div class="center dim-bg"><div class="panel dialog online">
      <h1>{G.needName ? 'Pick a name' : 'Online'}</h1>
      {G.needName && <p class="good">Sailors see your name over your boat and in chat.</p>}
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
            {([['signUp', 'sign-up', 'Create account'], ['signIn', 'sign-in', 'Sign in']] as const).map(([mode, id, label]) => (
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
            <span /><span class="muted small">{f.mode === 'signUp' ? 'Use 8 or more characters. Your voyage moves to this account.' : 'Sign in to load this account’s voyage.'}</span>
            <span /><button data-track="account-submit" type="submit" class="btn primary" disabled={NET.busy}>{NET.busy ? 'Working…' : f.mode === 'signUp' ? 'Create account' : 'Sign in'}</button>
          </div>
        </form>
      )}
      {NET.authed && p && !p.guest && !NET.busy && (
        <p class="row">
          <button data-track="sign-out" class="btn" onClick={async () => { const r = await signOut(); if (r.ok) say('Signed out. Now sailing as a guest.'); else say(r.why, true); }}>Sign out</button>
          <button data-track="account-delete" class={'btn' + (arming ? ' danger' : '')} onClick={removeAccount}>{arming ? 'Confirm deletion' : 'Delete account'}</button>
        </p>
      )}
      {G.netMsg && <p class={G.netMsg.bad ? 'why left' : 'good'}>{G.netMsg.msg}</p>}
      {!G.needName && <p class="help">Greet sailors (G), chat (/), check logbook records or donate at Alderhaven. <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p>}
      {!(G.needName && NET.authed) && <footer class="foot"><span /><button data-track="account-back" class="btn" onClick={() => { G.needName = false; G.mode = G.accountBack || 'play'; }}>Back<Key k="Escape" pad="B" /></button></footer>}
    </div></div>
  );
}
