import { NET } from '../net';

type ChatModule = typeof import('./chat');
let chat: ChatModule | undefined, pending: Promise<ChatModule> | undefined;
let failures = 0, retry = 0;

// The dock and sailor cards share one download. A direct request can skip the backoff.
export function loadChat(): Promise<ChatModule> {
  if (pending) return pending;
  clearTimeout(retry);
  return pending = import('./chat').then(m => chat = m, err => {
    pending = undefined;
    if (++failures < 5) retry = window.setTimeout(warmChat, 3000 * failures);
    throw err;
  });
}

function warmChat() { void loadChat().catch(() => {}); }
if (NET.on) {
  warmChat();
  addEventListener('online', () => { failures = 0; warmChat(); });
}

export function Chat() {
  if (chat) return <chat.Chat />;
  if (!NET.on || failures < 5) return null;
  return <div class="chat"><button class="btn small-btn" disabled={!!pending} onClick={warmChat}>Retry chat</button></div>;
}
