/* The report, cut to two sections: the programme he is on now, and week by
   week what the load did on each exercise in it. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('report');

const build = (page, opts) => page.evaluate(async (o) => {
  for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
  await kvSet('reportName', o.who || '');
  S.plan = ['A', null, 'B', null, 'C', null, null]; await savePlan();
  const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0'); };
  const keys = sessionKeys();
  for (let w = o.weeks - 1; w >= 0; w--) for (let i = 0; i < 2; i++) {
    const k = keys[(w * 2 + i) % keys.length], tpl = S.templates[k]; if (!tpl) continue;
    const back = w * 7 + i * 3;
    const ex = tpl.exercises.map((e) => {
      const L = JSON.parse(JSON.stringify(e.load));
      if (typeof L.value === 'number') L.value = Math.round((L.value + (o.weeks - 1 - w)) * 4) / 4;
      return { name: e.name, cue: e.cue, load: L, sets: e.sets, reps: e.reps,
        mode: e.mode, skipped: false, place: tmplPlace(e), level: tmplLevel(e),
        youtube: '', videoId: null, videoOwned: false };
    });
    if (o.ghost && w > o.weeks - 3) ex.push({ name: 'Rubber Band Pull-apart', cue: '',
      load: { kind: 'bandColor', value: 'green' }, sets: 3, reps: 15, mode: 'reps',
      skipped: false, youtube: '', videoId: null, videoOwned: false });
    await entryPut({ id: uid(), type: 'workout', session: k, sessions: [k], date: iso(back),
      createdAt: Date.now() - back * 86400000, note: 'shoulder felt tight', exercises: ex });
  }
  await loadState(); render();
}, opts);
const model = (page) => page.evaluate(() => {
  const m = reportModel();
  return { sessions: m.workouts.length, weeks: m.weeks.length, dropped: m.dropped,
    who: m.who, progRows: m.prog.length,
    programme: m.programme.map((p) => p.key + ':' + p.rows.length),
    rows: m.prog.map((r) => ({ s: r.session, n: r.name, p: r.place, u: r.unit,
      start: r.start, cells: r.cells, change: r.change })) };
});

(async () => {
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  page.on('dialog', (d) => d.dismiss());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);

  await build(page, { weeks: 20, who: 'André Korte', ghost: true });
  const m = await model(page);

  /* ---------- only two sections, and only what he does now ---------- */
  const html = await page.evaluate(() => reportHTML(reportModel()));
  const heads = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((x) => x[1]);
  t.check('two sections, no more', heads.length === 2);
  t.check('the programme comes first', heads[0] === 'Current programme');
  t.check('then progression', heads[1] === 'Progression');
  t.check('the summary since the last visit is gone', !/since last physio/i.test(html));
  t.check('so is the session log', !/session log/i.test(html));
  t.check('so is the full-data dump', !/full data/i.test(html));
  t.check('and his own notes are not quoted back',
    !html.includes('shoulder felt tight'));
  t.check('an exercise he has stopped doing is not listed',
    !html.includes('Rubber Band Pull-apart'));
  t.check('but it is counted at the foot', m.dropped === 1 && /1 exercise logged earlier/.test(html));

  /* ---------- it is a lot shorter ---------- */
  const words = await page.evaluate((h) => {
    const d = new DOMParser().parseFromString(h, 'text/html');
    return { words: d.body.innerText.trim().split(/\s+/).length,
      rows: d.querySelectorAll('table tr').length };
  }, html);
  t.check('under 600 words', words.words < 600);
  t.check('and under 60 table rows', words.rows < 60);

  /* ---------- section one ---------- */
  t.check('every session in the programme is listed',
    m.programme.length === (await page.evaluate(() => sessionKeys().length)));
  t.check('with the days it runs on', /Session A<span class="days">Mon/.test(html));
  t.check('and the load and sets alongside', /<th>Sets × reps<\/th>/.test(html));

  /* ---------- section two ---------- */
  t.check('twelve week columns', m.weeks === 12);
  t.check('a row per exercise in the programme', m.progRows >= 10);
  t.check('grouped by session, in programme order',
    m.rows.map((r) => r.s).join('') === [...m.rows.map((r) => r.s)].sort().join(''));
  t.check('each row carries a start, a cell per week and a change',
    m.rows.every((r) => r.start != null && r.cells.length === 12));
  t.check('a weight exercise is measured in its own unit',
    m.rows.some((r) => r.u === 'kg') && m.rows.some((r) => r.u === 'kg band'));
  t.check('a band-colour exercise tracks reps instead, and says so',
    m.rows.some((r) => /band · reps$/.test(r.u)));
  t.check('a held exercise tracks seconds', m.rows.some((r) => /· sec$/.test(r.u)));
  t.check('the load going up reads as a rise', m.rows.some((r) => r.change > 0));
  t.check('a rise is marked green in the table', /class="mo rise"/.test(html));
  t.check('a week not trained is a middot', /class="mo none">·</.test(html));

  /* ---------- the name ---------- */
  t.check('his name heads the report', html.includes('André Korte — training report'));
  await page.evaluate(() => kvSet('reportName', '').then(() => { S.reportName = ''; }));
  await page.waitForTimeout(250);
  t.check('and without one it still reads sensibly',
    (await page.evaluate(() => reportHTML(reportModel()).includes('<h1>training report</h1>'))));
  await page.evaluate(async () => { S.reportName = 'André Korte'; await kvSet('reportName', 'André Korte'); });

  /* ---------- all four renderings agree ---------- */
  const out = await page.evaluate(() => {
    const m = reportModel();
    let pdf = 0, err = '';
    try { pdf = reportPDF(m).byteLength; } catch (e) { err = e.message; }
    return { text: reportText(m), mail: reportEmailHTML(m), pdf, err };
  });
  t.check('the PDF still builds', out.err === '' && out.pdf > 2000);
  t.check('and is a fraction of its old size', out.pdf < 60000);
  t.check('the plain text has both sections and nothing else',
    out.text.includes('1. CURRENT PROGRAMME') && out.text.includes('2. PROGRESSION') &&
    !/SESSION LOG|FULL DATA|PHYSIO/i.test(out.text));
  t.check('the email version too',
    out.mail.includes('1 · Current programme') && out.mail.includes('2 · Progression') &&
    !/session log|full data|physio visit/i.test(out.mail));
  t.check('every rendering names him',
    out.text.includes('ANDRÉ KORTE') && out.mail.includes('André Korte'));

  /* ---------- the way in ---------- */
  await go(page, 'progress');
  t.check('Progress carries the report button', (await page.locator('#bReport').count()) === 1);
  t.check('at the very top of the screen', await page.evaluate(() => {
    const b = document.getElementById('bReport'), M = document.getElementById('main');
    return b === M.firstElementChild;
  }));
  await page.click('#bReport');
  await page.waitForTimeout(900);
  t.check('and it opens the report', (await page.evaluate(() => location.hash)) === '#report');
  t.check('which keeps the Progress tab lit',
    (await page.getAttribute('nav.tabs a[data-tab="progress"]', 'class')).includes('active'));
  t.check('with a preview in it', (await page.locator('#rprev').count()) === 1);
  t.check('and a way back to Progress',
    (await page.locator('.backbtn, .cancelbtn').count()) >= 1);

  /* ---------- the name field in settings ---------- */
  await go(page, 'settings');
  t.check('settings offers the name field', (await page.locator('#fWho').count()) === 1);
  t.check('prefilled with what is saved',
    (await page.inputValue('#fWho')) === 'André Korte');
  await page.fill('#fWho', 'A. Korte');
  await page.locator('#fWho').blur();
  await page.waitForTimeout(600);
  t.check('and typing a new one saves it',
    (await page.evaluate(() => kvGet('reportName'))) === 'A. Korte');
  t.check('settings still offers a way to the report',
    (await page.locator('#bRep2').count()) === 1);

  /* ---------- an exercise done at three places ---------- */
  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    const ex = { id: 'tri1', name: 'Triceps', cue: 'Elbows in', load: { kind: 'kg', value: 80 },
      sets: 3, reps: 12, mode: 'reps', youtube: '', videoId: null,
      places: [{ name: 'Home', load: { kind: 'kg', value: 30 }, sets: 3, reps: 12 },
               { name: 'City', load: { kind: 'kg', value: 80 }, sets: 3, reps: 12 },
               { name: 'Dolphins', load: { kind: 'kg', value: 62.5 }, sets: 3, reps: 10 }], place: 1 };
    S.library[ex.id] = ex;
    if (!S.templates.B.items.includes(ex.id)) S.templates.B.items.push(ex.id);
    await saveTemplates();
    const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
             '-' + String(d.getDate()).padStart(2, '0'); };
    const plan = [[56, 'Home', 26], [49, 'City', 70], [35, 'Dolphins', 55],
                  [21, 'Home', 30], [14, 'City', 77.5], [7, 'Dolphins', 62.5]];
    for (const [back, place, kg] of plan)
      await entryPut({ id: uid(), type: 'workout', session: 'B', sessions: ['B'], date: iso(back),
        createdAt: Date.now() - back * 86400000, note: '', exercises: [{ name: 'Triceps', cue: '',
          load: { kind: 'kg', value: kg }, sets: 3, reps: 12, mode: 'reps', skipped: false,
          place: { i: places().indexOf(place), name: place } }] });
    await loadState(); render();
  });
  const tri = await page.evaluate(() => {
    const m = reportModel();
    const rows = m.prog.filter((r) => r.name === 'Triceps');
    const row = tmplRows(S.library.tri1)[0];
    return { count: rows.length, places: rows.map((r) => r.place),
      starts: rows.map((r) => r.start), changes: rows.map((r) => r.change),
      progLoad: row.load, progSets: String(row.sets), progVol: row.vol,
      html: reportHTML(m), text: reportText(m) };
  });
  t.check('the programme names it once, with all three weights',
    tri.progLoad.split(' · ').length === 3);
  t.check('with the sets collapsed, since they are three everywhere', tri.progSets === '3');
  t.check('and the reps spelled out, since one place differs',
    tri.progVol === '3 × 12 home · 3 × 12 city · 3 × 10 dolphins');
  t.check('the progression gives it a line per place', tri.count === 3);
  t.check('each line named for its place',
    tri.places.sort().join(',') === 'City,Dolphins,Home');
  t.check('each starting from what was first lifted there',
    tri.starts.slice().sort((a, b) => a - b).join(',') === '26,55,70');
  t.check('and each rising on its own', tri.changes.every((c) => c > 0));
  t.check('the sheet labels the place beside the name',
    /Triceps<span class="pl">|Triceps <span class="pl">/.test(tri.html));
  t.check('the plain text names each place once',
    tri.text.split('\n').filter((l) => /^Triceps · /.test(l)).length === 3);

  /* ---------- nothing logged yet ---------- */
  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    await loadState();
  });
  await go(page, 'report');
  t.check('with no sessions it says so rather than erroring',
    /Nothing logged yet/.test(await page.textContent('#main')));

  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) => x.type === 'workout')) await entryDel(e.id);
    await kvSet('reportName', '');
    try { localStorage.clear(); } catch (e) {}
  });
  await browser.close();
  t.end(errs);
})();
