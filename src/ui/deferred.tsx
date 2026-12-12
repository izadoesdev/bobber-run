import type { FunctionComponent } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { toast } from '../game/feedback';

// A screen whose code is still on its way shows nothing, then draws itself the moment the code arrives (not on the
// next game frame, which a busy device can hold back), with the latest state and props, never the screen that was
// open when the request started. preload() fetches the code early, so the screen opens on its first frame.
export function deferred<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  let View: FunctionComponent<P> | undefined, pending: Promise<void> | undefined;
  const preload = (): Promise<void> => pending ??= load().then(view => { View = view; }, (err: unknown) => { pending = undefined; throw err; });
  function Deferred(props: P) {
    const requested = useRef(false), [, arrived] = useState(false);
    if (View) return <View {...props} />;
    if (!requested.current) {
      requested.current = true;
      preload().then(() => arrived(true), () => toast('Could not load this screen. Try again.', 'bad'));
    }
    return null;
  }
  return Object.assign(Deferred, { preload });
}
