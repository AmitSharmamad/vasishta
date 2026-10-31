// The browser's keys are namespaced `vasishta:`. They were `vellum:` until
// 2026-08-26; a first read under the new name moves the old value across, so
// a rename never costs anyone their nav state, prefs, or chat history.
const LEGACY = /^vasishta:/;

/** Returns `key` after moving its `vellum:` twin under it, once. */
export function migrated(key: string): string {
  try {
    if (localStorage.getItem(key) === null) {
      const old = key.replace(LEGACY, "vellum:");
      const value = old !== key ? localStorage.getItem(old) : null;
      if (value !== null) {
        localStorage.setItem(key, value);
        localStorage.removeItem(old);
      }
    }
  } catch {
    /* storage unavailable — nothing to move */
  }
  return key;
}
