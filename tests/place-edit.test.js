/* A session logged at the wrong gym can be put right from the data table under
   its chart, without disturbing the weight that was actually lifted. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('place-edit');

const seed = (page, rows) => page.evaluate(async (list) => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  /* the first exercise of B varies by place */
  const name = S.templates.B.exercises[0].name;
  const lib = libFind(name);
  lib.places = places().map((n) => ({ name: n, load: { kind: 'kg', value: 10 }, sets: 3, reps: 10 }));
  lib.place = 0;
  mirrorPlace(lib);
  await saveTemplates();
  const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0'); };
  for (let i = 0; i < list.length; i++) {
    const r = list[i], back = (list.length - i) * 3;
    await entryPut({ id: uid(), type: 'workout', session: 'B', sessions: ['B'],
      date: iso(back), createdAt: Date.now() - back * 86400000, note: '',
      exercises: [{ name, cue: '', load: { kind: 'kg', value: r.kg }, sets: 3, reps: r.reps || 12,
        mode: 'reps', skipped: false, place: { i: places().indexOf(r.where), name: r.where },
        youtube: '', videoId: null, videoOwned: false }] });
  }
  await loadState(); render();
  return name;
}, rows);
const logged = (page, name) => page.evaluate((n) => [...S.entries]
  .filter((e) => e.type === 'workout')
  .sort((a, b) => a.date.localeCompare(b.date))
  .map((e) => { const x = e.exercises.find((y) => y.name === n);
    return (x.place ? x.place.name : '—') + ':' + x.load.value + 'x' + x.reps; }), name);

(async () => {
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const where = await page.evaluate(() => places());
  t.check('there are three places to cycle through', where.length === 3);

  const name = await seed(page, [
    { where: where[0], kg: 50 }, { where: where[1], kg: 13.6 },
    { where: where[1], kg: 13.6 }, { where: where[0], kg: 50 },
  ]);
  t.check('four sessions logged', (await logged(page, name)).length === 4);

  await go(page, 'progress/' + encodeURIComponent(name));
  await page.waitForTimeout(600);
  await page.locator('details.datatable summary').first().click();
  await page.waitForTimeout(400);

  /* ---------- the column is there and tappable ---------- */
  const heads = await page.locator('details.datatable th').allTextContents();
  t.check('the table has a Where column', heads.includes('Where'));
  const cells = page.locator('.cellw');
  t.check('every row offers it', (await cells.count()) === 4);
  t.check('and it says how to use it',
    /Tap .*Where.* to move that session/.test(await page.textContent('details.datatable p.cue')));

  /* ---------- one tap moves a session on ---------- */
  const rowsBefore = await logged(page, name);
  const first = await cells.first().textContent();          // newest row, at the top
  await cells.first().click();
  await page.waitForTimeout(900);
  const after = await logged(page, name);
  const moved = after.filter((r, i) => r !== rowsBefore[i]);
  t.check('exactly one session changed', moved.length === 1);
  t.check('it moved to the next place in the list',
    moved[0].split(':')[0] === where[(where.indexOf(first.trim()) + 1) % 3]);
  t.check('the weight it was logged at is untouched',
    moved[0].split(':')[1] === rowsBefore[after.indexOf(moved[0])].split(':')[1]);

  /* ---------- the stored defaults are left alone ---------- */
  const defs = await page.evaluate((n) => { const e = libFind(n);
    return e.places.map((p) => p.name + '=' + p.load.value).join(','); }, name);
  t.check('correcting a label does not rewrite the defaults',
    defs === where.map((w) => w + '=10').join(','));

  /* ---------- tapping round puts it back ---------- */
  await page.locator('.cellw').first().click();
  await page.waitForTimeout(800);
  await page.locator('.cellw').first().click();
  await page.waitForTimeout(900);
  t.check('two more taps bring it back where it started',
    (await logged(page, name)).join('|') === rowsBefore.join('|'));

  /* ---------- the chart follows ---------- */
  await page.locator('.cellw').nth(1).click();
  await page.waitForTimeout(900);
  t.check('the chart now draws a line for the place it moved to',
    await page.evaluate((n) => {
      const pts = progressSeries().get(n);
      return !!pts.split && pts.split.length >= 2;
    }, name));
  t.check('the table stayed open through the change',
    (await page.locator('details.datatable[open]').count()) >= 1);

  /* ---------- an exercise with no places has no column ---------- */
  const plain = await page.evaluate(() => S.templates.B.exercises[1].name);
  await page.evaluate(async (n) => {
    const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
             '-' + String(d.getDate()).padStart(2, '0'); };
    for (let i = 0; i < 2; i++) await entryPut({ id: uid(), type: 'workout', session: 'B',
      sessions: ['B'], date: iso(20 + i), createdAt: Date.now(), note: '',
      exercises: [{ name: n, cue: '', load: { kind: 'kg', value: 20 }, sets: 3, reps: 10,
        mode: 'reps', skipped: false, youtube: '', videoId: null, videoOwned: false }] });
    await loadState(); render();
  }, plain);
  await go(page, 'progress/' + encodeURIComponent(plain));
  await page.waitForTimeout(600);
  await page.locator('details.datatable summary').first().click();
  await page.waitForTimeout(400);
  t.check('an exercise that does not vary by place shows no Where column',
    !(await page.locator('details.datatable th').allTextContents()).includes('Where'));

  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    try { localStorage.clear(); } catch (e) {}
  });
  await browser.close();
  t.end(errs);
})();
