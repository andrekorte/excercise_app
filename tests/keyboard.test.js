/* Typing a note or a weight must not send the screen anywhere, and the field
   being typed into must stay above the keyboard.

   A phone reports an open keyboard in one of two ways, and the app has to cope
   with both: visualViewport shrinks and window.innerHeight does not, or they
   both shrink together. The second is what his phone does, and it is what hid
   the note field behind the keyboard until v73. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('keyboard');

const MODES = ['vv-only', 'vv-and-inner'];
const px = async (page, n) => parseFloat(await page.evaluate((v) =>
  getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n)) || 0;

(async () => {
  let browser0 = null;
  const errsAll = [];
  for (const mode of MODES) {
    const { browser, ctx, page, errs } = await open({ viewport: { width: 402, height: 812 } });
    browser0 = browser;
    /* the stubs track the real viewport, so turning the phone still works */
    await ctx.addInitScript((m) => {
      window.__shrink = 0;
      const vv = window.visualViewport;
      const realVV = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(vv), 'height').get;
      Object.defineProperty(vv, 'height', {
        get: () => realVV.call(vv) - window.__shrink, configurable: true });
      if (m === 'vv-and-inner') {
        const d = Object.getOwnPropertyDescriptor(window, 'innerHeight') ||
                  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), 'innerHeight');
        const realIH = d.get;
        Object.defineProperty(window, 'innerHeight', {
          get: () => realIH.call(window) - window.__shrink, configurable: true });
      }
      window.__kb = (n) => { window.__shrink = n; vv.dispatchEvent(new Event('resize')); };
    }, mode);
    const tag = (s) => s + ' [' + mode + ']';

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.evaluate(async () => {
      for (const e of S.entries.filter((x) => x.type === 'workout' && x.date === todayStr()))
        await entryDel(e.id);
      try { localStorage.clear(); } catch (err) {}
      await loadState();
    });

    await go(page, 'capture/B');
    await page.waitForTimeout(300);
    const vh0 = await px(page, '--vh');
    const nav0 = await page.evaluate(() =>
      document.querySelector('nav.tabs').getBoundingClientRect().bottom);
    t.check(tag('the shell is as tall as the view to begin with'), Math.abs(vh0 - 812) < 2);
    t.check(tag('and no keyboard is allowed for'), (await px(page, '--kb')) === 0);

    /* ---------- the note, at the very foot of a long screen ---------- */
    await page.click('#fNote');
    await page.evaluate(() => window.__kb(336));
    await page.waitForTimeout(600);

    t.check(tag('the shell keeps its height while the keyboard is up'),
      Math.abs((await px(page, '--vh')) - vh0) < 2);
    t.check(tag('the tab bar does not move'),
      Math.abs((await page.evaluate(() =>
        document.querySelector('nav.tabs').getBoundingClientRect().bottom)) - nav0) < 2);
    t.check(tag('the keyboard is measured, however the phone reports it'),
      (await px(page, '--kb')) === 336);
    t.check(tag('main gets room to scroll past it'),
      (await page.evaluate(() =>
        parseFloat(getComputedStyle(document.getElementById('main')).paddingBottom))) >= 336);

    const seen = await page.evaluate(() => {
      const r = document.getElementById('fNote').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom,
        floor: visualViewport.offsetTop + visualViewport.height };
    });
    t.check(tag('the note field he is typing in is above the keyboard'),
      seen.bottom <= seen.floor + 1 && seen.top > 0);
    t.check(tag('with a little room to spare, clear of the accessory bar'),
      seen.bottom <= seen.floor - 10);

    /* ---------- putting it away ---------- */
    await page.evaluate(() => { document.activeElement.blur(); window.__kb(0); });
    await page.waitForTimeout(450);
    t.check(tag('putting the keyboard away leaves the shell as it was'),
      Math.abs((await px(page, '--vh')) - vh0) < 2);
    t.check(tag('and nothing is reserved for it'), (await px(page, '--kb')) === 0);

    /* ---------- a weight part way down the list ---------- */
    const inputs = page.locator('.exrow .stepper input');
    const n = await inputs.count();
    await inputs.nth(n - 1).click();
    await page.evaluate(() => window.__kb(336));
    await page.waitForTimeout(600);
    t.check(tag('the shell holds for a weight too'),
      Math.abs((await px(page, '--vh')) - vh0) < 2);
    const last = await page.evaluate((i) => {
      const el = document.querySelectorAll('.exrow .stepper input')[i];
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom,
        floor: visualViewport.offsetTop + visualViewport.height };
    }, n - 1);
    t.check(tag('and the stepper he is typing in stays in view'),
      last.top > 0 && last.bottom <= last.floor + 1);

    /* ---------- a real resize still gets through ---------- */
    await page.evaluate(() => { document.activeElement.blur(); window.__kb(0); });
    await page.waitForTimeout(350);
    await page.setViewportSize({ width: 402, height: 700 });
    await page.waitForTimeout(500);
    t.check(tag('turning the phone still re-fits the shell'),
      Math.abs((await px(page, '--vh')) - 700) < 60);

    errs.forEach((e) => errsAll.push(mode + ': ' + e));
    await browser.close();
  }

  /* ---------- the composer on the coach screen rides above it ---------- */
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  t.check('.askbar is lifted by exactly the keyboard', await page.evaluate(() => {
    const el = document.createElement('div');
    el.className = 'askbar'; document.getElementById('main').appendChild(el);
    const a = getComputedStyle(el).bottom;
    document.documentElement.style.setProperty('--kb', '336px');
    const b = getComputedStyle(el).bottom;
    document.documentElement.style.removeProperty('--kb');
    el.remove();
    return a === '0px' && b === '336px';
  }));
  errs.forEach((e) => errsAll.push(e));
  await browser.close();
  t.end(errsAll);
})();
