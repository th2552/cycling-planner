#!/usr/bin/env node
// Replays interface bugs found in review, with every outside service mocked. usage: ui-regressions.cjs [url]
const { chromium } = require('playwright');

const URL_ = process.argv[2] ?? 'http://localhost:8080/';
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

async function open(browser, history = [], { fail = false } = {}) {
  const { brouterResponse } = await import('../../../tests/helpers.js');
  const context = await browser.newContext({ viewport: { width: 380, height: 800 }, isMobile: true, hasTouch: true, locale: 'en-SG' });
  await context.addInitScript((h) => {
    if (localStorage.length === 0) localStorage.setItem('cycling-planner-history', JSON.stringify(h));
  }, history);
  await context.route(/photon|onemap|data\.gov\.sg/, (r) => r.fulfill({ status: 500, headers: cors, body: '' }));
  await context.route(/brouter\.de/, async (r) => {
    if (r.request().method() === 'POST') return r.fulfill({ headers: cors, json: { profileid: 'x' } });
    await new Promise((done) => setTimeout(done, 400));
    if (fail) return r.fulfill({ status: 400, headers: cors, body: 'no track found' });
    const points = new URL(r.request().url()).searchParams.get('lonlats').split('|').map((p) => p.split(',').map(Number));
    return r.fulfill({ headers: cors, json: brouterResponse(points, [{ end: points.length - 1, distance: 20000, tags: 'highway=cycleway' }]) });
  });
  const page = await context.newPage();
  await page.goto(URL_);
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
  await other.goto(URL_);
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

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
