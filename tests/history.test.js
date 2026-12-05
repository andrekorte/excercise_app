/* Tapping an exercise name mid-workout shows what was lifted last time —
   the numbers, in a table, without leaving the session. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('history');

const rows = (page) => page.locator('.exrow');
const sheet = (page) => page.locator('.histcard');
const seed = (page, spec) => page.evaluate(async (s) => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0'); };
  const t = S.templates[s.session];
  for (let i = 0; i < s.days.length; i++) {
    const day = s.days[i], back = (s.days.length - i) * 3;
    await entryPut({ id: uid(), type: 'workout', session: s.session, sessions: [s.session],
      date: day.today ? todayStr() : iso(back), createdAt: Date.now() - back * 86400000,
      note: day.note || '',
      exercises: t.exercises.map((e, j) => {
        const r = { name: e.name, cue: e.cue, load: JSON.parse(JSON.stringify(e.load)),
          sets: e.sets, reps: e.reps, mode: e.mode, skipped: false,
          youtube: '', videoId: null, videoOwned: false };
        if (j === s.at) {
          if (day.load) r.load = day.load;
          if (day.did) { r.sets = day.did; r.plan = e.sets; }
          if (day.skipped) r.skipped = true;
          if (day.place) r.place = day.place;
        }
        return r;
      }) });
  }
  await loadState(); render();
}, spec);

(async () => {
  /* a real phone's viewport, so the sheet's cap can be checked against it */
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  /* ---------- the way in ---------- */
  await seed(page, { session: 'B', at: 2, days: [
    { load: { kind: 'kg', value: 5 } }, { load: { kind: 'kg', value: 5 } },
    { load: { kind: 'kg', value: 6 }, note: 'shoulder felt tight' },
    { load: { kind: 'kg', value: 7.5 } },
    { load: { kind: 'kg', value: 7.5 }, did: 1 },
  ] });
  await go(page, 'capture/B');
  t.check('every exercise name is a button', (await page.locator('.exrow .exname').count()) ===
    (await rows(page).count()));
  t.check('and carries a mark that there is something behind it',
    (await rows(page).nth(0).locator('.exname svg').count()) === 1);
  t.check('nothing is open to begin with', (await sheet(page).count()) === 0);

  await rows(page).nth(2).locator('.exname').click();
  await page.waitForTimeout(400);
  t.check('tapping the name opens the sheet', (await sheet(page).count()) === 1);
  t.check('headed with the exercise',
    (await sheet(page).locator('h3').textContent()) === 'Bent Over Row (DB)');

  /* ---------- the data ---------- */
  const cells = await page.$$eval('.histtable tr:not(.n)', (trs) =>
    trs.map((tr) => [...tr.children].map((td) => td.textContent)));
  t.check('one row per session, newest first', cells.length === 5);
  t.check('the newest is the one on top', cells[0][1] === '7.5 kg');
  t.check('and the oldest at the bottom', cells[4][1] === '5 kg');
  t.check('sets and reps sit alongside the weight', cells[1][2] === '3 × 10');
  t.check('a session cut short says so', cells[0][2] === '1 of 3 × 10');
  t.check('the dates read as dates', /\w{3}, \w{3} \d/.test(cells[0][0]));
  t.check("the day's note comes with it",
    (await page.locator('.histtable tr.n').count()) === 1);
  t.check('and it is the note that was written',
    (await page.locator('.histtable tr.n').textContent()).includes('shoulder felt tight'));

  /* ---------- the summary ---------- */
  const sub = await page.locator('.histsub').textContent();
  t.check('the line on top leads with the last weight', sub.startsWith('Last 7.5 kg'));
  t.check('and says how far it has come', /▲ 2.5 kg since/.test(sub));
  t.check('a rise is marked as a rise', (await page.locator('.histsub .up').count()) === 1);
  t.check('the count is at the foot',
    (await page.locator('.histfoot').textContent()).includes('5 sessions logged'));

  /* ---------- getting out again ---------- */
  await page.locator('.histcard .xbtn').click();
  await page.waitForTimeout(300);
  t.check('the close button shuts it', (await sheet(page).count()) === 0);
  await rows(page).nth(2).locator('.exname').click();
  await page.waitForTimeout(350);
  await page.mouse.click(200, 60);          // the dimmed area above the sheet
  await page.waitForTimeout(300);
  t.check('so does tapping above it', (await sheet(page).count()) === 0);

  /* ---------- it does not disturb the workout ---------- */
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => {
    const e = S.entries.find((x) => x.type === 'workout' && x.date === todayStr());
    return e ? e.exercises.length : 0;
  });
  await rows(page).nth(0).locator('.exname').click();
  await page.waitForTimeout(400);
  t.check('opening it mid-set changes nothing on the record',
    (await page.evaluate(() => {
      const e = S.entries.find((x) => x.type === 'workout' && x.date === todayStr());
      return e ? e.exercises.length : 0;
    })) === before);
  t.check("today's own set is already in the list",
    (await page.locator('.histtable tr.today').count()) === 1);
  await page.evaluate(() => closeOverlay());
  await page.waitForTimeout(250);
  t.check('and the marks are where they were',
    (await rows(page).nth(0).locator('.setmark.on').count()) === 1);

  /* ---------- an exercise with no numbers still has a history ---------- */
  await go(page, 'capture/B');
  await rows(page).nth(0).locator('.exname').click();
  await page.waitForTimeout(400);
  t.check('a band exercise opens too', (await sheet(page).count()) === 1);
  t.check('with its band weight listed',
    (await page.locator('.histtable tr:not(.n) td.l').first().textContent()).includes('band'));
  await page.evaluate(() => closeOverlay());

  /* ---------- nothing logged yet ---------- */
  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    try { localStorage.clear(); } catch (e) {}
    await loadState();
  });
  await go(page, 'capture/A');
  await rows(page).nth(0).locator('.exname').click();
  await page.waitForTimeout(400);
  t.check('an exercise never done yet says so plainly',
    /No sessions logged yet/.test(await page.locator('.histsub').textContent()));
  t.check('with no empty table under it', (await page.locator('.histtable').count()) === 0);
  await page.evaluate(() => closeOverlay());

  /* ---------- a long history is capped and scrolls ---------- */
  await seed(page, { session: 'B', at: 2,
    days: Array.from({ length: 22 }, (_, i) => ({ load: { kind: 'kg', value: 5 + i * 0.5 } })) });
  await go(page, 'capture/B');
  await rows(page).nth(2).locator('.exname').click();
  await page.waitForTimeout(450);
  t.check('a long history shows the most recent fourteen',
    (await page.locator('.histtable tr:not(.n)').count()) === 14);
  t.check('and says how many there are in all',
    (await page.locator('.histfoot').textContent()).includes('Showing 14 of 22'));
  const box = await page.evaluate(() => {
    const c = document.querySelector('.histcard'), b = document.querySelector('.histbody');
    const r = c.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
      width: Math.round(r.width), scroller: getComputedStyle(b).overflowY,
      view: window.innerHeight };
  });
  t.check('the sheet sits on the bottom edge of the screen', box.bottom === box.view);
  t.check('and leaves the top of the screen showing', box.top > 60);
  t.check('it never runs wider than the phone', box.width <= 402);
  t.check('nor taller than the cap, however long the history',
    box.height <= Math.round(box.view * 0.78) + 2);
  t.check('the list inside it is what scrolls, not the sheet', box.scroller === 'auto');

  /* ---------- the same from the edit screen ---------- */
  await page.evaluate(() => closeOverlay());
  const id = await page.evaluate(() =>
    S.entries.find((e) => e.type === 'workout').id);
  await go(page, 'editworkout/' + id);
  await page.waitForTimeout(300);
  await rows(page).nth(2).locator('.exname').click();
  await page.waitForTimeout(400);
  t.check('editing a past workout, the name still opens the history',
    (await sheet(page).count()) === 1);
  await page.evaluate(() => closeOverlay());

  /* ---------- leaving the screen takes the sheet with it ---------- */
  await go(page, 'capture/B');
  await rows(page).nth(2).locator('.exname').click();
  await page.waitForTimeout(350);
  await page.evaluate(() => { location.hash = '#home'; });
  await page.waitForTimeout(600);
  t.check('walking away closes it', (await sheet(page).count()) === 0);

  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    try { localStorage.clear(); } catch (e) {}
  });
  await browser.close();
  t.end(errs);
})();
