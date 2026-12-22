// Keeps the screen from sleeping (the Screen Wake Lock API; without it, does nothing).

/**
 * Keeps the screen on until the function it returns is called. The browser drops the lock whenever the page is
 * hidden, so it's asked for again when the page shows, and on a tap, since Safari can refuse it without one.
 */
export function keepAwake(): () => void {
  if (!("wakeLock" in navigator)) return () => {};
  let lock: WakeLockSentinel | null = null;
  let asking = false;
  let done = false;

  async function ask() {
    if (done || asking || document.hidden || (lock && !lock.released)) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (done) void got.release();
      else lock = got;
    } catch {
      // Refused (low battery, or no tap yet): the next tap asks again
    } finally {
      asking = false;
    }
  }
  document.addEventListener("visibilitychange", ask);
  document.addEventListener("click", ask);
  void ask();

  return () => {
    done = true;
    document.removeEventListener("visibilitychange", ask);
    document.removeEventListener("click", ask);
    void lock?.release();
    lock = null;
  };
}
