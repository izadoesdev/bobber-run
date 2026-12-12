import type { FunctionComponent } from 'preact';
import { useRef } from 'preact/hooks';
import { toast } from '../game/feedback';

// The game redraws even paused screens. Once the import resolves the next draw uses the latest
// state and props, never the screen that was open when the request started.
export function deferred<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  let View: FunctionComponent<P> | undefined;
  return function Deferred(props: P) {
    const requested = useRef(false);
    if (View) return <View {...props} />;
    if (!requested.current) {
      requested.current = true;
      void load().then(view => { View = view; }, () => toast('Could not load this screen. Try again.', 'bad'));
    }
    return null;
  };
}
