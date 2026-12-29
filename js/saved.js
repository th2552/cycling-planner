import { validPlace } from './geo.js';
import { KINDS } from './routing.js';
import { validSettings } from './settings.js';
import { readJson } from './storage.js';

const PREFIX = 'cycling-planner-saved:';
export const STATUSES = ['new', 'verified'];

const listOf = (valid) => (list) => Array.isArray(list) && list.every(valid);
const validLine = listOf((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
const validParts = listOf((p) => KINDS.includes(p?.kind) && Number.isFinite(p.distance) && validLine(p.coords));
const validRoute = (r) => validLine(r?.coords) && r.coords.length > 0 && Number.isFinite(r.length) && r.length >= 0 && validParts(r.parts);
const validSpot = (s) => validPlace(s) && typeof s.type === 'string' && Number.isFinite(s.racks) && typeof s.sheltered === 'boolean';
const validStops = listOf((s) => validSpot(s?.spot) && Number.isFinite(s.along) && Number.isFinite(s.detour));
const validTrip = (t) => validSettings(t) && validPlace(t.start) && validPlace(t.end) && validRoute(t.route) && validStops(t.stops);
const validTime = (ms) => typeof ms === 'number' && !Number.isNaN(new Date(ms).getTime());
const validSaved = (s) => typeof s?.id === 'string' && validTime(s.savedAt) && STATUSES.includes(s.status)
  && typeof s.notes === 'string' && validTrip(s.trip);

const write = (storage, saved) => storage.setItem(PREFIX + saved.id, JSON.stringify(saved));

function withoutTimes({ start, end, mode, speedKmh, intervalMin, maxDetourM, breakMin, route, stops }) {
  return {
    start, end, mode, speedKmh, intervalMin, maxDetourM, breakMin,
    route: { coords: route.coords, length: route.length, parts: route.parts },
    stops: stops.map(({ spot, detour, along }) => ({ spot, detour, along })),
  };
}

export function saveRoute(storage, plan, savedAt) {
  const saved = { id: `${savedAt}-${Math.random().toString(36).slice(2)}`, savedAt, status: 'new', notes: '', trip: withoutTimes(plan) };
  return write(storage, saved) ? saved.id : null;
}

export function updateRoute(storage, id, changes) {
  const saved = readJson(storage, PREFIX + id);
  return saved !== null && write(storage, { ...saved, ...changes });
}

export const deleteRoute = (storage, id) => storage.removeItem(PREFIX + id);

export function loadSaved(storage) {
  const keys = storage.keys();
  if (keys === null) return null;
  return keys
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => readJson(storage, key))
    .filter(validSaved)
    .sort((a, b) => b.savedAt - a.savedAt);
}
