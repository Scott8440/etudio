// Keeping the screen on: asked for again after the page was hidden or the browser refused, and let go of when done.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepAwake } from "../src/app/wakeLock";

let doc: EventTarget & { hidden: boolean };
let locks: { released: boolean; release(): Promise<void> }[];
let refuse: boolean;
const settle = () => new Promise(r => setTimeout(r));
const held = () => locks.filter(l => !l.released).length;

beforeEach(() => {
  doc = Object.assign(new EventTarget(), { hidden: false });
  locks = [];
  refuse = false;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", {
    wakeLock: {
      async request() {
        if (refuse) throw new Error("NotAllowedError");
        const lock = {
          released: false,
          async release() {
            lock.released = true;
          },
        };
        locks.push(lock);
        return lock;
      },
    },
  });
});
afterEach(() => void vi.unstubAllGlobals());

/** The page is hidden (the browser drops the lock) or shown */
function setHidden(hidden: boolean) {
  doc.hidden = hidden;
  if (hidden) for (const l of locks) l.released = true;
  doc.dispatchEvent(new Event("visibilitychange"));
}

describe("keepAwake", () => {
  it("holds one lock, takes it again when the page comes back, and lets go when done", async () => {
    const stop = keepAwake();
    await settle();
    doc.dispatchEvent(new Event("click"));
    await settle();
    expect(locks).toHaveLength(1);
    setHidden(true);
    await settle();
    expect(held()).toBe(0);
    setHidden(false);
    await settle();
    expect(held()).toBe(1);
    stop();
    expect(held()).toBe(0);
    setHidden(false);
    await settle();
    expect(held()).toBe(0);
  });
  it("asks again on a tap after being refused", async () => {
    refuse = true;
    const stop = keepAwake();
    await settle();
    refuse = false;
    doc.dispatchEvent(new Event("click"));
    await settle();
    expect(held()).toBe(1);
    stop();
  });
  it("lets go of a lock granted after it was done", async () => {
    keepAwake()();
    await settle();
    expect(held()).toBe(0);
  });
  it("does nothing in a browser without wake locks", () => {
    vi.stubGlobal("navigator", {});
    expect(() => keepAwake()()).not.toThrow();
  });
});
