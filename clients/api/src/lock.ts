/** Runs `fn` while holding the lock called `name`, and gives back what it returns. */
export type LockFn = <T>(name: string, fn: () => Promise<T>) => Promise<T>;

// Where Web Locks are missing (outside a secure context), a lock can only cover this tab.
// Each name keeps the end of its queue: a holder starts once the one before it has finished,
// whether that one succeeded or not.
const queues = new Map<string, Promise<unknown>>();

function inTabLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const run = (queues.get(name) ?? Promise.resolve()).then(fn);
  queues.set(
    name,
    run.catch(() => undefined),
  );
  return run;
}

/**
 * Holds a Web Lock, which every tab of the app on this origin shares. The DOM types say
 * `navigator.locks` is always there, but it's missing outside a secure context and in Node.
 */
export const browserLock: LockFn = <T>(name: string, fn: () => Promise<T>) => {
  if (typeof navigator !== "undefined" && navigator.locks !== undefined) {
    return navigator.locks.request(name, fn) as Promise<T>;
  }
  return inTabLock(name, fn);
};
