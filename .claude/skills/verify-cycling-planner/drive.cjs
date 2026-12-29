#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { chromium } = require('playwright');

const { values: args } = parseArgs({ options: {
  url: { type: 'string', default: 'http://localhost:8080/' },
  out: { type: 'string', default: 'evidence' },
  from: { type: 'string', default: 'one-north mrt' },
  to: { type: 'string', default: 'clementi mrt' },
  interval: { type: 'string', default: '30' },
} });
const ROAD = /highway=(motorway|trunk|primary|secondary|tertiary|unclassified|residential)(_link)?( |$)/;
const CLOSED = /highway=construction( |$)/;
const WRONG_WAY = /^(?!.*oneway:bicycle=no)(?=.*reversedirection=yes)(?=.*highway=(service|living_street)( |$))(?=.*oneway=(yes|true|1)( |$))/;
fs.mkdirSync(args.out, { recursive: true });
const file = (name) => path.join(args.out, name);
const failures = [];
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failures.push(text);
};
const minutes = (text) => {
  const [m, h = 0] = text.match(/\d+/g).map(Number).reverse();
  return h * 60 + m;
};

async function exportFile(page, format) {
  const button = page.getByRole('button', { name: `Export ${format}` });
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const name = download.suggestedFilename();
  await download.saveAs(file(name));
  const xml = fs.readFileSync(file(name), 'utf8');
  return { name, xml };
}

const answerDrawnAs = (answers, gpx) => {
  const drawn = [...gpx.matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)"/g)].map((m) => `${m[2]},${m[1]}`).join(' ');
  return answers.find((a) => a.features[0].geometry.coordinates.map(([lon, lat]) => `${lon},${lat}`).join(' ') === drawn);
};

async function pickPlace(page, id, text) {
  await page.locator(`#${id}`).pressSequentially(text, { delay: 60 });
  const option = page.locator(`#${id}-list [role=option]`).first();
  await option.waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await option.click();
  await page.waitForTimeout(600);
}

async function fullscreenAndHistory(page, before) {
  const mapFillsScreen = () => page.evaluate(() => {
    const r = document.querySelector('#map').getBoundingClientRect();
    return r.top === 0 && r.left === 0 && r.width === innerWidth && r.height === innerHeight;
  });
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.locator('#fullscreen').click();
  await page.waitForTimeout(2000);
  check(await mapFillsScreen(), 'fullscreen: the map fills the screen');
  await page.screenshot({ path: file('4-fullscreen.png') });
  await page.locator('#fullscreen').click();
  await page.waitForTimeout(700);
  check(!(await mapFillsScreen()), 'fullscreen: the same button brings the page back');

  await page.reload();
  const recent = page.locator('#history button').first();
  await recent.waitFor();
  await recent.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: file('5-history.png'), fullPage: true });
  await recent.click();
  await page.locator('#result .stats, #error:not([hidden])').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(2500);
  const km = parseFloat(await page.locator('.stats dd').first().textContent().catch(() => '0'));
  check(km === before.km, `history: after a reload, one tap plans the same ${before.km} km trip again (${km} km)`);
  const footer = await page.locator('#parking-info').innerText();
  check(/Next scheduled update: 2 \w+ \d{4}, 02:00/.test(footer), `parking data: ${footer.replace(/\n+/g, ' ')}`);
}

async function savedRoutes(page, before) {
  const note = 'Smooth path, bring lights for the underpass';
  await page.locator('#save').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.locator('#save').click();
  await page.waitForTimeout(700);
  check(await page.locator('[name=status][value=new]').isChecked(), 'saved: the route starts as New');
  await page.locator('.modes label:has([value=verified])').click();
  await page.locator('#notes').pressSequentially(note, { delay: 40 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: file('6-saved.png') });
  const bytes = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('saved:')).map((k) => localStorage[k].length));
  console.log(`saved: ${bytes[0]} characters for ${before.km} km`);

  await page.reload();
  const row = page.locator('#saved li').first();
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: file('7-saved-list.png'), fullPage: true });
  const text = await row.innerText();
  check(text.includes('Verified') && text.includes(note), 'saved: state and notes are listed after a reload');
  let routeRequests = 0;
  page.on('request', (r) => { if (r.url().includes('brouter')) routeRequests++; });
  await row.locator('button').first().click();
  await page.locator('#result .stats').waitFor();
  await page.waitForTimeout(2500);
  const km = parseFloat(await page.locator('.stats dd').first().textContent());
  const stops = await page.locator('.timeline li:has(.pin.stop) button').allTextContents();
  check(km === before.km && stops.join() === before.stopNames.join() && routeRequests === 0, `saved: opens the same ${km} km and ${stops.length} stops without asking for a new route`);
  await page.locator('#delete').scrollIntoViewIfNeeded();
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#delete').click();
  await page.waitForTimeout(700);
  await page.reload();
  await page.locator('#parking-info p').first().waitFor();
  check(await page.locator('#saved li').count() === 0, 'saved: a deleted route is gone after a reload');
}

async function ride(browser, mode) {
  const context = await browser.newContext({
    viewport: { width: 380, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-SG',
    recordVideo: { dir: args.out, size: { width: 380, height: 800 } },
  });
  const page = await context.newPage();
  const errors = [];
  const answers = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', async (r) => {
    if (r.url().includes('/brouter?') && r.ok()) answers.push(await r.json());
  });
  await page.goto(args.url);
  await page.waitForTimeout(1500);
  if (mode === 'c') await page.screenshot({ path: file('1-form.png') });
  await pickPlace(page, 'start', args.from);
  await pickPlace(page, 'end', args.to);
  await page.locator(`.modes label:has([value=${mode}])`).click();
  await page.locator('summary').click();
  await page.locator('[name=intervalMin]').fill(args.interval);
  await page.locator('#plan').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.locator('#plan').click();
  await page.locator('#result .stats, #error:not([hidden])').first().waitFor({ timeout: 60000 });
  const error = await page.locator('#error').textContent();
  if (error) throw new Error(`mode ${mode}: the app says "${error}"`);
  await page.locator('.rain').waitFor({ timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: file(`2-mode-${mode}.png`) });

  const stats = await page.locator('.stats dd').allTextContents();
  const legend = await page.locator('.legend li').allTextContents();
  const stops = await page.locator('.timeline li:has(.pin.stop)').allTextContents();
  const breakMin = 5;
  const result = {
    mode, km: parseFloat(stats[0]), riding: minutes(stats[1]), total: minutes(stats[2]), eta: stats[3],
    legend, stops, stopNames: await page.locator('.timeline li:has(.pin.stop) button').allTextContents(), rain: await page.locator('.rain').innerText(),
    warnings: await page.locator('.timeline .warn').allTextContents(),
  };
  const exported = { GPX: await exportFile(page, 'GPX') };
  if (mode !== 'c') fs.unlinkSync(file(exported.GPX.name));
  const shown = answerDrawnAs(answers, exported.GPX.xml);
  if (!shown) throw new Error(`mode ${mode}: no BRouter answer matches the line on the map`);
  const messages = shown.features[0].properties.messages;
  const tags = messages[0].indexOf('WayTags');
  const roadRows = messages.slice(1).filter((row) => ROAD.test(row[tags]));
  const rows = (pattern) => messages.slice(1).filter((row) => pattern.test(row[tags])).length;
  result.cycleShare = Number(legend.find((l) => l.startsWith('Cycleway'))?.match(/(\d+)%/)[1] ?? 0);

  console.log(JSON.stringify(result, null, 1));
  check(errors.length === 0, `mode ${mode}: no page errors ${errors.join('; ')}`);
  check(Math.abs(result.total - result.riding - stops.length * breakMin) <= 1, `mode ${mode}: total = riding + ${stops.length} breaks`);
  check(Math.abs(result.riding - result.km / 10 * 60) <= 1, `mode ${mode}: riding time = distance / 10 km/h`);
  check(rows(CLOSED) === 0, `mode ${mode}: nothing is closed for construction`);
  check(rows(WRONG_WAY) === 0, `mode ${mode}: no one-way service road is ridden the wrong way`);
  if (mode !== 'a') check(roadRows.length === 0, `mode ${mode}: BRouter's own tags show no road segment`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `mode ${mode}: nothing overflows at 380 px`);
  check(await page.evaluate(() => [...document.querySelectorAll('.leaflet-tile')].some((i) => i.naturalWidth > 0)), `mode ${mode}: map tiles are drawn`);

  if (mode === 'c') {
    for (const format of ['GPX', 'KML']) {
      const { name, xml } = exported[format] ?? await exportFile(page, format);
      check(/^cycling-route-\d{8}-\d{4}\.(gpx|kml)$/.test(name), `export: file name ${name}`);
      const parsed = await page.evaluate((text) => {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        const count = (tag) => doc.getElementsByTagName(tag).length;
        return { broken: count('parsererror') > 0, points: count('wpt') + count('Point'), line: count('trkpt') || doc.querySelector('LineString coordinates')?.textContent.split(' ').length };
      }, xml);
      const expected = shown.features[0].geometry.coordinates.length;
      check(!parsed.broken && parsed.points === stops.length + 2 && parsed.line === expected, `export: ${format} has ${parsed.points} places and ${parsed.line} of ${expected} line points`);
    }
    await page.locator('.timeline').scrollIntoViewIfNeeded();
    await page.screenshot({ path: file('3-details.png'), fullPage: true });
  }
  if (mode === 'c') {
    await fullscreenAndHistory(page, result);
    await savedRoutes(page, result);
  }
  await page.waitForTimeout(800);
  const video = page.video();
  await context.close();
  fs.renameSync(await video.path(), file(`mode-${mode}.webm`));
  return result;
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  results.push(...await Promise.all(['a', 'b', 'c'].map((mode) => ride(browser, mode))));
  await browser.close();
  const [a, b, c] = results;
  const onlyModeDiffers = results.every((r) => r.stops.length === 0);
  if (onlyModeDiffers) check(a.km <= b.km && b.km <= c.km, `distance A ${a.km} <= B ${b.km} <= C ${c.km} km`);
  check(c.cycleShare >= Math.max(a.cycleShare, b.cycleShare), `C has the highest cycleway share (${a.cycleShare}/${b.cycleShare}/${c.cycleShare}%)`);
  fs.writeFileSync(file('results.json'), JSON.stringify(results, null, 1));
  console.log(failures.length ? `${failures.length} checks failed` : 'All checks passed');
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
