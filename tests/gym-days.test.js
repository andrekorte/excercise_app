/* Tim arranging his own programme: adding a training day, renaming one,
   putting exercises in it, and taking it out again. Plus the shell fix
   ported across from the shoulder app. */
const { suite, open } = require('./lib');
const BASE = (process.env.APP_URL || 'http://127.0.0.1:8321/') + 'gym/';
const t = suite('gym-days');
const go = async (page, hash) => {
  await page.goto(BASE + '#home'); await page.waitForTimeout(180);
  await page.goto(BASE + (hash ? '#' + hash : '')); await page.waitForTimeout(550);
};
const keys = (page) => page.evaluate(() => planKeys().join());

(async () => {
  const { browser, page, errs } = await open({ viewport: { width: 393, height: 852 } });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);

  // ---------- the four he started with, now stored rather than hardcoded ----------
  t.check('four days to begin with', (await keys(page)) === 'A,B,C,D');
  t.check('they are kept as data', (await page.evaluate(async () =>
    Array.isArray(await kvGet('plans')))) === true);
  t.check('each has a colour of its own', await page.evaluate(() => {
    const css = document.getElementById('planTint').textContent;
    return ['A','B','C','D'].every((k) => css.includes('.badge.' + k));
  }));

  await go(page, 'settings');
  t.check('each day offers an edit pencil', (await page.locator('.planedit').count()) === 4);
  t.check('and there is an add button',
    (await page.locator('button:text("+ Add day")').count()) === 1);

  // ---------- add a day ----------
  await go(page, 'session/new');
  t.check('the next free letter is offered', (await page.inputValue('#fK')) === 'E');
  await page.click('#bSave');
  await page.waitForTimeout(300);
  t.check('a day will not save without a name', (await page.locator('#fK').count()) === 1);
  await page.fill('#fN', 'Back & Core');
  await page.fill('#fS', 'Back');
  await page.click('#bSave');
  await page.waitForTimeout(800);
  t.check('E exists now', (await keys(page)) === 'A,B,C,D,E');
  t.check('with its name', (await page.evaluate(() => planName('E'))) === 'Back & Core');
  t.check('and its short label', (await page.evaluate(() => planShort('E'))) === 'Back');
  t.check('it got a colour', await page.evaluate(() =>
    document.getElementById('planTint').textContent.includes('.badge.E')));
  t.check('a real one, not a missing variable', await page.evaluate(() => {
    const el = document.createElement('span');
    el.className = 'badge E'; el.textContent = 'E';
    document.body.appendChild(el);
    const bg = getComputedStyle(el).backgroundColor;
    el.remove();
    return bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' && bg !== '';
  }));
  t.check('every day has one that resolves', await page.evaluate(() => {
    return planKeys().every((k) => {
      const el = document.createElement('span');
      el.className = 'badge ' + k; document.body.appendChild(el);
      const bg = getComputedStyle(el).backgroundColor; el.remove();
      return bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' && bg !== '';
    });
  }));

  await go(page, 'home');
  t.check('it is a day button on home', (await page.locator('.btn.day').count()) === 5);
  t.check('showing its letter and label', await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn.day')].pop();
    return b.querySelector('b').textContent === 'E' && /Back/.test(b.textContent);
  }));

  // ---------- put an exercise in it ----------
  const exId = await page.evaluate(() => S.t.exercises.find((e) => e.name === 'Lat Pulldown').id);
  await go(page, 'exercise/' + exId);
  t.check('the editor offers every day', (await page.locator('.togglechip[data-k]').count()) === 5);
  await page.locator('.togglechip[data-k="E"]').click();
  await page.click('#bSave');
  await page.waitForTimeout(800);
  t.check('the exercise is in E now', await page.evaluate((id) =>
    exDays(S.t.exercises.find((e) => e.id === id)).includes('E'), exId));
  t.check('and still in the day it was in', await page.evaluate((id) =>
    exDays(S.t.exercises.find((e) => e.id === id)).includes('C'), exId));
  await go(page, 'capture/E');
  t.check('capturing E offers it',
    (await page.locator('.exrow').filter({ hasText: 'Lat Pulldown' }).count()) === 1);

  // ---------- a day can be put on a weekday ----------
  await go(page, 'settings');
  t.check('E has a weekday picker', await page.evaluate(async () => {
    const picks = [...document.querySelectorAll('.daypick')];
    picks[4].querySelectorAll('.dbtn')[5].click();
    await new Promise((r) => setTimeout(r, 400));
    return S.plan[5] === 'E';
  }));

  // ---------- rename, history and all ----------
  await page.evaluate(async () => {
    await entryPut({ id: uid(), type: 'workout', date: todayStr(), createdAt: Date.now(),
      plans: ['E'], note: '', exercises: [{ name: 'Lat Pulldown', weight: 70, sets: 3, reps: 10,
        hasWeight: true, skipped: false, partOfPlan: true }] });
    await loadState();
  });
  t.check('a workout is logged under E', (await page.evaluate(() => planUseCount('E'))) === 1);
  await go(page, 'session/E');
  await page.fill('#fK', 'F');
  await page.click('#bSave');
  await page.waitForTimeout(900);
  t.check('the letter changed', (await keys(page)) === 'A,B,C,D,F');
  t.check('the exercise followed', await page.evaluate((id) =>
    exDays(S.t.exercises.find((e) => e.id === id)).includes('F'), exId));
  t.check('nothing is left on the old letter', await page.evaluate((id) =>
    !exDays(S.t.exercises.find((e) => e.id === id)).includes('E'), exId));
  t.check('the weekday moved too', (await page.evaluate(() => S.plan[5])) === 'F');
  t.check('and the workout was relabelled', (await page.evaluate(() =>
    S.entries.some((e) => (e.plans || []).includes('F')))) === true);
  t.check('the name survived', (await page.evaluate(() => planName('F'))) === 'Back & Core');

  // ---------- a used day cannot be deleted ----------
  await go(page, 'session/F');
  t.check('it says what is logged under it',
    (await page.textContent('body')).includes('1 workout is logged'));
  await page.click('#bDelP');
  await page.waitForTimeout(500);
  t.check('deleting a used day is refused', (await keys(page)) === 'A,B,C,D,F');

  // ---------- with the history gone it deletes, exercises kept ----------
  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => (x.plans || []).includes('F'))) await entryDel(e.id);
    await loadState();
  });
  const before = await page.evaluate(() => S.t.exercises.length);
  await go(page, 'session/F');
  await page.click('#bDelP');
  await page.waitForTimeout(900);
  t.check('now it deletes', (await keys(page)) === 'A,B,C,D');
  t.check('its exercises stayed in the list',
    (await page.evaluate(() => S.t.exercises.length)) === before);
  t.check('they just are not in it any more', await page.evaluate((id) =>
    !exDays(S.t.exercises.find((e) => e.id === id)).includes('F'), exId));
  t.check('and the weekday was freed', (await page.evaluate(() => S.plan[5])) === null);

  // ---------- the shell, ported from the shoulder app ----------
  // the page is handed the screen less the status bar on some phones, so it
  // stops short of the bottom; no room must be kept for a home indicator
  // that is nowhere near it
  for (const [sat, screenH, label, maxH] of [
        ['62px', 874, 'page short of the screen', 56],
        ['0px',  852, 'page below the status bar', 92]]) {
    await go(page, 'settings');
    await page.evaluate((h) => Object.defineProperty(window.screen, 'height',
      { get: () => h, configurable: true }), screenH);
    await page.addStyleTag({ content: `:root{--sat:${sat}!important;--sab:34px!important}` });
    await page.evaluate(() => fitShell());
    await page.waitForTimeout(300);
    const g = await page.evaluate(() => {
      const nav = document.querySelector('nav.tabs'), r = nav.getBoundingClientRect();
      return { h: Math.round(r.height), ends: Math.round(r.bottom), view: window.innerHeight,
        pos: getComputedStyle(nav).position,
        sabEff: getComputedStyle(document.documentElement).getPropertyValue('--sabEff').trim(),
        pageScrolls: document.documentElement.scrollHeight > innerHeight + 1 };
    });
    t.check(label + ': the bar is in the layout, not floating', g.pos !== 'fixed');
    t.check(label + ': it ends at the foot of the page', g.ends === g.view);
    t.check(label + ': the page itself does not scroll', !g.pageScrolls);
    t.check(label + ': the bar is the right height (' + g.h + ', sabEff ' + g.sabEff + ')',
      g.h <= maxH);
  }
  t.check('and it no longer asks to draw under the status bar', await page.evaluate(() => {
    const m = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    return !!m && m.content !== 'black-translucent';
  }));

  await browser.close();
  t.end(errs);
})().catch((e) => { console.error(e); process.exit(1); });
