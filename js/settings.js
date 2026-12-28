const KEY = 'cycling-planner';

export const DEFAULTS = { mode: 'c', speedKmh: 10, intervalMin: 30, maxDetourM: 150, breakMin: 5 };
export const LIMITS = { speedKmh: [3, 60], intervalMin: [5, 240], maxDetourM: [20, 1000], breakMin: [0, 120] };

const valid = {
  mode: (v) => ['a', 'b', 'c'].includes(v),
  ...Object.fromEntries(Object.entries(LIMITS).map(([key, [min, max]]) => [key, (v) => typeof v === 'number' && v >= min && v <= max])),
};

export const validSettings = (settings) => Object.keys(DEFAULTS).every((key) => valid[key](settings?.[key]));

export function loadSettings(storage) {
  let saved = {};
  try {
    saved = JSON.parse(storage.getItem(KEY)) ?? {};
  } catch {
    return { ...DEFAULTS };
  }
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [key, valid[key](saved[key]) ? saved[key] : fallback]));
}

export function saveSettings(storage, settings) {
  try {
    storage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can refuse storage. The app works without it.
  }
}
