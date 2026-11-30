/**
 * What one tab tells the others. The session belongs to the whole browser (its refresh cookie
 * is shared), so the tabs keep each other up to date:
 * - "active": someone is using this tab, so no tab is idle;
 * - "signed-out": this tab has signed out, so every tab has;
 * - "signed-in": someone has signed in here, so the other tabs renew and find out who.
 */
export type TabMessage = { type: "active" } | { type: "signed-out" } | { type: "signed-in" };

export interface Tabs {
  /** Tells every other tab of the app in this browser. */
  post(message: TabMessage): void;
  /** Hears the other tabs. Gives back a function that stops listening. */
  listen(listener: (message: TabMessage) => void): () => void;
  close(): void;
}

const kinds = new Set<unknown>(["active", "signed-out", "signed-in"]);

function isTabMessage(data: unknown): data is TabMessage {
  return typeof data === "object" && data !== null && "type" in data && kinds.has(data.type);
}

/**
 * A BroadcastChannel shared by every tab of the app. Holds no data and stores nothing. Where the
 * browser has no BroadcastChannel, each tab simply keeps to itself.
 */
export function createTabs(name = "vcare-session"): Tabs {
  if (typeof BroadcastChannel === "undefined") {
    return { post: () => undefined, listen: () => () => undefined, close: () => undefined };
  }
  const channel = new BroadcastChannel(name);
  let open = true;
  return {
    post: (message) => {
      if (open) channel.postMessage(message);
    },
    listen: (listener) => {
      const onMessage = (event: MessageEvent<unknown>) => {
        if (isTabMessage(event.data)) listener(event.data);
      };
      channel.addEventListener("message", onMessage);
      return () => channel.removeEventListener("message", onMessage);
    },
    close: () => {
      open = false;
      channel.close();
    },
  };
}
