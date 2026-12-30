/* Taking an exercise off a session that is already running. Today only: the
   programme keeps it for next time. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('remove');

const rows = (page) => page.locator('.exrow');
/* the name button holds the name; the clock beside it is an svg with no text */
const names = (page) => page.evaluate(() =>
  [...document.querySelectorAll('.exrow .exname')].map((e) => e.textContent.trim()));
const today = (page) => page.evaluate(() =>
  S.entries.find((e) => e.type === 'workout' && e.date === todayStr()) || null);
const wipe = (page) => page.evaluate(async () => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  try { localStorage.clear(); } catch (e) {}
  await loadState();
});
/* confirm() is answered in the page rather than through the dialog event, so a
   test can both count the questions and choose the answer */
const asked = (page) => page.evaluate(() => window.__asked || 0);
const reset = (page) => page.evaluate(() => { window.__asked = 0; });
const answer = (page, v) => page.evaluate((a) => { window.__answer = a; }, v);

(async () => {
  const { browser, ctx, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  await ctx.addInitScript(() => {
    window.__asked = 0; window.__answer = true;
    window.confirm = (m) => { window.__asked++; window.__lastAsk = m; return window.__answer; };
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  await wipe(page);

  /* ---------- the button is there, and only while capturing ---------- */
  await go(page, 'capture/B');
  const all = await names(page);
  t.check('a session to work with', all.length >= 4);
  t.check('every row offers a remove', (await page.locator('.rmbtn').count()) === all.length);
  t.check('and it says what it does',
    (await page.getAttribute('.rmbtn', 'title')) === 'Not doing this one today');

  /* ---------- removing one that was never touched ---------- */
  await reset(page);
  await rows(page).nth(1).locator('.rmbtn').click();
  await page.waitForTimeout(600);
  t.check('the row goes', (await rows(page).count()) === all.length - 1);
  t.check('it is the one tapped', !(await names(page)).includes(all[1]));
  t.check('and the others are untouched',
    (await names(page)).join('|') === all.filter((n) => n !== all[1]).join('|'));
  t.check('nothing was asked, since nothing was logged', (await asked(page)) === 0);
  t.check('nothing went on the record either', (await today(page)) === null);
  t.check('the counter follows',
    (await page.textContent('#doneCount')).startsWith('0 of ' + (all.length - 1)));

  /* ---------- + Add exercise puts it back ---------- */
  await page.click('#bAddEx');
  await page.waitForTimeout(350);
  const opts = await page.locator('#fAddEx option').allTextContents();
  t.check('the removed one is offered again', opts.some((o) => o.endsWith('· ' + all[1])));
  await page.selectOption('#fAddEx', { label: opts.find((o) => o.endsWith('· ' + all[1])) });
  await page.waitForTimeout(500);
  t.check('and comes back', (await names(page)).includes(all[1]));
  t.check('at the foot of the list', (await names(page)).slice(-1)[0] === all[1]);

  /* ---------- it sticks across leaving the screen ---------- */
  await rows(page).nth(0).locator('.rmbtn').click();
  await page.waitForTimeout(500);
  await go(page, 'home');
  await page.waitForTimeout(300);
  await go(page, 'capture/B');
  await page.waitForTimeout(500);
  t.check('a removal survives walking away and coming back',
    !(await names(page)).includes(all[0]));
  t.check('the rest of the session is still there',
    (await rows(page).count()) === all.length - 1);

  /* ---------- but the programme is untouched ---------- */
  t.check('the session template still holds it', await page.evaluate((n) =>
    S.templates.B.exercises.some((e) => e.name === n), all[0]));
  t.check('and so does the library', await page.evaluate((n) => !!libFind(n), all[0]));
  t.check('so a fresh session has it back', await page.evaluate(async () => {
    try { localStorage.removeItem('shoulder.capture.draft'); } catch (e) {}
    return true;
  }));
  await go(page, 'capture/B');
  await page.waitForTimeout(500);
  t.check('once the draft is cleared, every exercise returns',
    (await rows(page).count()) === all.length);

  /* ---------- removing one that is already on the record ---------- */
  await wipe(page);
  await go(page, 'capture/B');
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(700);
  t.check('a set put it on the record', (await today(page)).exercises.length === 1);
  await reset(page); await answer(page, true);
  await rows(page).nth(0).locator('.rmbtn').click();
  await page.waitForTimeout(800);
  t.check('this time it asks first', (await asked(page)) === 1);
  t.check('and says what it is about to do',
    /already logged/.test(await page.evaluate(() => window.__lastAsk || '')));
  t.check('and takes it off the record', (await today(page)) === null);
  t.check('the row is gone too', !(await names(page)).includes(all[0]));

  /* ---------- declining the question leaves everything alone ---------- */
  await wipe(page);
  await go(page, 'capture/B');
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(700);
  await answer(page, false);
  const n0 = await rows(page).count();
  await rows(page).nth(0).locator('.rmbtn').click();
  await page.waitForTimeout(700);
  t.check('saying no keeps the row', (await rows(page).count()) === n0);
  t.check('and keeps it on the record', !!(await today(page)));
  t.check('with its set intact', (await today(page)).exercises[0].sets === 1);

  /* ---------- one removal does not disturb another exercise's record ---------- */
  await answer(page, true);
  await rows(page).nth(1).locator('.setbtn').click();
  await page.waitForTimeout(700);
  t.check('two on the record now', (await today(page)).exercises.length === 2);
  await rows(page).nth(1).locator('.rmbtn').click();
  await page.waitForTimeout(800);
  const left = await today(page);
  t.check('removing the second leaves the first', left && left.exercises.length === 1);
  t.check('and it is the right one', left.exercises[0].name === all[0]);

  /* ---------- finishing does not ask a second time ---------- */
  await reset(page);
  await page.click('#bSave');
  await page.waitForTimeout(1200);
  t.check('Save does not re-ask about what was already removed', (await asked(page)) === 0);
  t.check('and the day holds only what was kept',
    (await today(page)).exercises.length === 1);

  /* ---------- editing a past workout still uses Skip, not remove ---------- */
  const id = await page.evaluate(() => S.entries.find((e) => e.type === 'workout').id);
  await go(page, 'editworkout/' + id);
  await page.waitForTimeout(400);
  t.check('the edit screen has no remove button', (await page.locator('.rmbtn').count()) === 0);
  t.check('it still has Skip', (await page.locator('.skipbtn').count()) >= 1);

  await wipe(page);
  await browser.close();
  t.end(errs);
})();
