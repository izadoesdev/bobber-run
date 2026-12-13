import type { FunctionComponent } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { G } from '../game';
import { Key } from './parts';

// A screen whose code is still on its way shows nothing, then draws itself the moment the code arrives (not on the
// next game frame, which a busy device can hold back), with the latest state and props, never the screen that was
// open when the request started. preload() fetches the code early, so the screen opens on its first frame. Code that
// can't be fetched (a dropped connection) leaves a note in the screen's place, with a way to try again or go back.
export function deferred<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  let View: FunctionComponent<P> | undefined, pending: Promise<void> | undefined;
  const preload = (): Promise<void> => pending ??= load().then(view => { View = view; }, (err: unknown) => { pending = undefined; throw err; });
  function Deferred(props: P) {
    const requested = useRef(false), [state, setState] = useState<'wait' | 'ready' | 'failed'>('wait');
    if (View) return <View {...props} />;
    if (!requested.current) {
      requested.current = true;
      preload().then(() => setState('ready'), () => setState('failed'));
    }
    return state === 'failed' ? <Unloaded retry={() => { requested.current = false; setState('wait'); }} /> : null;
  }
  return Object.assign(Deferred, { preload });
}

// Back is the screen's own Escape (leave port, close the book...); an overlay over open sea has no back to go to.
function Unloaded({ retry }: { retry: () => void }) {
  const back = G.mode !== 'play';
  return (
    <div class="center">
      <div class="dialog panel" role="alert">
        <p>This screen didn't load. Check your connection.</p>
        <footer class="foot">
          {back && <button class="btn" onClick={() => G.pressed.add('Escape')}>Back<Key k="Escape" pad="B" /></button>}
          <button class="btn" style={back ? { marginLeft: '8px' } : undefined} onClick={retry}>Try again</button>
        </footer>
      </div>
    </div>
  );
}
