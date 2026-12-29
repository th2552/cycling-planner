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

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
