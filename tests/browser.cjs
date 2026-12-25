// Run with Node and Playwright. Set CHROME_PATH when using a local Chrome install.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

async function inspect(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 790 } : { width: 1200, height: 840 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(4500);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.evaluate(() => document.fonts.ready);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('colordoku-v1')).game);
  const cell = i => page.locator('.cell').nth(i);
  const color = n => page.locator('.swatch').nth(n - 1);
  const click = async target => {
    const button = typeof target === 'string' ? page.locator(target) : target;
    if (mobile) await button.tap();
    else await button.click();
  };
  const cancel = async () => {
    if (mobile) await page.evaluate(() => window.colordokuBack());
    else await page.keyboard.press('Escape');
  };
  const fresh = await state();
  const palette = () => page.locator('.swatch').evaluateAll(buttons =>
    buttons.map(button => button.style.getPropertyValue('--paint')));
  const assertOriginalPalette = async () => {
    assert.deepEqual((await state()).colors, fresh.colors);
    assert.deepEqual(await palette(), fresh.colors);
  };
  const i = fresh.puzzle.indexOf(0);
  const correct = fresh.solution[i], wrong = correct % 9 + 1;
  const given = fresh.puzzle.findIndex(Boolean);
  assert.equal(await page.locator('.cell').count(), 81);
  assert.equal(await page.locator('.swatch').count(), 9);
  assert.equal(await page.locator('#shuffle, #recolor').count(), 0);
  await assertOriginalPalette();
  assert.equal(await cell(given).textContent(), '');
  await click('#help');
  await cancel();
  await click('#settings');
  await click('[name=numbers]');
  await click('#action');
  assert.equal(await cell(given).textContent(), String(fresh.puzzle[given]));
  await click('#sound');
  await click(cell(i));
  await click('#pencil');
  await click(color(correct));
  await click(color(wrong));
  assert.equal(await page.locator('.marks i').count(), 2);
  await click('#pencil');
  await click(color(wrong));
  assert.equal(await cell(i).locator('.wrong').count(), 1);
  await click('#undo');
  assert.equal(await page.locator('.marks i').count(), 2);
  await assertOriginalPalette();
  const saved = await state();
  assert.deepEqual(saved.solution, fresh.solution);
  await click('#pause');
  const frozen = await page.locator('#clock').innerText();
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('#clock').innerText(), frozen);
  await click('#action');
  await page.reload();
  const resumed = await state();
  await assertOriginalPalette();
  assert.deepEqual(resumed.notes, saved.notes);
  assert.ok(resumed.elapsed >= saved.elapsed);
  assert.equal(await page.locator('.marks i').count(), 2);
  await click(cell(i));
  await click('#erase');
  assert.equal(await page.locator('.marks').count(), 0);
  if (mobile) await click(color(correct));
  else await page.keyboard.press(String(correct));
  assert.equal((await state()).values[i], correct);
  await click('#erase');
  await cancel();
  await click(color(correct));
  await click(cell(i));
  assert.equal((await state()).values[i], correct);
  await click(cell(given));
  assert.equal((await state()).values[given], fresh.puzzle[given]);
  await cancel();
  await click('#hint');
  assert.equal((await state()).hints, 2);
  await assertOriginalPalette();
  await click('#new');
  await click('#restart');
  assert.deepEqual((await state()).values, fresh.puzzle);
  assert.equal((await state()).hints, 3);
  await assertOriginalPalette();

  // Finish a full board through the normal cell-first handlers.
  await page.evaluate(() => {
    const { puzzle, solution } = JSON.parse(localStorage.getItem('colordoku-v1')).game;
    const buttons = document.querySelectorAll('.cell'), swatches = document.querySelectorAll('.swatch');
    puzzle.forEach((v, index) => {
      if (v) return;
      buttons[index].click();
      swatches[solution[index] - 1].click();
    });
  });
  assert.equal((await state()).won, true);
  await assertOriginalPalette();
  assert.equal(await page.locator('#modal-title').textContent(), 'Победа!');
  await click('#action');
  await click('[data-level=hard]');
  await click('#action');
  const next = await state();
  assert.equal(next.level, 'hard');
  assert.notDeepEqual(next.puzzle, fresh.puzzle);
  assert.notDeepEqual(next.colors, fresh.colors);
  assert.deepEqual(await palette(), next.colors);
  assert.equal(next.started, false);
  assert.equal(next.history.length, 0);
  for (const [width, height] of mobile
    ? [[320, 568], [360, 640], [375, 700], [412, 720], [430, 880], [844, 390], [800, 600]]
    : [[835, 591], [1100, 850], [1366, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const dimensions = await page.evaluate(() => {
      const area = document.querySelector('#board').getBoundingClientRect();
      return [document.body.scrollWidth, document.body.scrollHeight, area.width - area.height];
    });
    assert.deepEqual(dimensions, [width, height, 0]);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(mobile ? 'Touch controls passed' : 'Desktop controls passed');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    await Promise.all([inspect(browser, false), inspect(browser, true)]);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
