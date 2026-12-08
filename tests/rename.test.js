/* An exercise is identified by its name everywhere the log is read, so a
   rename has to take the whole past with it — and where a rename already
   split one exercise in two, there has to be a way to put it back. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('rename');

const names = (page) => page.evaluate(() => [...loggedNames().entries()]
  .sort((a, b) => a[0].localeCompare(b[0])));
const seed = (page, spec) => page.evaluate(async (s) => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0'); };
  for (let i = 0; i < s.length; i++) {
    const day = s[i], back = (s.length - i) * 2;
    await entryPut({ id: uid(), type: 'workout', session: 'B', sessions: ['B'],
      date: iso(back), createdAt: Date.now() - back * 86400000, note: '',
      exercises: day.map((r) => ({ name: r.name, cue: '',
        load: { kind: 'kg', value: r.kg }, sets: r.sets || 3, reps: 10,
        mode: 'reps', skipped: false, youtube: '', videoId: null, videoOwned: false })) });
  }
  await loadState(); render();
}, spec);
/* the id of the library exercise with this name */
const libId = (page, name) => page.evaluate((n) => { const e = libFind(n); return e ? e.id : null; }, name);

(async () => {
  const { browser, page, errs } = await open();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  /* ================= renaming carries the history ================= */
  const first = await page.evaluate(() => S.templates.B.exercises[0].name);
  await seed(page, [
    [{ name: first, kg: 5 }], [{ name: first, kg: 6 }], [{ name: first, kg: 7.5 }],
  ]);
  t.check('three sessions logged under the old name',
    (await names(page)).find((r) => r[0] === first)[1] === 3);

  const id = await libId(page, first);
  await go(page, 'exercise/B/' + id);
  await page.waitForTimeout(300);
  t.check('the editor says how much history it carries',
    (await page.textContent('#histNote')).startsWith('3 sessions logged'));
  await page.fill('#fName', 'Leg Curl');
  await page.click('#bSave');
  await page.waitForTimeout(1200);

  const after = await names(page);
  t.check('the old name is gone from the log', !after.some((r) => r[0] === first));
  t.check('and all three sessions are under the new one',
    (after.find((r) => r[0] === 'Leg Curl') || [])[1] === 3);
  t.check('the library carries the new name only',
    (await page.evaluate(() => libAll().map((e) => e.name).filter((n) => n === 'Leg Curl').length)) === 1);
  t.check('the chart has one line, not two', await page.evaluate(() => {
    const s = progressSeries();
    return s.has('Leg Curl') && s.get('Leg Curl').length === 3;
  }));
  t.check('the weights came across intact', await page.evaluate(() =>
    progressSeries().get('Leg Curl').map((p) => p.value).join(',')) === '5,6,7.5');
  t.check('the history sheet finds them all',
    (await page.evaluate(() => exerciseLog('Leg Curl').length)) === 3);

  /* a rename does not disturb anything else in the log */
  const other = await page.evaluate(() => S.templates.B.exercises[1].name);
  await seed(page, [
    [{ name: 'Leg Curl', kg: 8 }, { name: other, kg: 20 }],
    [{ name: 'Leg Curl', kg: 9 }, { name: other, kg: 20 }],
  ]);
  const id2 = await libId(page, 'Leg Curl');
  await go(page, 'exercise/B/' + id2);
  await page.fill('#fName', 'Hamstring Curl');
  await page.click('#bSave');
  await page.waitForTimeout(1200);
  const n2 = await names(page);
  t.check('the renamed one moved', (n2.find((r) => r[0] === 'Hamstring Curl') || [])[1] === 2);
  t.check('and its neighbour is untouched', (n2.find((r) => r[0] === other) || [])[1] === 2);
  t.check('no row was lost along the way',
    (await page.evaluate(() => S.entries.filter((e) => e.type === 'workout')
      .reduce((n, e) => n + e.exercises.length, 0))) === 4);

  /* ================= merging a split that already happened ================= */
  /* the state he is in: old history under a name with no exercise behind it */
  await seed(page, [
    [{ name: 'Leg Pull', kg: 30 }], [{ name: 'Leg Pull', kg: 32.5 }],
    [{ name: 'Leg Pull', kg: 35 }], [{ name: 'Leg Curl', kg: 35 }],
  ]);
  await page.evaluate(async () => {
    /* only the new name is in the list; the old one is history alone */
    const gone = libFind('Leg Pull');
    if (gone) { delete S.library[gone.id];
      for (const k of allSessionKeys()) { const it = S.templates[k].items || [];
        const at = it.indexOf(gone.id); if (at >= 0) it.splice(at, 1); } }
    const keep = libFind('Leg Curl');
    if (!keep) { const e = S.templates.B.exercises[0];
      S.library[e.id].name = 'Leg Curl'; }
    await saveTemplates(); await loadState(); render();
  });
  const split = Object.fromEntries(await names(page));
  t.check('the log is split in two', split['Leg Pull'] === 3 && split['Leg Curl'] === 1);

  const curlId = await libId(page, 'Leg Curl');
  await go(page, 'exercise/B/' + curlId);
  await page.waitForTimeout(300);
  t.check('the merge button is offered', (await page.locator('#bMerge').count()) === 1);
  await page.click('#bMerge');
  await page.waitForTimeout(300);
  const opts = await page.locator('#fMerge option').allTextContents();
  t.check('the orphaned name is on the list',
    opts.some((o) => o.startsWith('Leg Pull · 3 sessions')));
  t.check('and it is marked as no longer in the list',
    opts.find((o) => o.startsWith('Leg Pull')).includes('not in your list'));
  t.check('the exercise itself is not offered as its own source',
    !opts.some((o) => o.startsWith('Leg Curl ·')));

  await page.selectOption('#fMerge', { label: opts.find((o) => o.startsWith('Leg Pull')) });
  await page.waitForTimeout(1200);
  const merged = await names(page);
  t.check('the old name is gone', !merged.some((r) => r[0] === 'Leg Pull'));
  t.check('and all four sessions sit under the kept name',
    (merged.find((r) => r[0] === 'Leg Curl') || [])[1] === 4);
  t.check('they trend as one line', await page.evaluate(() =>
    progressSeries().get('Leg Curl').map((p) => p.value).join(',')) === '30,32.5,35,35');
  t.check('the note on the screen keeps up',
    (await page.textContent('#histNote')).startsWith('4 sessions logged'));

  /* ---------- merging two that are both still in the list ---------- */
  await seed(page, [
    [{ name: 'Leg Curl', kg: 35 }],
    [{ name: 'Lying Leg Curl', kg: 36 }],
  ]);
  await page.evaluate(async () => {
    const a = S.templates.B.exercises[0], b = S.templates.B.exercises[1];
    S.library[a.id].name = 'Leg Curl'; S.library[b.id].name = 'Lying Leg Curl';
    await saveTemplates(); await loadState(); render();
  });
  const keepId = await libId(page, 'Leg Curl');
  const dropId = await libId(page, 'Lying Leg Curl');
  t.check('both are in the list to begin with', !!keepId && !!dropId);
  await go(page, 'exercise/B/' + keepId);
  await page.click('#bMerge');
  await page.waitForTimeout(300);
  const o2 = await page.locator('#fMerge option').allTextContents();
  await page.selectOption('#fMerge', { label: o2.find((o) => o.startsWith('Lying Leg Curl')) });
  await page.waitForTimeout(1200);
  t.check('the merged-away exercise leaves the list',
    (await libId(page, 'Lying Leg Curl')) === null);
  t.check('and leaves every session it was in', await page.evaluate((d) =>
    allSessionKeys().every((k) => !(S.templates[k].items || []).includes(d)), dropId));
  t.check('the one kept holds both histories',
    (await page.evaluate(() => exerciseLog('Leg Curl').length)) === 2);

  /* ---------- the same exercise twice on one day becomes one row ---------- */
  await seed(page, [[{ name: 'Leg Curl', kg: 35, sets: 1 }, { name: 'Leg Pull', kg: 40, sets: 3 }]]);
  await page.evaluate(async () => {
    const a = S.templates.B.exercises[0];
    S.library[a.id].name = 'Leg Curl';
    const gone = libFind('Leg Pull');
    if (gone) delete S.library[gone.id];
    await saveTemplates(); await loadState(); render();
  });
  await page.evaluate(() => renameInLog('Leg Pull', 'Leg Curl'));
  await page.waitForTimeout(600);
  const day = await page.evaluate(() => {
    const e = S.entries.find((x) => x.type === 'workout');
    return e.exercises.map((x) => x.name + '@' + x.load.value + 'x' + x.sets);
  });
  t.check('the day holds one row, not two', day.length === 1);
  t.check('and it is the one that was actually worked', day[0] === 'Leg Curl@40x3');

  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    try { localStorage.clear(); } catch (e) {}
  });
  await browser.close();
  t.end(errs);
})();
