import { validPlace } from './geo.js';
import { validSettings } from './settings.js';
import { readJson } from './storage.js';

const KEY = 'cycling-planner-history';
const LIMIT = 3;

const validSearch = (s) => validPlace(s?.start) && validPlace(s.end) && validSettings(s.settings);

const identity = ({ start, end, settings }) =>
  [start.lat, start.lon, end.lat, end.lon, settings.mode, settings.speedKmh, settings.intervalMin, settings.maxDetourM, settings.breakMin].join();

export function addSearch(history, search) {
  return [search, ...history.filter((s) => identity(s) !== identity(search))].slice(0, LIMIT);
}

export function loadHistory(storage) {
  const saved = readJson(storage, KEY);
  return Array.isArray(saved) ? saved.filter(validSearch).slice(0, LIMIT) : [];
}

export function saveHistory(storage, history) {
  storage.setItem(KEY, JSON.stringify(history));
}
