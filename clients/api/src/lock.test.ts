import { expect, it, vi } from "vitest";
import { browserLock } from "./lock";

it("uses the browser's Web Locks when it has them", async () => {
  const request = vi.fn((_name: string, fn: () => Promise<string>) => fn());
  vi.stubGlobal("navigator", { locks: { request } });
  await expect(browserLock("vcare-session-refresh", () => Promise.resolve("done"))).resolves.toBe("done");
  expect(request).toHaveBeenCalledWith("vcare-session-refresh", expect.any(Function));
});

it("without Web Locks, runs one holder at a time", async () => {
  vi.stubGlobal("navigator", {});
  const events: string[] = [];
  let release!: () => void;
  const first = browserLock("x", async () => {
    events.push("first starts");
    await new Promise<void>((resolve) => (release = resolve));
    events.push("first ends");
  });
  const second = browserLock("x", () => {
    events.push("second starts");
    return Promise.resolve();
  });

  await vi.waitFor(() => expect(events).toEqual(["first starts"]));
  release();
  await Promise.all([first, second]);
  expect(events).toEqual(["first starts", "first ends", "second starts"]);
});

it("without Web Locks, lets the next holder in after one fails", async () => {
  vi.stubGlobal("navigator", {});
  const failed = browserLock("x", () => Promise.reject(new Error("refresh failed")));
  const next = browserLock("x", () => Promise.resolve("ran"));
  await expect(failed).rejects.toThrow("refresh failed");
  await expect(next).resolves.toBe("ran");
});
