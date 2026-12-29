// Reading `window.localStorage` can itself throw, so it is reached only inside the guarded calls.
export const bestEffortStorage = (reach) => ({
  getItem(key) {
    try {
      return reach().getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      reach().setItem(key, value);
    } catch {}
  },
});

export function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}
