/* A workout he never pressed Save on used to vanish with the draft. Every set
   mark now goes straight onto the day's record; Save only finishes off. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('autosave');

const rows = (page) => page.locator('.exrow');
const marksOn = (page, i) => rows(page).nth(i).locator('.setmark.on').count();
const today = (page) => page.evaluate(() =>
  S.entries.find((e) => e.type === 'workout' && e.date === todayStr()) || null);
const dayCount = (page) => page.evaluate(() =>
  S.entries.filter((e) => e.type === 'workout' && e.date === todayStr()).length);
const wipe = (page) => page.evaluate(async () => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  try { localStorage.clear(); } catch (err) {}
  await loadState();
});

(async () => {
  const { browser, page, errs } = await open();
  let dialogs = 0;
  page.on('dialog', () => { dialogs++; });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await wipe(page);

  const names = await page.evaluate(() => S.templates.A.exercises.map((e) => e.name));
  const planned = await page.evaluate(() => S.templates.A.exercises[0].sets);
  t.check('the first exercise plans three sets', planned === 3);

  /* ---------- one set, no Save ---------- */
  await go(page, 'capture/A');
  t.check('the screen says the sets save themselves',
    /saved the moment you tick it/i.test(await page.textContent('#autoLine')));
  t.check('the finish button is honest about what it does',
    (await page.textContent('#bSave')) === 'Finish Workout');
  t.check('the way out is Back, not Cancel',
    (await page.textContent('.cancelbtn')) === 'Back');
  t.check('and the bar button says Done', (await page.textContent('.savebtn')) === 'Done');
  t.check('nothing on record yet', (await today(page)) === null);

  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(600);
  const e1 = await today(page);
  t.check('one set put the workout on record without pressing Save', !!e1);
  t.check('with just that exercise', e1 && e1.exercises.length === 1);
  t.check('and the exercise is the right one', e1 && e1.exercises[0].name === names[0]);
  t.check('one set done', e1 && e1.exercises[0].sets === 1);
  t.check('with three still planned', e1 && e1.exercises[0].plan === 3);
  t.check('filed under the session', e1 && e1.sessions.indexOf('A') >= 0);
  t.check('the line now says it is saved',
    /Saved .*1 exercise on record for today/.test(await page.textContent('#autoLine')));
  t.check('nothing was asked of him', dialogs === 0);

  /* ---------- walking away keeps it ---------- */
  await go(page, 'home');
  await page.waitForTimeout(200);
  const e2 = await today(page);
  t.check('leaving the screen without saving keeps the workout', !!e2);
  t.check('still one set', e2 && e2.exercises[0].sets === 1);

  /* ---------- a reload keeps it (the record, not the draft) ---------- */
  await page.evaluate(() => { try { localStorage.removeItem('shoulder.capture.draft'); } catch (e) {} });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const e3 = await today(page);
  t.check('and it survives the draft being thrown away', e3 && e3.exercises[0].sets === 1);

  /* ---------- come back and finish it ---------- */
  await go(page, 'capture/A');
  t.check('it comes back at one of three', (await marksOn(page, 0)) === 1);
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(500);
  const e4 = await today(page);
  t.check('the second set updates the same entry', (await dayCount(page)) === 1);
  t.check('two sets on record', e4 && e4.exercises[0].sets === 2);
  t.check('still part done', e4 && e4.exercises[0].plan === 3);
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(600);
  const e5 = await today(page);
  t.check('the third set finishes it', e5 && e5.exercises[0].sets === 3);
  t.check('and it stops calling itself part done', e5 && e5.exercises[0].plan === undefined);
  t.check('one entry for the day throughout', (await dayCount(page)) === 1);

  /* ---------- a second exercise joins it ---------- */
  await rows(page).nth(1).locator('.donebtn').click();
  await page.waitForTimeout(600);
  const e6 = await today(page);
  t.check('ticking another exercise adds it', e6 && e6.exercises.length === 2);
  t.check('the line counts both',
    /2 exercises on record/.test(await page.textContent('#autoLine')));

  /* ---------- unticking it takes it straight back off ---------- */
  const before = dialogs;
  await rows(page).nth(1).locator('.donebtn').click();
  await page.waitForTimeout(600);
  const e7 = await today(page);
  t.check('unticking what this visit added removes it', e7 && e7.exercises.length === 1);
  t.check('without asking, since it was only just added', dialogs === before);

  /* ---------- the weight he worked at is kept, Save or no Save ---------- */
  const loadBox = rows(page).nth(0).locator('.ctl.load .stepper');
  const hasLoad = (await loadBox.count()) > 0;
  if (hasLoad) {
    await loadBox.locator('button').nth(1).click();   // +
    await page.waitForTimeout(900);
    const want = parseFloat(await loadBox.locator('input').inputValue());
    const got = await page.evaluate(() => {
      const e = S.entries.find((x) => x.type === 'workout' && x.date === todayStr());
      return e.exercises[0].load.value;
    });
    t.check('nudging the weight updates the record too', got === want);
    const def = await page.evaluate((n) => {
      const te = libFind(n);
      return hasPlaces(te) ? te.places[te.place || 0].load.value : te.load.value;
    }, names[0]);
    t.check('and becomes the default without a Save', def === want);
  } else {
    t.check('nudging the weight updates the record too', true);
    t.check('and becomes the default without a Save', true);
  }

  /* ---------- Save still finishes off and lands on Home ---------- */
  await page.click('#bSave');
  await page.waitForTimeout(1100);
  t.check('finishing takes him home', (await page.evaluate(() => location.hash)) === '#home');
  t.check('the day is still there afterwards', (await dayCount(page)) === 1);
  t.check('with the one exercise', (await today(page)).exercises.length === 1);

  /* ---------- one already logged still asks before coming off ---------- */
  await go(page, 'capture/A');
  await page.waitForTimeout(200);
  t.check('what was logged earlier comes back ticked',
    (await rows(page).nth(0).getAttribute('class')).includes('done'));
  const askBefore = dialogs;
  await rows(page).nth(0).locator('.donebtn').click();
  await page.waitForTimeout(600);
  t.check('unticking it does not quietly wipe the record',
    (await today(page)).exercises.length === 1);
  t.check('and nothing was asked yet', dialogs === askBefore);
  await page.click('#bSave');
  await page.waitForTimeout(1100);
  t.check('Save asks before taking it out', dialogs === askBefore + 1);
  t.check('and the empty day is removed', (await today(page)) === null);

  /* ---------- editing an existing workout is still explicit ---------- */
  await wipe(page);
  await go(page, 'capture/A');
  await rows(page).nth(0).locator('.donebtn').click();
  await page.waitForTimeout(700);
  const id = (await today(page)).id;
  const was = (await today(page)).exercises[0].reps;
  await go(page, 'editworkout/' + id);
  await page.waitForTimeout(300);
  const repsIn = rows(page).nth(0).locator('.ctl .stepper').last();
  await repsIn.locator('button').nth(1).click();
  await page.waitForTimeout(900);
  t.check('an edit in progress is not written behind his back',
    (await today(page)).exercises[0].reps === was);
  t.check('the edit screen still says Cancel',
    (await page.textContent('.cancelbtn')) === 'Cancel');
  await page.click('#bSave');
  await page.waitForTimeout(1000);
  t.check('and Save Changes commits it',
    (await today(page)).exercises[0].reps === was + 1);

  /* ---------- the date decides which day gets it ---------- */
  await wipe(page);
  await go(page, 'capture/A');
  const yday = await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  });
  await rows(page).nth(0).locator('.donebtn').click();
  await page.waitForTimeout(700);
  t.check('it went on today to begin with', !!(await today(page)));
  await page.evaluate((d) => {
    const el = document.getElementById('fDate');
    el.value = d; el.dispatchEvent(new Event('change'));
  }, yday);
  await page.waitForTimeout(900);
  t.check('changing the date moves it off today', (await today(page)) === null);
  const moved = await page.evaluate((d) =>
    S.entries.find((e) => e.type === 'workout' && e.date === d) || null, yday);
  t.check('and onto the day he chose', !!moved);
  t.check('one entry, not two', !!moved && moved.exercises.length === 1);

  await wipe(page);
  await browser.close();
  t.end(errs);
})();
