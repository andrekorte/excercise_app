/* A one-off session: tick the exercises on the way in, log it, and have it
   stay out of the programme. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('custom');

const rows = (page) => page.locator('.pickex');
const exrows = (page) => page.locator('.exrow');
const today = (page) => page.evaluate(() =>
  S.entries.find((e) => e.type === 'workout' && e.date === todayStr()) || null);
const wipe = (page) => page.evaluate(async () => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  await kvSet('customPick', []); S.customPick = [];
  try { localStorage.clear(); } catch (e) {}
  await loadState();
});

(async () => {
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  await wipe(page);

  /* ---------- the way in ---------- */
  await go(page, 'capture');
  t.check('the pick screen offers a custom session', (await page.locator('#bCustom').count()) === 1);
  t.check('below the real sessions', await page.evaluate(() => {
    const all = [...document.querySelectorAll('.pickbtn')];
    const i = all.findIndex((b) => b.id === 'bCustom');
    return i === sessionKeys().length;
  }));
  t.check('and above the other activities', await page.evaluate(() => {
    const M = document.getElementById('main');
    const kids = [...M.children];
    return kids.indexOf(document.getElementById('bCustom')) <
      kids.findIndex((e) => e.classList && e.classList.contains('pickdiv'));
  }));
  t.check('with nothing picked it invites a first pick',
    (await page.textContent('#bCustom')).includes('Tick the exercises'));

  /* ---------- the picker ---------- */
  await page.click('#bCustom');
  await page.waitForTimeout(600);
  t.check('it opens the picker', (await page.evaluate(() => location.hash)) === '#pick');
  t.check('headed as a custom session',
    (await page.textContent('#appbar h1')) === 'Custom session');
  const libCount = await page.evaluate(() => libAll().length);
  t.check('every exercise in the library is listed', (await rows(page).count()) === libCount);
  t.check('grouped by session', await page.evaluate(() => {
    const labels = [...document.querySelectorAll('.sectionlabel')].map((e) => e.textContent);
    return sessionKeys().every((k) => labels.some((l) => l.startsWith(k + ' · ')));
  }));
  t.check('each row shows what it is set at',
    /kg|band|bodyweight|level/.test(await rows(page).nth(0).textContent()));
  t.check('nothing is ticked to begin with', (await page.locator('.pickex.on').count()) === 0);
  t.check('and the button says so',
    (await page.textContent('.pickbar .btn')) === 'Tick at least one exercise');
  t.check('which cannot be pressed',
    await page.locator('.pickbar .btn').isDisabled());
  t.check('no "same as last time" on a first run',
    !(await page.textContent('#main')).includes('Same as last time'));

  /* ---------- ticking ---------- */
  const names = await page.evaluate(() =>
    [...document.querySelectorAll('.pickex .nm b')].map((e) => e.textContent));
  await rows(page).nth(0).click();
  await rows(page).nth(3).click();
  await page.waitForTimeout(250);
  t.check('two ticked', (await page.locator('.pickex.on').count()) === 2);
  t.check('the button counts them',
    (await page.textContent('.pickbar .btn')) === 'Start session · 2 exercises');
  t.check('and can be pressed now', !(await page.locator('.pickbar .btn').isDisabled()));
  await rows(page).nth(3).click();
  await page.waitForTimeout(250);
  t.check('tapping again unticks', (await page.locator('.pickex.on').count()) === 1);
  t.check('the count follows', (await page.textContent('.pickbar .btn')).includes('1 exercise'));
  await rows(page).nth(3).click();
  await rows(page).nth(6).click();
  await page.waitForTimeout(250);

  /* ---------- starting it ---------- */
  await page.click('.pickbar .btn');
  await page.waitForTimeout(900);
  t.check('it starts a session', (await page.evaluate(() => location.hash)) === '#capture/custom');
  t.check('headed Custom session', (await page.textContent('#appbar h1')) === 'Custom session');
  t.check('with exactly the three ticked', (await exrows(page).count()) === 3);
  const got = await page.evaluate(() =>
    [...document.querySelectorAll('.exrow .exname span')].map((e) => e.textContent));
  t.check('and they are the right three',
    got.join('|') === [names[0], names[3], names[6]].join('|'));
  t.check('in the order the programme lists them, not the order tapped', await page.evaluate(() => {
    const order = [];
    for (const k of sessionKeys()) for (const e of S.templates[k].exercises) order.push(e.id);
    const picked = S.customPick;
    return picked.every((id, i) => i === 0 || order.indexOf(picked[i - 1]) < order.indexOf(id));
  }));
  t.check('the picks are remembered', (await page.evaluate(() => kvGet('customPick'))).length === 3);

  /* ---------- it behaves like any other session ---------- */
  t.check('the sets can be marked', (await page.locator('.setbtn').count()) === 3);
  await exrows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(700);
  const e1 = await today(page);
  t.check('one set puts it on record without a Save', !!e1);
  t.check('filed as a custom session', e1 && e1.sessions.join(',') === 'custom');
  t.check('with the ticked exercise in it', e1 && e1.exercises[0].name === names[0]);
  t.check('one of three', e1 && e1.exercises[0].sets === 1 && e1.exercises[0].plan === 3);
  t.check('tapping the name still shows its history',
    await page.evaluate(async () => { document.querySelector('.exrow .exname').click();
      await new Promise((r) => setTimeout(r, 400));
      const ok = !!document.querySelector('.histcard'); closeOverlay(); return ok; }));
  await page.click('#bSave');
  await page.waitForTimeout(1100);
  t.check('finishing lands on Home', (await page.evaluate(() => location.hash)) === '#home');
  t.check('the timeline badge reads Custom, not the raw key',
    (await page.textContent('#feed .badge')) === 'Custom');
  await page.click('#feed .card');
  await page.waitForTimeout(700);
  t.check('and the entry opens headed Custom session',
    (await page.textContent('#appbar h1')).startsWith('Custom session · '));

  /* ---------- it is not part of the programme ---------- */
  t.check('it did not become a session', await page.evaluate(() =>
    !sessionKeys().includes('custom') && !S.templates.custom));
  t.check('nor can it be scheduled on a day', await page.evaluate(() =>
    !S.plan.includes('custom')));
  await go(page, 'settings');
  t.check('the Exercises tab does not list it',
    !(await page.textContent('#main')).includes('Custom session'));
  t.check('and the report leaves it out of the programme', await page.evaluate(() =>
    !reportModel().programme.some((p) => p.key === 'custom')));

  /* ---------- second time round ---------- */
  await go(page, 'capture');
  t.check('the card now says how many were picked last time',
    /3 last time/.test(await page.textContent('#bCustom')));
  await page.click('#bCustom');
  await page.waitForTimeout(600);
  t.check('nothing is pre-ticked, so a fresh pick stays fresh',
    (await page.locator('.pickex.on').count()) === 0);
  t.check('but last time is one tap away',
    (await page.textContent('#main')).includes('Same as last time · 3 exercises'));
  await page.locator('button:has-text("Same as last time")').click();
  await page.waitForTimeout(350);
  t.check('which ticks them all again', (await page.locator('.pickex.on').count()) === 3);
  t.check('and the button agrees',
    (await page.textContent('.pickbar .btn')) === 'Start session · 3 exercises');

  /* ---------- a pick that no longer exists ---------- */
  await page.evaluate(async () => {
    await kvSet('customPick', ['gone-1', 'gone-2']);
    S.customPick = ['gone-1', 'gone-2'];
  });
  await go(page, 'capture/custom');
  await page.waitForTimeout(700);
  t.check('a stale pick sends him back to the picker rather than an empty session',
    (await page.evaluate(() => location.hash)) === '#pick');

  await wipe(page);
  await browser.close();
  t.end(errs);
})();
