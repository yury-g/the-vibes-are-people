import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const base = process.env.TEST_URL || 'http://127.0.0.1:8784';
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}),
  headless: true,
});

const errors = [];
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 900}});
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().endsWith('/favicon.ico')) {
      errors.push(`HTTP ${res.status()} ${res.url()}`);
    }
  });

  // 1. Search alias Lensticular & canonical Lenticular on techniques.html
  await page.goto(`${base}/notes/ingredients/techniques.html`, {waitUntil: 'networkidle'});
  await page.waitForSelector('body[data-provenance="ready"]');
  assert.equal(await page.locator('.tile').count(), 41);

  await page.locator('#people-search').fill('Lensticular');
  assert.equal(await page.locator('.tile:visible').count(), 1);
  assert.equal(await page.locator('.tile:visible .tile-label').innerText(), 'Lenticular');

  // 2. Deep link #recipe=Lensticular opens Lenticular modal in book view
  await page.goto(`${base}/#recipe=Lensticular`, {waitUntil: 'networkidle'});
  const ingFrame = page.frameLocator('#ingredients iframe');
  await ingFrame.locator('#detail[open]').waitFor();
  assert.equal(await ingFrame.locator('#detail-title').innerText(), 'Lenticular');
  assert.match(await ingFrame.locator('#human-ingredients').innerText(), /Walter Hess/);
  assert.match(await ingFrame.locator('#human-ingredients').innerText(), /US1128979A/);
  if (process.env.SHOT_DIR) {
    await page.screenshot({path: `${process.env.SHOT_DIR}/vibes-lenticular-modal.png`, fullPage: false});
  }

  // 3. Direct interactive /notes/lenticular/ page
  await page.goto(`${base}/notes/lenticular/`, {waitUntil: 'networkidle'});
  const pageText = await page.locator('body').innerText();
  assert.match(pageText, /normalized view selector/i);
  assert.match(pageText, /Physical test:\s*pending/i);
  assert.equal(/[↗←]|RECIPE 41/.test(pageText), false, 'Lenticular study must avoid decorative arrows and recipe-number branding');
  assert.equal(await page.locator('a[href*="US1128979A"]').count(), 1);
  assert.equal(await page.locator('a[href*="dplenticular.com"]').count(), 1);
  assert.equal(await page.locator('a[href*="triaxes.com"]').count(), 1);
  assert.equal(await page.locator('a[href*="OpenToy-Coursework"]').count() >= 1, true);
  if (process.env.SHOT_DIR) {
    await page.screenshot({path: `${process.env.SHOT_DIR}/vibes-lenticular-study.png`, fullPage: false});
  }

  // Test fractional strip repeat on odd pitch (9 px must repeat every 9 px, not 8 px)
  const oddSeq = await page.evaluate(() => {
    const fn = window.__LENTICULAR_STUDY__.stripSlotForCoord;
    return Array.from({length: 18}, (_, x) => fn(x, 9));
  });
  assert.deepEqual(oddSeq.slice(0, 9), oddSeq.slice(9, 18), 'Odd pitch 9 must repeat strictly every 9 px');
  assert.notEqual(oddSeq[8], oddSeq[0], 'Pitch 9 boundary transition at x=8 -> 9');

  // Test millimeter SVG calibration download (custom LPI=60, fine step=0.25)
  await page.locator('#lpi-input').fill('60');
  await page.locator('#step-lpi-input').fill('0.25');
  await page.locator('#step-lpi-input').dispatchEvent('input');
  assert.match(await page.locator('#cal-readout').innerText(), /0\.4233 mm \(25\.4 \/ 60\.00 LPI\)/);

  const [calDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#print-sheet-btn'),
  ]);
  assert.equal(calDownload.suggestedFilename(), 'lenticular-pitch-calibration-mm.svg');
  const calSvg = await page.evaluate(() => window.__LENTICULAR_STUDY__.getLastExportedSvg());
  assert.match(calSvg, /width="200mm"\s+height="175mm"\s+viewBox="0 0 200 175"/);
  assert.match(calSvg, /id="check-ruler" data-length-mm="100"/);
  assert.match(calSvg, /<line x1="15" y1="152" x2="115" y2="152"/);
  assert.match(calSvg, /data-band-lpi="59\.250" data-repeat-mm="0\.42869"/);
  assert.match(calSvg, /data-band-lpi="60\.000" data-repeat-mm="0\.42333"/);
  assert.match(calSvg, /data-band-lpi="60\.750" data-repeat-mm="0\.41811"/);
  assert.match(calSvg, /59\.25 LPI \(0\.4287 mm\)/);
  assert.match(calSvg, /60\.00 LPI \(0\.4233 mm\)/);

  // Test matching 2-view interlaced SVG download at calibrated LPI
  const [interDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#export-interlaced-svg-btn'),
  ]);
  assert.equal(interDownload.suggestedFilename(), 'lenticular-two-view-interlaced-mm.svg');
  const interSvg = await page.evaluate(() => window.__LENTICULAR_STUDY__.getLastExportedSvg());
  assert.match(interSvg, /width="140mm"\s+height="105mm"\s+viewBox="0 0 140 105"/);
  assert.match(interSvg, /TWO-VIEW INTERLACED PRINT \(60\.00 LPI, repeat 0\.4233 mm — PRINT 100%\)/);
  assert.match(interSvg, /<line x1="10" y1="95" x2="110" y2="95"/);

  // Switch modes & adjust slider, verify canvas changes
  const canvas = page.locator('#lenticular-canvas');
  const img1 = await canvas.evaluate((c) => c.toDataURL());
  await page.click('[data-mode="interlaced"]');
  const img2 = await canvas.evaluate((c) => c.toDataURL());
  assert.notEqual(img1, img2, 'Switching to interlaced mode must change canvas output');
  await page.click('[data-mode="barrier"]');
  const img3 = await canvas.evaluate((c) => c.toDataURL());
  assert.notEqual(img2, img3, 'Switching to slit/barrier mode must change canvas output');

  // 4. Verify all 40 original Vibes sketch IDs still map to their exact sketches alongside the 41st Lenticular entry
  await page.goto(`${base}/notes/techniques/`, {waitUntil: 'networkidle'});
  assert.equal(await page.locator('#count').innerText(), '41 / 41 VISUAL STUDIES');
  assert.equal(await page.locator('.tile').count(), 41);

  const techJsText = await page.evaluate(async () => {
    const r = await fetch('/notes/techniques/techniques.js?v=check');
    return r.text();
  });
  // Evaluate entries/sketch mapping inside browser without DOM side effects
  const mappedSketches = await page.evaluate((src) => {
    const groupsMatch = src.match(/const groups=\[[\s\S]*?\n\];/);
    if (!groupsMatch) throw new Error('groups definition not found');
    const groupsFn = new Function(`${groupsMatch[0]}
      const entries=groups.flatMap(([family,items])=>items.map(([name,description,sketch,sourceUrl,sourceLabel])=>({family,name,description,sketch,sourceUrl,sourceLabel})));
      entries.forEach((e,i)=>{if(e.sketch===undefined)e.sketch=i<29?i:i-1;});
      return entries.map((e,idx)=>({idx,name:e.name,sketch:e.sketch}));
    `);
    return groupsFn();
  }, techJsText);
  assert.equal(mappedSketches.length, 41);
  assert.equal(mappedSketches[0].name, 'Curl noise');
  assert.equal(mappedSketches[0].sketch, 0);
  assert.equal(mappedSketches[28].name, 'Weighted Voronoi stippling');
  assert.equal(mappedSketches[28].sketch, 28);
  assert.equal(mappedSketches[29].name, 'Lenticular');
  assert.equal(mappedSketches[29].sketch, 40);
  assert.equal(mappedSketches[30].name, 'Circle packing, grown');
  assert.equal(mappedSketches[30].sketch, 29);
  assert.equal(mappedSketches[35].name, 'Moiré');
  assert.equal(mappedSketches[35].sketch, 34);
  assert.equal(mappedSketches[36].name, 'Wave interference');
  assert.equal(mappedSketches[36].sketch, 35);
  assert.equal(mappedSketches[40].name, 'Feedback buffers');
  assert.equal(mappedSketches[40].sketch, 39);
  const nonLentSketches = mappedSketches.filter((e) => e.name !== 'Lenticular').map((e) => e.sketch);
  assert.deepEqual(nonLentSketches, Array.from({length: 40}, (_, i) => i), 'Original 40 sketches must keep exact 0..39 mapping');

  // Verify pre- and post-Lenticular tiles open cleanly with non-empty canvas
  for (const [idx, title] of [[0, 'Curl noise'], [28, 'Weighted Voronoi stippling'], [29, 'Lenticular'], [30, 'Circle packing, grown'], [40, 'Feedback buffers']]) {
    await page.locator('.tile').nth(idx).click();
    await page.locator('#detail[open]').waitFor();
    assert.equal(await page.locator('#detail-title').innerText(), title);
    const hasInk = await page.locator('#large').evaluate((c) => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] !== 239 || data[i + 1] !== 239 || data[i + 2] !== 235) return true;
      }
      return false;
    });
    assert.equal(hasInk, true, `Tile ${title} canvas must render visible strokes`);
    await page.click('#close');
  }

  // Mobile 320px no overflow
  await page.goto(`${base}/notes/lenticular/`, {waitUntil: 'networkidle'});
  await page.setViewportSize({width: 320, height: 740});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);

  // Reduced motion check
  const reducedCtx = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  const rPage = await reducedCtx.newPage();
  rPage.on('pageerror', (e) => errors.push(e.message));
  await rPage.goto(`${base}/notes/lenticular/`, {waitUntil: 'networkidle'});
  assert.equal(await rPage.locator('#motion-toggle').getAttribute('aria-pressed'), 'false');
  await reducedCtx.close();

  assert.deepEqual(errors, []);
  console.log('PASS: Lenticular recipe, Lensticular alias, deep links, /notes/lenticular/ study, modes, original 40 sketch mapping, mobile & reduced motion.');
} finally {
  await browser.close();
}
