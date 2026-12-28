import { validSettings } from './settings.js';

const KEY = 'cycling-planner-history';
const LIMIT = 3;

const validPlace = (p) => typeof p?.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon);
const validSearch = (s) => validPlace(s?.start) && validPlace(s.end) && validSettings(s.settings);

const identity = ({ start, end, settings }) =>
  [start.lat, start.lon, end.lat, end.lon, settings.mode, settings.speedKmh, settings.intervalMin, settings.maxDetourM, settings.breakMin].join();

export function addSearch(history, search) {
  return [search, ...history.filter((s) => identity(s) !== identity(search))].slice(0, LIMIT);
}

export function loadHistory(storage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    return Array.isArray(saved) ? saved.filter(validSearch).slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveHistory(storage, history) {
  try {
    storage.setItem(KEY, JSON.stringify(history));
  } catch {
    // Private browsing can refuse storage. The history then lasts until the page is closed.
  }
}
