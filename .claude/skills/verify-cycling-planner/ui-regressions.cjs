#!/usr/bin/env node
const { parseArgs } = require('node:util');
const { chromium } = require('playwright');

const { values: args } = parseArgs({ options: { url: { type: 'string', default: 'http://localhost:8080/' } } });
const settings = { mode: 'c', speedKmh: 10, intervalMin: 240, maxDetourM: 150, breakMin: 5 };
const place = (name, lat, lon) => ({ name, lat, lon });
const long = { start: place('Woodlands', 1.437, 103.786), end: place('HarbourFront', 1.2653, 103.822), settings };
const west = { start: place('Boon Lay', 1.3386, 103.706), end: place('Lakeside', 1.3443, 103.7209), settings };
const cors = { 'access-control-allow-origin': '*' };
let failed = 0;
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failed++;
};

async function open(browser, history = [], { fail = false, forecast = null, language = 'en-SG', metres = 20000 } = {}) {
  const { brouterResponse } = await import('../../../tests/helpers.js');
  const context = await browser.newContext({ viewport: { width: 380, height: 800 }, isMobile: true, hasTouch: true, locale: language });
  await context.addInitScript((h) => {
    if (localStorage.length === 0) localStorage.setItem('cycling-planner-history', JSON.stringify(h));
  }, history);
  await context.route(/photon|onemap|data\.gov\.sg/, (r) => r.fulfill({ status: 500, headers: cors, body: '' }));
  if (forecast) await context.route(/two-hr-forecast/, (r) => r.fulfill({ headers: cors, json: forecast }));
  await context.route(/brouter\.de/, async (r) => {
    if (r.request().method() === 'POST') return r.fulfill({ headers: cors, json: { profileid: 'x' } });
    await new Promise((done) => setTimeout(done, 400));
    if (fail) return r.fulfill({ status: 400, headers: cors, body: 'no track found' });
    const points = new URL(r.request().url()).searchParams.get('lonlats').split('|').map((p) => p.split(',').map(Number));
    return r.fulfill({ headers: cors, json: brouterResponse(points, [{ end: points.length - 1, distance: metres, tags: 'highway=cycleway' }]) });
  });
  const page = await context.newPage();
  await page.goto(args.url);
  await page.locator('#parking-info p').first().waitFor();
  return page;
}
const rerun = (page, i = 0) => page.locator('#history button').nth(i).click();
const onTop = (page, selector) => page.evaluate((s) => {
  const node = document.querySelector(s);
  node.scrollIntoView({ block: 'nearest' });
  const r = node.getBoundingClientRect();
  return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
}, selector);
const pinsVisible = (page) => page.evaluate(() => {
  const bottom = document.querySelector('main').getBoundingClientRect().top;
  return [...document.querySelectorAll('.leaflet-marker-icon')].every((p) => {
    const r = p.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= bottom;
  });
});

(async () => {
  const browser = await chromium.launch();

  let page = await open(browser, [long], { fail: true });
  await rerun(page);
  await page.locator('#fullscreen').click();
  await page.locator('#error:not([hidden])').waitFor({ state: 'attached' });
  await page.waitForTimeout(600);
  check(await onTop(page, '#error'), 'a failure during full screen can be read');

  page = await open(browser);
  await page.locator('#plan').click();
  await page.locator('#fullscreen').click();
  await page.locator('#fullscreen').click();
  check(await page.locator('#error').isVisible(), 'a form error is still there after full screen');

  page = await open(browser, [long]);
  await rerun(page);
  await page.locator('#fullscreen').click();
  await page.locator('#result .stats').waitFor({ state: 'attached' });
  await page.waitForTimeout(600);
  await page.locator('#fullscreen').click();
  await page.waitForTimeout(600);
  check(await pinsVisible(page), 'a route planned in full screen fits the small map afterwards');

  const variants = [30, 20, 10].map((intervalMin) => ({ ...west, settings: { ...settings, intervalMin } }));
  page = await open(browser, variants);
  check(new Set(await page.locator('#history button').allInnerTexts()).size === 3, 'searches that differ only in the interval look different');

  page = await open(browser, [west]);
  await page.locator('[data-which=start] [data-act=pick]').click();
  await rerun(page);
  await page.locator('#result .stats').waitFor();
  check(!(await page.locator('#pick-hint').isVisible()), 'running a search ends picking on the map');

  page = await open(browser, [west]);
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (done) => setTimeout(done, 1500, { coords: { latitude: 1.4, longitude: 103.8 } });
  });
  await page.locator('[data-which=start] [data-act=locate]').click();
  await rerun(page);
  await page.waitForTimeout(2000);
  check(await page.locator('#start').inputValue() === 'Boon Lay', 'a late location does not replace the place of a newer search');

  page = await open(browser, [west]);
  const other = await page.context().newPage();
  await other.goto(args.url);
  await other.evaluate((h) => localStorage.setItem('cycling-planner-history', JSON.stringify(h)), [long, west]);
  await page.waitForTimeout(300);
  check(await page.locator('#history button').count() === 2, 'a search made in another tab appears here');

  page = await open(browser, [west]);
  await page.locator('#fullscreen').click();
  let escaped = false;
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    escaped ||= await page.evaluate(() => document.querySelector('main').contains(document.activeElement));
  }
  check(!escaped, 'full screen keeps the keyboard out of hidden controls');

  page = await open(browser);
  await page.locator('#map').dblclick({ position: { x: 190, y: 150 } });
  await page.waitForTimeout(700);
  check(await page.locator('#start').inputValue() === '' && await page.locator('#end').inputValue() === '', 'a double tap zooms the map and sets no place');
  await page.locator('#map').click({ position: { x: 190, y: 150 } });
  await page.waitForTimeout(600);
  check(/^Dropped pin/.test(await page.locator('#start').inputValue()), 'a single tap still sets a place');

  const tuas = { start: place('Tuas Link', 1.3409, 103.637), end: place('Changi Village', 1.3895, 103.988), settings };
  page = await open(browser, [tuas]);
  await rerun(page);
  await page.locator('#result .stats').waitFor();
  await page.waitForTimeout(800);
  check(await page.evaluate(() => [...document.querySelectorAll('.leaflet-marker-icon')].every((p) => {
    const r = p.getBoundingClientRect();
    return r.left >= 0 && r.right <= document.documentElement.clientWidth;
  })), 'a ride across the island fits the phone');

  page = await open(browser);
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (done) => setTimeout(done, 1200, { coords: { latitude: 1.4, longitude: 103.8 } });
  });
  await page.locator('[data-which=start] [data-act=locate]').click();
  await page.locator('#start').pressSequentially('clementi');
  await page.waitForTimeout(1500);
  check(await page.locator('#start').inputValue() === 'clementi', 'a late location does not replace what is being typed');
  await page.locator('#start').blur();
  await page.locator('#start').click();
  await page.waitForTimeout(700);
  check(await page.locator('#start-list [role=option]').first().isVisible(), 'search results come back when the field is tapped again');

  const answerLocation = (page, answer) => page.evaluate((a) => {
    navigator.geolocation.getCurrentPosition = (done, fail) => {
      if (a.coords) setTimeout(done, 500, a);
      else if (a.code) setTimeout(fail, 500, a);
    };
  }, answer);
  const tapLocate = (page) => page.locator('[data-which=start] [data-act=locate]').tap();
  const startNote = (page) => page.locator('[data-which=start] .place-note');
  const inView = (page, selector) => page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
  }, selector);
  const small = { width: 380, height: 600 };

  page = await open(browser);
  await page.setViewportSize(small);
  await answerLocation(page, { code: 1 });
  await tapLocate(page);
  check(/Finding your location/.test(await startNote(page).textContent()), 'the app says that it is finding the location');
  await page.waitForTimeout(800);
  check(/Location access is off/.test(await startNote(page).textContent()) && await inView(page, '[data-which=start] .place-note'), 'a refused location is explained where the rider tapped');
  await page.locator('#language').click();
  check(/定位未获允许/.test(await startNote(page).textContent()), 'the location message follows the language');
  await answerLocation(page, { coords: { latitude: 1.4, longitude: 103.8, accuracy: 8 } });
  await tapLocate(page);
  await page.waitForTimeout(800);
  check(/^当前位置/.test(await page.locator('#start').inputValue()) && await startNote(page).textContent() === '', 'a location found on a second try clears the message');

  page = await open(browser, [west]);
  await rerun(page);
  await page.locator('#edit').click();
  await answerLocation(page, {});
  await tapLocate(page);
  await page.locator('#plan').click();
  check(/Wait for your location/.test(await page.locator('#error').textContent()), 'planning while the location is awaited does not use the old start');

  const fields = async (page) => [await page.locator('#start').inputValue(), await page.locator('#end').inputValue()].join(' > ');
  const found = { coords: { latitude: 1.4, longitude: 103.8, accuracy: 3200 } };
  const filled = async (answer) => {
    const page = await open(browser, [west]);
    await rerun(page);
    await page.locator('#edit').click();
    await answerLocation(page, answer);
    await tapLocate(page);
    return page;
  };

  page = await filled(found);
  await page.locator('#swap').click();
  await page.waitForTimeout(800);
  check(/^Lakeside > My location/.test(await fields(page)) && /3200 m/.test(await page.locator('[data-which=end] .place-note').textContent()), 'a swap takes the awaited location along');
  await page.locator('#swap').click();
  check(/^My location.* > Lakeside$/.test(await fields(page)) && /3200 m/.test(await startNote(page).textContent()), 'a swap takes the accuracy warning along');

  page = await filled({ code: 1 });
  await page.waitForTimeout(800);
  check(await fields(page) === 'Boon Lay > Lakeside', 'a refused location leaves the chosen start alone');

  page = await filled(found);
  await page.locator('[data-which=start] [data-act=pick]').click();
  await page.waitForTimeout(800);
  check(await fields(page) === 'Boon Lay > Lakeside', 'picking on the map cancels the awaited location');

  page = await open(browser);
  await answerLocation(page, { coords: { latitude: 1.4, longitude: 103.8, accuracy: 8 } });
  await tapLocate(page);
  await page.locator('#map').click({ position: { x: 190, y: 150 } });
  await page.waitForTimeout(800);
  check(/^My location.* > Dropped pin/.test(await fields(page)), 'a map tap while the start is located sets the end');

  page = await open(browser);
  await answerLocation(page, { code: 1 });
  await tapLocate(page);
  await page.locator('#fullscreen').click();
  await page.waitForTimeout(800);
  check(await onTop(page, '[data-which=start] .place-note'), 'a refused location can be read after full screen');

  page = await open(browser);
  await page.setViewportSize(small);
  await answerLocation(page, { code: 1 });
  await tapLocate(page);
  await page.locator('[data-which=end] [data-act=locate]').tap();
  await page.waitForTimeout(800);
  check(await inView(page, '[data-which=end] .place-note') && await onTop(page, '[data-which=end] .place-note'), 'a refused location at the end is scrolled into view');

  page = await open(browser, [west]);
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (done) => setTimeout(done, 2500, { coords: { latitude: 1.4, longitude: 103.8, accuracy: 8 } });
  });
  await rerun(page);
  await tapLocate(page);
  await page.locator('#result .stats').waitFor();
  await page.waitForTimeout(2600);
  check(await fields(page) === 'Boon Lay > Lakeside', 'a late location does not change the ride on screen');

  page = await open(browser);
  await page.setViewportSize(small);
  await page.locator('#plan').click();
  await page.waitForTimeout(300);
  check(await inView(page, '#error'), 'an error below the Plan button is scrolled into view');

  page = await open(browser, [west]);
  await page.context().setOffline(true);
  await page.context().route(/mode-.*brf/, (r) => r.abort('internetdisconnected'));
  await rerun(page);
  await page.locator('#error:not([hidden])').waitFor();
  check(/cannot be reached/.test(await page.locator('#error').textContent()), 'without a connection the app says so');

  page = await open(browser, [west]);
  await page.locator('summary').click();
  await page.evaluate(() => {
    const input = document.querySelector('[name=departure]');
    Object.defineProperty(input, 'value', { value: '202708-01-01T00:08', configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#plan').click();
  check(/highlighted settings/.test(await page.locator('#error').textContent()), 'an impossible departure year is reported');

  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const forecast = { data: {
    area_metadata: [{ name: 'Boon Lay', label_location: { latitude: 1.33, longitude: 103.71 } }],
    items: [{ valid_period: { start: iso(now - 6e6), end: iso(now + 6e5) }, forecasts: [{ area: 'Boon Lay', forecast: 'Heavy Thundery Showers' }] }],
  } };
  page = await open(browser, [{ ...west, settings: { ...settings, speedKmh: 3 } }], { forecast, language: 'zh-CN' });
  await rerun(page);
  await page.locator('.rain.wet').waitFor();
  check(/强雷阵雨/.test(await page.locator('.rain').innerText()), 'the rain warning is in Chinese');
  page = await open(browser, [{ ...west, settings: { ...settings, speedKmh: 3, intervalMin: 30 } }], { language: 'zh-CN', metres: 61000 });
  await rerun(page);
  await page.locator('#result .stats').waitFor();
  check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'a long ride does not overflow the phone in Chinese');
  forecast.data.items[0].forecasts[0].forecast = 'Cloudy';
  page = await open(browser, [{ ...west, settings: { ...settings, speedKmh: 3 } }], { forecast });
  await rerun(page);
  await page.locator('.rain').waitFor();
  check(/only part of the ride/.test(await page.locator('.rain').innerText()), 'a forecast that ends during the ride says so');

  page = await open(browser);
  await page.locator('[data-which=start] [data-act=pick]').click();
  await page.locator('#language').click();
  check(/^点击地图/.test(await page.locator('#pick-hint span').textContent()), 'the hint on the map follows the language');

  const saveRide = async (page) => {
    await rerun(page);
    await page.locator('#save').click();
  };
  const reopen = async (page) => {
    await page.reload();
    await page.locator('#saved li button').first().click();
    await page.locator('#result .stats').waitFor();
  };
  page = await open(browser, [west]);
  await saveRide(page);
  check(await page.locator('[name=status][value=new]').isChecked(), 'a route just saved is new');
  await page.locator('.modes label:has([value=verified])').click();
  await page.locator('#notes').pressSequentially('Stairs at the <b>bridge</b>');
  await page.context().route(/brouter\.de/, (r) => r.abort());
  await reopen(page);
  check(await page.locator('[name=status][value=verified]').isChecked() && await page.locator('#notes').inputValue() === 'Stairs at the <b>bridge</b>', 'state and notes are there after a reload');
  check(await page.locator('.leaflet-overlay-pane path').count() > 0 && await page.locator('.stats dd').first().textContent() === '20.0 km', 'a saved route opens without the route server');
  check(await page.locator('#start').inputValue() === 'Boon Lay' && await page.locator('#end').inputValue() === 'Lakeside', 'opening a saved route fills the form for later changes');

  page = await open(browser, [west], { forecast });
  let answerForecast;
  const asked = new Promise((resolve) => { answerForecast = resolve; });
  await page.context().route(/two-hr-forecast/, async (r) => { await asked; await r.fulfill({ headers: cors, json: forecast }); });
  await saveRide(page);
  await page.locator('#notes').pressSequentially('half a ');
  answerForecast();
  await page.locator('.rain').waitFor();
  await page.keyboard.type('note');
  check(await page.locator('#notes').inputValue() === 'half a note', 'the rain answer does not interrupt typing a note');

  page = await open(browser, [west]);
  await saveRide(page);
  page.once('dialog', (d) => d.dismiss());
  await page.locator('#delete').click();
  check(await page.locator('#labels').isVisible(), 'cancelling a delete keeps the route');
  page.once('dialog', (d) => d.accept());
  await page.locator('#delete').click();
  check(await page.locator('#save').isVisible() && await page.locator('#result .stats').isVisible(), 'a deleted route stays on screen and can be saved again');
  await page.reload();
  check(await page.locator('#saved li').count() === 0, 'a deleted route is gone after a reload');

  page = await open(browser, [west]);
  await rerun(page);
  await page.locator('#save').waitFor();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; });
  await page.locator('#save').click();
  check(await page.locator('#save-error').isVisible() && await page.locator('#save').isVisible(), 'a full browser storage is reported and the route is not shown as saved');

  page = await open(browser, [west]);
  await saveRide(page);
  const second = await page.context().newPage();
  await second.goto(args.url);
  second.once('dialog', (d) => d.accept());
  await second.locator('#saved .delete').click();
  await page.locator('#save').waitFor();
  check(!(await page.locator('#labels').isVisible()), 'a route deleted in another tab can be saved again here');

  page = await open(browser, [west]);
  await saveRide(page);
  await page.locator('#notes').pressSequentially('Old');
  const tabB = await page.context().newPage();
  await tabB.goto(args.url);
  await tabB.locator('#saved li button').first().click();
  await tabB.locator('#notes').press('End');
  await tabB.locator('#notes').pressSequentially(' and gate');
  await page.waitForTimeout(300);
  await page.locator('#notes').press('End');
  await page.keyboard.type('!');
  check(await page.locator('#notes').inputValue() === 'Old and gate!', 'typing in one tab keeps the note written in another');

  const breakStorage = (page, method) => page.evaluate((m) => {
    window.original = Storage.prototype[m];
    Storage.prototype[m] = () => { throw new Error('QuotaExceededError'); };
  }, method);
  page = await open(browser, [west]);
  await saveRide(page);
  await page.locator('#edit').click();
  await page.locator('#plan').click();
  await page.locator('#save').click();
  await breakStorage(page, 'setItem');
  await page.locator('#notes').pressSequentially('gate');
  await page.locator('#language').click();
  await page.locator('.modes label:has([value=verified])').click();
  check(await page.locator('#notes').inputValue() === 'gate' && await page.locator('#save-error').isVisible() && await page.locator('[name=status][value=new]').isChecked(), 'a note that could not be stored stays on screen with its error');
  await page.locator('#edit').click();
  await page.evaluate(() => { Storage.prototype.setItem = window.original; });
  page.once('dialog', (d) => d.accept());
  await page.locator('#saved li .delete').last().click();
  const notesStored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('saved:')).map((k) => JSON.parse(localStorage[k]).notes));
  check(notesStored.join() === 'gate' && !(await page.locator('#save-error').isVisible()), 'deleting another route to make space stores the waiting note');

  page = await open(browser, [west]);
  await saveRide(page);
  await page.evaluate(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }));
  await page.locator('#notes').pressSequentially('gate', { timeout: 3000 }).catch(() => {});
  check(await page.locator('#notes').inputValue() === 'gate' && await page.locator('#save-error').isVisible(), 'a note typed after storage is blocked stays on screen with an error');

  page = await open(browser, [west]);
  await saveRide(page);
  await page.reload();
  await breakStorage(page, 'removeItem');
  page.once('dialog', (d) => d.accept());
  await page.locator('#saved li .delete').click();
  check(/Not deleted/.test(await page.locator('#error').textContent()), 'a delete that fails in the list says so');

  page = await open(browser, [west]);
  await rerun(page);
  await page.locator('#save').waitFor();
  await page.evaluate(() => { crypto.randomUUID = undefined; });
  await page.locator('#save').focus();
  await page.keyboard.press('Enter');
  check(await page.locator('#labels').isVisible(), 'saving works without a secure connection');
  check(await page.evaluate(() => document.activeElement.name === 'status'), 'after saving, the keyboard is on the state');

  page = await open(browser, [west]);
  await saveRide(page);
  await page.locator('.rain').waitFor();
  await page.evaluate(() => {
    window.rebuilt = 0;
    new MutationObserver((changes) => { window.rebuilt += changes.length; }).observe(document.querySelector('#result'), { childList: true, subtree: true });
  });
  await page.locator('#notes').pressSequentially('gate');
  check(await page.evaluate(() => window.rebuilt) === 0, 'typing a note does not rebuild the ride for screen readers');

  page = await open(browser, [west]);
  await rerun(page);
  await page.locator('#save').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const box = await page.locator('#save').boundingBox();
  await page.mouse.dblclick(box.x + box.width * 0.75, box.y + box.height - 3);
  check(await page.locator('[name=status][value=new]').isChecked(), 'a double click on Save does not mark the route verified');

  const nasty = 'x'.repeat(300);
  page = await open(browser, [{ ...west, start: place('A very long starting place name in Boon Lay Way', 1.3386, 103.706) }], { language: 'zh-CN' });
  await saveRide(page);
  await page.locator('#notes').fill(`${nasty}\n第二行`);
  await page.locator('#edit').click();
  check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'long notes do not overflow the phone');

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
