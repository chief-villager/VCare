import { afterEach, expect, it, vi } from "vitest";
import { createTabs, type TabMessage } from "./tabs";

afterEach(() => {
  vi.unstubAllGlobals();
});

const channelName = () => `vcare-session-test-${crypto.randomUUID()}`;

it("tells the other tabs, but not itself", async () => {
  const name = channelName();
  const one = createTabs(name);
  const other = createTabs(name);
  const heardByOne: TabMessage[] = [];
  const heardByOther: TabMessage[] = [];
  one.listen((message) => heardByOne.push(message));
  other.listen((message) => heardByOther.push(message));

  one.post({ type: "signed-out" });
  await vi.waitFor(() => expect(heardByOther).toEqual([{ type: "signed-out" }]));
  expect(heardByOne).toEqual([]);
  one.close();
  other.close();
});

it("passes on only the messages it knows", async () => {
  const name = channelName();
  const tabs = createTabs(name);
  const heard: TabMessage[] = [];
  tabs.listen((message) => heard.push(message));
  const stranger = new BroadcastChannel(name);

  stranger.postMessage({ type: "something-else" });
  stranger.postMessage("active");
  stranger.postMessage({ type: "signed-in" });
  await vi.waitFor(() => expect(heard).toEqual([{ type: "signed-in" }]));
  stranger.close();
  tabs.close();
});

it("does nothing once closed", () => {
  const tabs = createTabs(channelName());
  tabs.close();
  expect(() => tabs.post({ type: "active" })).not.toThrow();
});

it("does nothing where the browser has no BroadcastChannel", () => {
  vi.stubGlobal("BroadcastChannel", undefined);
  const tabs = createTabs(channelName());
  const stop = tabs.listen(() => undefined);
  expect(() => tabs.post({ type: "active" })).not.toThrow();
  stop();
  tabs.close();
});
