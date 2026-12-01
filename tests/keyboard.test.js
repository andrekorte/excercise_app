/* Typing a note or a weight used to send the screen jumping: the iOS keyboard
   shrinks visualViewport, the shell was measured from it, and the content
   reflowed out from under the field. The shell now holds its height and lets
   the keyboard overlap, scrolling the field back into view instead. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('keyboard');

const cssVar = (page, n) => page.evaluate((v) =>
  getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n);
const px = async (page, n) => parseFloat(await cssVar(page, n)) || 0;

(async () => {
  const { browser, page, errs } = await open();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout' && x.date === todayStr()))
      await entryDel(e.id);
    try { localStorage.clear(); } catch (err) {}
    await loadState();
  });

  /* stand in for the keyboard: visualViewport shrinks, the layout viewport does not */
  await page.evaluate(() => {
    const vv = window.visualViewport;
    window.__shrink = 0;
    Object.defineProperty(vv, 'height', {
      get: () => window.innerHeight - window.__shrink, configurable: true,
    });
    window.__kb = (n) => { window.__shrink = n; vv.dispatchEvent(new Event('resize')); };
  });

  await go(page, 'capture/A');
  await page.waitForTimeout(300);
  const vh0 = await px(page, '--vh');
  const nav0 = await page.evaluate(() =>
    document.querySelector('nav.tabs').getBoundingClientRect().bottom);
  t.check('the shell is as tall as the view to begin with',
    Math.abs(vh0 - 950) < 2);
  t.check('and no keyboard is allowed for', (await px(page, '--kb')) === 0);

  /* ---------- a note, at the very bottom of a long screen ---------- */
  await page.click('#fNote');
  await page.evaluate(() => window.__kb(340));
  await page.waitForTimeout(500);

  t.check('the shell keeps its height while the keyboard is up',
    Math.abs((await px(page, '--vh')) - vh0) < 2);
  t.check('the tab bar does not move either',
    Math.abs((await page.evaluate(() =>
      document.querySelector('nav.tabs').getBoundingClientRect().bottom)) - nav0) < 2);
  t.check('the keyboard is measured instead', (await px(page, '--kb')) === 340);
  t.check('and main gets room to scroll past it',
    (await page.evaluate(() =>
      parseFloat(getComputedStyle(document.getElementById('main')).paddingBottom))) >= 340);

  const noteBox = await page.evaluate(() => {
    const r = document.getElementById('fNote').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  });
  const floor = 950 - 340;
  t.check('the note field he is typing in is above the keyboard',
    noteBox.bottom <= floor + 1 && noteBox.top > 0);

  /* ---------- the keyboard goes away again ---------- */
  await page.evaluate(() => { document.activeElement.blur(); window.__kb(0); });
  await page.waitForTimeout(400);
  t.check('putting the keyboard away leaves the shell as it was',
    Math.abs((await px(page, '--vh')) - vh0) < 2);
  t.check('and nothing is reserved for it', (await px(page, '--kb')) === 0);

  /* ---------- the same for a weight, part way down ---------- */
  const inputs = page.locator('.exrow .stepper input');
  const n = await inputs.count();
  await inputs.nth(n - 1).click();
  await page.evaluate(() => window.__kb(340));
  await page.waitForTimeout(500);
  t.check('the shell holds for a weight too',
    Math.abs((await px(page, '--vh')) - vh0) < 2);
  const last = await inputs.nth(n - 1).boundingBox();
  t.check('and the stepper he is typing in stays in view',
    last && last.y > 0 && last.y + last.height <= floor + 1);

  /* ---------- the coach composer rides above it ---------- */
  await page.evaluate(() => { document.activeElement.blur(); window.__kb(0); });
  await page.waitForTimeout(300);
  t.check('.askbar is lifted by exactly the keyboard', await page.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'askbar'; document.getElementById('main').appendChild(el);
    const a = getComputedStyle(el).bottom;
    document.documentElement.style.setProperty('--kb', '340px');
    const b = getComputedStyle(el).bottom;
    document.documentElement.style.removeProperty('--kb');
    el.remove();
    return a === '0px' && b === '340px';
  }));

  /* ---------- a real resize still gets through ---------- */
  await page.setViewportSize({ width: 390, height: 700 });
  await page.waitForTimeout(500);
  t.check('turning the phone or resizing the window still re-fits the shell',
    Math.abs((await px(page, '--vh')) - 700) < 2);

  await browser.close();
  t.end(errs);
})();
