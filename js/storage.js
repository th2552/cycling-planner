// Reading `window.localStorage` can itself throw, so it is reached only inside the guarded calls.
export const bestEffortStorage = (reach) => {
  const attempt = (use, failed) => {
    try {
      return use(reach());
    } catch {
      return failed;
    }
  };
  return {
    keys: () => attempt((storage) => Object.keys(storage), null),
    getItem: (key) => attempt((storage) => storage.getItem(key), null),
    setItem: (key, value) => attempt((storage) => { storage.setItem(key, value); return true; }, false),
    removeItem: (key) => attempt((storage) => { storage.removeItem(key); return true; }, false),
  };
};

export function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}
