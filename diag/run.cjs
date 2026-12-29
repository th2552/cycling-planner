// Live-site probe: node run.cjs out mode [startCoord endCoord]
const { chromium } = require('playwright'); const fs = require('fs');
const [out, mode, s, e] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const log = (x) => { console.log(x); fs.appendFileSync(`${out}/log.txt`, x + '\n'); };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const p = await c.newPage(); const t0 = Date.now(); const at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  p.on('requestfailed', (r) => log(`${at()} FAILED ${r.url().slice(0, 300)} ${r.failure()?.errorText}`));
  p.on('response', async (r) => { if (!/photon|brouter\.de/.test(r.url())) return; const x = await r.text().catch(() => '?');
    const m = x.match(/"track-length": "\d+"/); log(`${at()} ${r.status()} ${decodeURIComponent(r.url()).slice(0, 400)} => ${m ? m[0] : x.slice(0, 3000)}`); });
  await p.goto('https://th2552.github.io/cycling-planner/');
  if (s) {
    const place = (n, q) => { const [lon, lat] = q.split(',').map(Number); return { name: n, address: '', lat, lon }; };
    const settings = { mode, speedKmh: 10, intervalMin: 30, maxDetourM: 150, breakMin: 5 };
    await p.evaluate((h) => localStorage.setItem(Object.keys(localStorage).find((k) => /history/.test(k)) ?? 'cycling-planner-history', JSON.stringify(h)), [{ start: place('28A Dover Crescent', s), end: place('Parkway Parade', e), settings }]);
    await p.reload(); await p.locator('#history button').first().click();
  } else {
    for (const [id, texts] of [['start', ['131028', 'Singapore 131028', '28A Dover Crescent', 'Dover Crescent']], ['end', ['449269', 'parkway parade']]]) {
      for (const text of texts) {
        await p.locator(`#${id}`).fill(''); await p.locator(`#${id}`).pressSequentially(text, { delay: 50 }); await p.waitForTimeout(6000);
        log(`${at()} UI ${id} "${text}" => ${JSON.stringify(await p.locator(`#${id}-list`).innerText())}`);
        await p.screenshot({ path: `${out}/${id}-${text.replace(/ /g, '-')}.png` });
      }
      const o = p.locator(`#${id}-list [role=option]`).first(); if (await o.count()) await o.click();
    }
    await p.locator(`.modes label:has([value=${mode}])`).click(); await p.locator('#plan').click();
  }
  await p.locator('#result .stats, #error:not([hidden])').first().waitFor({ timeout: 240000 }).catch(() => log('TIMEOUT 240s'));
  log(`${at()} mode ${mode} error=${JSON.stringify(await p.locator('#error').textContent())} stats=${JSON.stringify(await p.locator('.stats').first().innerText().catch(() => null))}`);
  await p.waitForTimeout(2000); await p.screenshot({ path: `${out}/result-${mode}.png` }); await b.close();
})();
