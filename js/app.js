import * as L from '../vendor/leaflet/leaflet.js';
import { translator } from './i18n.js';
import { bestEffortStorage } from './storage.js';
import { LIMITS, loadSettings, saveSettings } from './settings.js';
import { createRouter, KINDS, RouteError } from './routing.js';
import { addSearch, loadHistory, saveHistory } from './history.js';
import { deleteRoute, loadSaved, saveRoute, updateRoute } from './saved.js';
import { loadParking, nextRefresh } from './parking.js';
import { planAt, planRide } from './planner.js';
import { fetchForecast, rainOnRoute } from './weather.js';
import { findPosition } from './locate.js';
import { matchStations, searchPlaces } from './geocode.js';
import { fileName, toGpx, toKml } from './export.js';
import { clock, day, fromInput, longDay } from './time.js';

const SINGAPORE = [[1.2, 103.6], [1.48, 104.05]];
const SEARCH_DELAY_MS = 300;
const DOUBLE_TAP_MS = 300;
const COLOURS = { cycle: '#0a7d4b', foot: '#e0a100', service: '#7b6fd0', road: '#d2452f', steps: '#7a3b1d' };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const get = (url, options) => fetch(url, options);

const storage = bestEffortStorage(() => localStorage);
const LANGUAGE_KEY = 'cycling-planner-language';
const NOW = null;
const LOCATION_TEXT = { finding: 'locating', rough: 'locationRough', denied: 'locationDenied', unavailable: 'locationUnavailable' };
const VIEW = {
  idle: () => ({ status: 'idle' }),
  planning: (abort) => ({ status: 'planning', abort }),
  ready: (plan, savedId = null) => ({ status: 'ready', plan, savedId, unsavedNotes: null, storeErrorKey: null, rain: null, editing: false }),
};

const state = {
  language: storage.getItem(LANGUAGE_KEY) ?? (navigator.language.startsWith('zh') ? 'zh' : 'en'),
  places: { start: null, end: null },
  departure: NOW,
  picking: null,
  location: { start: null, end: null },
  fullscreen: false,
  history: loadHistory(storage),
  saved: loadSaved(storage) ?? [],
  view: VIEW.idle(),
  errorKey: null,
};
let t = translator(state.language);

const form = $('#form');
const inputs = { start: $('#start'), end: $('#end') };
async function loadProfile(mode) {
  const response = await get(`profiles/mode-${mode}.brf`);
  if (!response.ok) throw new RouteError('server', `profile ${response.status}`);
  return response.text();
}
const router = createRouter({ fetch: get, loadProfile });
const parking = loadParking(get);
parking.catch(() => {});
const stations = get('data/stations.json').then((response) => response.json()).catch(() => []);

const map = L.map('map', { zoomControl: false }).fitBounds(SINGAPORE);
L.control.zoom({ position: 'topright' }).addTo(map);
L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', {
  minZoom: 10, maxZoom: 19, detectRetina: true,
  attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" alt=""/> <a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener">OneMap</a> &copy; contributors | <a href="https://www.sla.gov.sg/" target="_blank" rel="noopener">Singapore Land Authority</a> | Routes: BRouter, search: Photon, &copy; OpenStreetMap contributors',
}).addTo(map);
const FullscreenButton = L.Control.extend({
  onAdd() {
    const button = el('button', { type: 'button', id: 'fullscreen' });
    L.DomEvent.disableClickPropagation(button);
    button.addEventListener('click', () => setFullscreen(!state.fullscreen));
    return button;
  },
});
new FullscreenButton({ position: 'topright' }).addTo(map);
const routeLayer = L.layerGroup().addTo(map);
const placeLayer = L.layerGroup().addTo(map);
const pin = (label, kind = '') => L.divIcon({ className: '', html: `<span class="pin ${kind}">${label}</span>`, iconSize: [26, 26] });

// iPhone Safari has no Fullscreen API for a map, so the map fills the page instead. That works everywhere.
function setFullscreen(on) {
  state.fullscreen = on;
  document.body.classList.toggle('fullscreen', on);
  $('main').inert = on;
  map.invalidateSize();
  if (!on && state.view.status === 'ready') fitRoute(state.view.plan);
  render();
}

function drawPlaces() {
  placeLayer.clearLayers();
  for (const [which, label] of [['start', 'A'], ['end', 'B']]) {
    const place = state.places[which];
    if (place) L.marker([place.lat, place.lon], { icon: pin(label, which), title: place.name, zIndexOffset: 500 }).addTo(placeLayer);
  }
}

const lineOf = (plan) => plan.route.coords.map(([lon, lat]) => [lat, lon]);
const fitRoute = (plan) => map.fitBounds(L.latLngBounds(lineOf(plan)), { paddingTopLeft: [30, 30], paddingBottomRight: [30, 60] });

function drawPlan(plan) {
  routeLayer.clearLayers();
  L.polyline(lineOf(plan), { color: '#fff', weight: 9 }).addTo(routeLayer);
  for (const part of plan.route.parts) {
    L.polyline(part.coords.map(([lon, lat]) => [lat, lon]), { color: COLOURS[part.kind], weight: 5 }).addTo(routeLayer);
  }
  plan.stops.forEach((stop, i) => {
    L.marker([stop.spot.lat, stop.spot.lon], { icon: pin(i + 1), title: stop.spot.name }).addTo(routeLayer);
  });
  fitRoute(plan);
}

function setPlace(which, place) {
  state.places[which] = place;
  setLocation(which, null);
  inputs[which].value = place?.name ?? '';
  drawPlaces();
  const chosen = Object.values(state.places).filter(Boolean);
  if (chosen.length === 2) map.fitBounds(chosen.map((p) => [p.lat, p.lon]), { paddingTopLeft: [30, 30], paddingBottomRight: [30, 60] });
  else if (place) map.setView([place.lat, place.lon], 16);
}

const describePicking = () => {
  if (state.picking) $('#pick-hint span').textContent = t('pickHint', { which: t(state.picking) });
};

function setPicking(which) {
  state.picking = which;
  document.body.classList.toggle('picking', which !== null);
  $('#pick-hint').hidden = which === null;
  if (which) {
    setLocation(which, null);
    describePicking();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

const pinned = (label, lat, lon) => ({ name: `${t(label)} (${lat.toFixed(5)}, ${lon.toFixed(5)})`, lat, lon });

function placeOnMap(latlng) {
  const which = state.picking ?? Object.keys(state.places).find((w) => state.places[w] === null && !isLocating(w));
  if (!which) return;
  setPicking(null);
  setPlace(which, pinned('droppedPin', latlng.lat, latlng.lng));
}

let pendingTap = null;
map.on('click', ({ latlng }) => {
  const isDoubleTap = pendingTap !== null;
  clearTimeout(pendingTap);
  pendingTap = isDoubleTap ? null : setTimeout(() => {
    pendingTap = null;
    placeOnMap(latlng);
  }, DOUBLE_TAP_MS);
});

const isLocating = (which) => state.location[which]?.status === 'finding';

function setLocation(which, location) {
  state.location[which] = location;
  renderLocation(which);
}

function renderLocation(which) {
  const location = state.location[which];
  const field = $(`.place[data-which=${which}]`);
  field.classList.toggle('locating', isLocating(which));
  const note = $('.place-note', field);
  note.classList.toggle('warn', location !== null && !isLocating(which));
  note.textContent = location ? t(LOCATION_TEXT[location.status], location) : '';
}

async function locate(which) {
  const request = { status: 'finding' };
  setPicking(null);
  setLocation(which, request);
  const found = await findPosition(navigator.geolocation);
  const target = Object.keys(state.location).find((w) => state.location[w] === request);
  if (!target) return;
  if (found.status === 'found') {
    setPlace(target, pinned('myLocation', found.lat, found.lon));
    if (found.roughM) setLocation(target, { status: 'rough', metres: found.roughM });
  } else {
    setLocation(target, found);
    if (state.fullscreen) setFullscreen(false);
  }
  state.errorKey = null;
  render();
  if (state.location[target]) $(`[data-which=${target}] .place-note`).scrollIntoView({ block: 'nearest' });
}

function setUpSearch(which) {
  const input = inputs[which];
  const list = $(`#${which}-list`);
  let timer;
  let abort;
  let active = -1;

  const close = () => {
    clearTimeout(timer);
    abort?.abort();
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const show = (...items) => {
    active = -1;
    list.replaceChildren(...items);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const option = (place, i) => {
    const item = el('li', { id: `${which}-${i}` }, place.name, el('small', { textContent: place.address }));
    item.setAttribute('role', 'option');
    item.addEventListener('mousedown', (event) => event.preventDefault());
    item.addEventListener('click', () => { close(); setPlace(which, place); });
    return item;
  };
  const search = async (text) => {
    abort = new AbortController();
    const { signal } = abort;
    const local = matchStations(await stations, text);
    if (signal.aborted) return;
    if (local.length > 0) show(...local.map(option));
    try {
      const places = [...local, ...await searchPlaces(text, get, signal)];
      if (!signal.aborted) show(...(places.length > 0 ? places.map(option) : [el('li', { textContent: t('noResults') })]));
    } catch {
      if (!signal.aborted && local.length === 0) show(el('li', { textContent: t('searchFailed') }));
    }
  };

  const searchSoon = () => {
    close();
    const text = input.value.trim();
    if (state.places[which] === null && text.length >= 2) timer = setTimeout(search, SEARCH_DELAY_MS, text);
  };

  input.addEventListener('input', () => {
    state.places[which] = null;
    setLocation(which, null);
    drawPlaces();
    searchSoon();
  });
  input.addEventListener('focus', searchSoon);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    const options = $$('[role=option]', list);
    if (event.key === 'Escape') close();
    if (list.hidden || options.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = (active + (event.key === 'ArrowDown' ? 1 : options.length - Math.min(active, 0) - 1) + options.length) % options.length;
      options.forEach((o, i) => o.setAttribute('aria-selected', String(i === active)));
      options[active].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', options[active].id);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      options[Math.max(active, 0)].click();
    }
  });
}

function fillSettings(settings) {
  for (const key of Object.keys(LIMITS)) form.elements[key].value = settings[key];
  form.elements.mode.value = settings.mode;
}

function readSettings() {
  const settings = { mode: form.elements.mode.value };
  let ok = true;
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const value = form.elements[key].valueAsNumber;
    const valid = value >= min && value <= max;
    form.elements[key].setAttribute('aria-invalid', String(!valid));
    settings[key] = value;
    ok &&= valid;
  }
  const validDeparture = !Number.isNaN(state.departure);
  form.elements.departure.setAttribute('aria-invalid', String(!validDeparture));
  ok &&= validDeparture;
  return ok ? settings : null;
}

function setDeparture(time) {
  state.departure = time;
  if (time === NOW) form.elements.departure.value = '';
  describeSettings();
}

function describeSettings() {
  const s = readSettings();
  if (!s) return;
  const when = state.departure === NOW ? t('now') : `${day(state.departure)} ${clock(state.departure)}`;
  $('#settings-summary').textContent = `${s.speedKmh} km/h · ${t('interval')} ${s.intervalMin} · ${t('break')} ${s.breakMin} · ${when}`;
}

function showErrorInForm(errorKey) {
  state.errorKey = errorKey;
  if (state.fullscreen) setFullscreen(false);
  else render();
  $('#error').scrollIntoView({ block: 'nearest' });
}

function setView(view) {
  if (state.view.status === 'planning') state.view.abort.abort();
  state.view = view;
  render();
}

async function showRide(view) {
  state.location = { start: null, end: null };
  setView(view);
  drawPlan(view.plan);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const { route, departure, schedule } = view.plan;
  view.rain = await fetchForecast(get)
    .then((forecast) => rainOnRoute(route, { departure, eta: schedule.eta }, forecast))
    .catch(() => ({ status: 'unavailable' }));
  if (state.view === view) render();
}

function leaveForm() {
  setPicking(null);
  state.location = { start: null, end: null };
  state.errorKey = null;
}

async function plan() {
  const settings = readSettings();
  if (!settings) {
    $('details').open = true;
    return showErrorInForm('badSettings');
  }
  if (Object.keys(state.location).some(isLocating)) return showErrorInForm('stillLocating');
  const { start, end } = state.places;
  if (!start || !end) return showErrorInForm('needPlaces');
  saveSettings(storage, settings);
  state.history = addSearch(state.history, { start, end, settings });
  saveHistory(storage, state.history);

  const abort = new AbortController();
  leaveForm();
  routeLayer.clearLayers();
  setView(VIEW.planning(abort));
  let next;
  try {
    const { spots } = await parking.catch(() => { throw Object.assign(new Error('parking'), { code: 'parkingFailed' }); });
    const request = { ...settings, start, end, departure: state.departure ?? Date.now() };
    next = VIEW.ready(await planRide(request, { router, parking: spots, signal: abort.signal }));
  } catch (error) {
    if (!error.code || error.name === 'AbortError') console.error(error);
    if (abort.signal.aborted) return;
    setView(VIEW.idle());
    showErrorInForm(typeof error.code === 'string' ? error.code : 'server');
    return;
  }
  if (abort.signal.aborted) return;
  await showRide(next);
}

function fillForm({ start, end }, settings) {
  fillSettings(settings);
  setDeparture(NOW);
  setPlace('start', start);
  setPlace('end', end);
}

function runAgain(search) {
  fillForm(search, search.settings);
  plan();
}

function openSaved({ id, trip }) {
  fillForm(trip, trip);
  leaveForm();
  showRide(VIEW.ready(planAt(trip, Date.now()), id));
}

const shownSaved = () => state.saved.find((s) => s.id === state.view.savedId);

function reloadTrips() {
  state.history = loadHistory(storage);
  state.saved = loadSaved(storage) ?? state.saved;
}

function keepRide() {
  const { view } = state;
  view.savedId = saveRoute(storage, view.plan, Date.now());
  view.storeErrorKey = view.savedId === null ? 'saveFailed' : null;
  reloadTrips();
  renderTrips();
  $('[name=status]:checked')?.focus({ preventScroll: true });
}

function relabel(changes) {
  const { view } = state;
  const labels = view.unsavedNotes === null ? changes : { notes: view.unsavedNotes, ...changes };
  const stored = updateRoute(storage, view.savedId, labels);
  reloadTrips();
  const failed = !stored && shownSaved() !== undefined;
  view.unsavedNotes = failed ? labels.notes ?? null : null;
  view.storeErrorKey = failed ? 'saveFailed' : null;
  renderTrips();
}

function removeSaved({ id, trip }) {
  if (!window.confirm(t('confirmDelete', { trip: tripName(trip) }))) return;
  const deleted = deleteRoute(storage, id);
  if (!deleted && !form.hidden) return showErrorInForm('deleteFailed');
  reloadTrips();
  if (!deleted) state.view.storeErrorKey = 'deleteFailed';
  if (deleted && state.view.savedId && state.view.unsavedNotes !== null) relabel({});
  else renderTrips();
  const next = form.hidden ? $('#save') : $('#saved li button') ?? $('#plan');
  next.focus({ preventScroll: true });
}

const duration = (min) => {
  const whole = Math.round(min);
  return whole < 60 ? t('minutes', { m: whole }) : t('hours', { h: Math.floor(whole / 60), m: whole % 60 });
};
const percent = (share) => `${share > 0 && share < 0.01 ? '<1' : Math.round(share * 100)}%`;

function rainBanner(rain) {
  if (!rain) return '';
  if (rain.status === 'unavailable') return el('div', { className: 'rain', textContent: t('rainUnavailable') });
  const times = { start: clock(rain.start), end: clock(rain.end) };
  if (rain.status === 'outside') return el('div', { className: 'rain', textContent: t('outside', times) });
  const banner = el('div', { className: rain.status === 'rain' ? 'rain wet' : 'rain' }, el('b', { textContent: t(rain.status === 'dry' && rain.partial ? 'dryPartly' : rain.status) }));
  if (rain.areas.length > 0) banner.append(el('ul', {}, ...rain.areas.map((a) => el('li', { textContent: `${a.name}: ${t.forecast(a.forecast)}` }))));
  banner.append(el('small', { textContent: t('period', times) }));
  return banner;
}

function surfaceSection({ shares, crossings }) {
  const used = KINDS.filter((k) => shares[k] > 0);
  const bar = el('div', { className: 'bar' }, ...used.map((k) => {
    const piece = el('span');
    piece.style.cssText = `flex:${shares[k]};background:${COLOURS[k]}`;
    return piece;
  }));
  const legend = el('ul', { className: 'legend' }, ...used.map((k) => {
    const swatch = el('i');
    swatch.style.background = COLOURS[k];
    const item = el('li', {}, swatch, `${t(k)} ${percent(shares[k])}`);
    item.dataset.kind = k;
    return item;
  }));
  return [el('h2', { textContent: t('surface') }), bar, legend, el('p', { className: 'note', textContent: t('crossings', { n: crossings }) })];
}

function timeline(plan) {
  const { schedule, stops, intervalMin } = plan;
  const entry = (label, kind, title, ...lines) => el('li', {}, el('span', { className: `pin ${kind}`, textContent: label }), title, ...lines.filter(Boolean));
  const line = (textContent, className = '') => el('div', { textContent, className });
  return el('ol', { className: 'timeline' },
    entry('A', 'start', el('b', { textContent: plan.start.name }), line(t('leave', { time: clock(plan.departure) }))),
    ...stops.map((stop, i) => {
      const { spot } = stop;
      const name = el('button', { type: 'button', textContent: spot.name });
      name.addEventListener('click', () => {
        map.setView([spot.lat, spot.lon], 18);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      return entry(i + 1, 'stop', name,
        line(t('arriveDepart', { arrive: clock(stop.arrive), depart: clock(stop.depart) })),
        line(t('stopMeta', { type: t.rackType(spot.type), racks: spot.racks, shelter: t(spot.sheltered ? 'sheltered' : 'unsheltered'), detour: Math.round(stop.detour) })),
        stop.gapTooLong && line(t('gapLong', { n: intervalMin }), 'warn'));
    }),
    entry('B', 'end', el('b', { textContent: plan.end.name }), line(t('arrive', { time: clock(schedule.eta) })),
      schedule.finalGapTooLong && line(t('finalLong', { n: intervalMin }), 'warn')));
}

function download(plan, extension) {
  const [text, type] = extension === 'gpx'
    ? [toGpx(plan), 'application/gpx+xml'] : [toKml(plan), 'application/vnd.google-earth.kml+xml'];
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: fileName(plan.departure, extension) }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function overviewSections({ plan, rain, editing }) {
  const { schedule, route } = plan;
  const stat = (label, value) => el('div', {}, el('dt', { textContent: t(label) }), el('dd', { textContent: value }));
  const edit = el('button', { type: 'button', id: 'edit', textContent: t('edit') });
  edit.addEventListener('click', () => {
    state.view.editing = true;
    render();
    inputs.start.focus();
  });
  const trip = el('div', { className: 'trip' }, el('div', {},
    el('b', { textContent: tripName(plan) }),
    el('small', { textContent: `${modeName(plan.mode)} · ${plan.speedKmh} km/h` })), edit);
  return [
    editing ? '' : trip,
    el('dl', { className: 'stats' },
      stat('distance', `${km(route)} km`), stat('riding', duration(schedule.ridingMin)),
      stat('total', duration(schedule.totalMin)), stat('eta', clock(schedule.eta))),
    rainBanner(rain),
  ];
}

function detailSections(plan) {
  const exportButton = (extension) => {
    const button = el('button', { type: 'button', textContent: `${t('export')} ${extension.toUpperCase()}` });
    button.addEventListener('click', () => download(plan, extension));
    return button;
  };
  const noStops = plan.schedule.finalGapTooLong ? 'noParking' : 'noStops';
  return [
    ...surfaceSection(plan.surface),
    el('h2', { textContent: t('stops') }),
    plan.stops.length === 0 ? el('p', { className: 'note', textContent: t(noStops) }) : '',
    timeline(plan),
    el('h2', { textContent: t('export') }),
    el('div', { className: 'exports' }, exportButton('gpx'), exportButton('kml')),
    el('p', { className: 'note', textContent: t('exportHint') }),
  ];
}

const modeName = (mode) => t(`mode${mode.toUpperCase()}`);
const statusName = (status) => t(`status${status[0].toUpperCase()}${status.slice(1)}`);
const tripName = ({ start, end }) => `${start.name} → ${end.name}`;
const km = (route) => (route.length / 1000).toFixed(1);

function savedSections() {
  return [
    el('h2', { textContent: t('saved') }),
    el('ul', {}, ...state.saved.map((saved) => {
      const { trip, status, notes, savedAt } = saved;
      const open = el('button', { type: 'button' },
        el('b', { textContent: tripName(trip) }),
        el('span', { className: `status ${status}`, textContent: statusName(status) }),
        el('small', { textContent: t('savedMeta', { mode: modeName(trip.mode), km: km(trip.route), day: longDay(savedAt, state.language) }) }),
        notes.trim() ? el('span', { className: 'note', textContent: notes }) : '');
      open.addEventListener('click', () => openSaved(saved));
      const remove = el('button', { type: 'button', className: 'delete', textContent: t('deleteSaved') });
      remove.setAttribute('aria-label', t('deleteTrip', { trip: tripName(trip) }));
      remove.addEventListener('click', () => removeSaved(saved));
      return el('li', {}, open, remove);
    })),
    el('p', { className: 'note', textContent: t('savedHere') }),
  ];
}

function renderLabels() {
  const saved = shownSaved();
  $('#save').hidden = Boolean(saved);
  $('#labels').hidden = !saved;
  const { storeErrorKey, unsavedNotes } = state.view;
  $('#save-error').hidden = !storeErrorKey;
  $('#save-error').textContent = storeErrorKey ? t(storeErrorKey) : '';
  if (!saved) return;
  for (const radio of $$('[name=status]')) radio.checked = radio.value === saved.status;
  const notes = unsavedNotes ?? saved.notes;
  if ($('#notes').value !== notes) $('#notes').value = notes;
}

function renderTrips() {
  $('#saved').hidden = state.saved.length === 0;
  $('#saved').replaceChildren(...savedSections());
  $('#history').hidden = state.history.length === 0;
  $('#history').replaceChildren(...historySections());
  renderLabels();
}

function historySections() {
  return [
    el('h2', { textContent: t('history') }),
    el('ul', {}, ...state.history.map((search) => {
      const button = el('button', { type: 'button' },
        el('b', { textContent: tripName(search) }),
        el('small', { textContent: t('historyMeta', { ...search.settings, mode: modeName(search.settings.mode) }) }));
      button.addEventListener('click', () => runAgain(search));
      return el('li', {}, button);
    })),
  ];
}

function render() {
  const { view } = state;
  document.documentElement.lang = state.language === 'zh' ? 'zh-CN' : 'en';
  document.title = t('title');
  for (const node of $$('[data-t]')) node.textContent = t(node.dataset.t);
  for (const node of $$('[data-label]')) {
    node.title = t(node.dataset.label);
    node.setAttribute('aria-label', t(node.dataset.label));
  }
  for (const node of $$('[data-placeholder]')) node.placeholder = t(node.dataset.placeholder);
  describeSettings();
  describePicking();
  for (const which of Object.keys(state.location)) renderLocation(which);
  const button = $('#plan');
  button.disabled = view.status === 'planning';
  button.textContent = t(view.status === 'planning' ? 'planning' : 'plan');
  $('#error').textContent = state.errorKey ? t(state.errorKey) : '';
  $('#error').hidden = !state.errorKey;
  form.hidden = view.status === 'ready' && !view.editing;
  const fullscreen = $('#fullscreen');
  fullscreen.title = t(state.fullscreen ? 'exitFullscreen' : 'fullscreen');
  fullscreen.setAttribute('aria-label', fullscreen.title);
  $('#result').hidden = view.status !== 'ready';
  $('#overview').replaceChildren(...(view.status === 'ready' ? overviewSections(view) : []));
  $('#details').replaceChildren(...(view.status === 'ready' ? detailSections(view.plan) : []));
  renderTrips();
}

setUpSearch('start');
setUpSearch('end');
for (const button of $$('[data-act]')) {
  const { which } = button.closest('[data-which]').dataset;
  button.addEventListener('click', () => (button.dataset.act === 'locate' ? locate(which) : setPicking(which)));
}
$('#pick-hint button').addEventListener('click', () => setPicking(null));
$('#swap').addEventListener('click', () => {
  const { places, location } = state;
  const [start, end] = [places.start, places.end];
  const [startLocation, endLocation] = [location.start, location.end];
  setPlace('start', end);
  setPlace('end', start);
  setLocation('start', endLocation);
  setLocation('end', startLocation);
});
$('#language').addEventListener('click', () => {
  state.language = state.language === 'zh' ? 'en' : 'zh';
  t = translator(state.language);
  storage.setItem(LANGUAGE_KEY, state.language);
  render();
  showParkingInfo();
});
$('#save').addEventListener('click', keepRide);
$('#delete').addEventListener('click', () => removeSaved(shownSaved()));
$('#notes').addEventListener('input', ({ target }) => relabel({ notes: target.value }));
$('#labels .modes').addEventListener('click', (event) => {
  const isSecondClickOnSave = event.detail > 1;
  if (isSecondClickOnSave) event.preventDefault();
});
for (const radio of $$('[name=status]')) {
  radio.addEventListener('change', () => relabel({ status: radio.value }));
}
form.elements.departure.addEventListener('change', (event) => {
  setDeparture(event.target.value ? fromInput(event.target.value) : NOW);
});
$('#now').addEventListener('click', () => setDeparture(NOW));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.fullscreen) setFullscreen(false);
});
form.addEventListener('input', describeSettings);
window.addEventListener('storage', () => {
  reloadTrips();
  renderTrips();
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  plan();
});

const showParkingInfo = () => parking.then(
  ({ source, updated }) => {
    const next = nextRefresh(Date.now());
    $('#parking-info').replaceChildren(
      el('p', { textContent: t('parkingInfo', { source, updated: longDay(Date.parse(updated), state.language) }) }),
      el('p', { textContent: t('nextUpdate', { day: longDay(next, state.language), time: clock(next) }) }),
    );
  },
  () => { $('#parking-info').textContent = t('parkingFailed'); },
);

fillSettings(loadSettings(storage));
render();
showParkingInfo();
