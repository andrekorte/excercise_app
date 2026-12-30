/* What the coach is told. Two things went wrong and are fixed here: the
   question never said which exercises today's session held, so a one-off got
   advice about the whole programme; and v70's slimming of the physio report
   quietly took the session log, the full per-exercise data and every note he
   had written out of the coach's feed, because the coach reads that same text. */
const { BASE, suite, open, go } = require('./lib');
const t = suite('coach');

const seed = (page) => page.evaluate(async () => {
  for (const e of S.entries.filter((x) =>
    ['workout', 'injury', 'physio'].includes(x.type))) await entryDel(e.id);
  await kvSet('aiKey', 'sk-test-not-a-real-key');
  const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0'); };
  const keys = sessionKeys();
  for (let w = 12; w >= 0; w--) for (let i = 0; i < 2; i++) {
    const k = keys[(w * 2 + i) % keys.length], tpl = S.templates[k]; if (!tpl) continue;
    const back = w * 7 + i * 3;
    await entryPut({ id: uid(), type: 'workout', session: k, sessions: [k], date: iso(back),
      createdAt: Date.now() - back * 86400000,
      note: (w === 5 && i === 0) ? 'shoulder felt tight on the last set' : '',
      exercises: tpl.exercises.map((e) => ({ name: e.name, cue: e.cue,
        load: JSON.parse(JSON.stringify(e.load)), sets: e.sets, reps: e.reps, mode: e.mode,
        skipped: false, place: tmplPlace(e), level: tmplLevel(e),
        youtube: '', videoId: null, videoOwned: false })) });
  }
  await entryPut({ id: uid(), type: 'injury', date: iso(40), createdAt: Date.now() - 40 * 864e5,
    comments: 'sharp pain front of shoulder after overhead press' });
  await entryPut({ id: uid(), type: 'physio', date: iso(30), createdAt: Date.now() - 30 * 864e5,
    comments: 'told to drop overhead press for three weeks' });
  await loadState(); render();
});
/* the question the card would send, without spending anything on the API */
const askedQuestion = (page) => page.evaluate(async () => {
  let sent = null;
  const real = window.aiStream;
  window.aiStream = async (key, system, messages) => { sent = { system, messages }; return {}; };
  document.querySelector('.aicard .aiask').click();
  await new Promise((r) => setTimeout(r, 400));
  window.aiStream = real;
  return sent;
});

(async () => {
  const { browser, page, errs } = await open({ viewport: { width: 402, height: 812 } });
  page.on('dialog', (d) => d.dismiss());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  await seed(page);

  /* ---------- the data it is given ---------- */
  const d = await page.evaluate(() => coachData());
  t.check('the current programme is still in it', /CURRENT PROGRAMME/.test(d));
  t.check('and the week-by-week progression', /PROGRESSION/.test(d));
  t.check('every session he logged is back', /EVERY SESSION HE HAS LOGGED/.test(d));
  t.check('with every exercise of every one', /EVERY EXERCISE OF EVERY SESSION/.test(d));
  t.check('his note about the session is in it',
    d.includes('shoulder felt tight on the last set'));
  t.check('so is what he wrote about the pain',
    d.includes('sharp pain front of shoulder after overhead press'));
  t.check('and what the physio told him',
    d.includes('told to drop overhead press for three weeks'));
  t.check('a day off with pain is labelled as such', /\tPain\t/.test(d));
  t.check('it is a sendable size', d.length > 4000 && d.length < 400000);

  /* ---------- an exercise that has left the programme is still in the history ---------- */
  await page.evaluate(async () => {
    const iso = (b) => { const d = new Date(); d.setDate(d.getDate() - b);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
             '-' + String(d.getDate()).padStart(2, '0'); };
    await entryPut({ id: uid(), type: 'workout', session: 'B', sessions: ['B'], date: iso(60),
      createdAt: Date.now() - 60 * 864e5, note: '',
      exercises: [{ name: 'Rubber Band Pull-apart', cue: '',
        load: { kind: 'bandColor', value: 'green' }, sets: 3, reps: 15, mode: 'reps',
        skipped: false, youtube: '', videoId: null, videoOwned: false },
        { name: 'Triceps at the gym', cue: '', load: { kind: 'kg', value: 42.5 },
          sets: 3, reps: 12, mode: 'reps', skipped: false,
          place: { i: 2, name: 'Dolphins' }, youtube: '', videoId: null, videoOwned: false },
        { name: 'Skipped one', cue: '', load: { kind: 'kg', value: 5 },
          sets: 3, reps: 10, mode: 'reps', skipped: true,
          youtube: '', videoId: null, videoOwned: false }] });
    await loadState();
  });
  const d2 = await page.evaluate(() => coachData());
  t.check('the report leaves a retired exercise out, as it should',
    !(await page.evaluate(() => reportText(reportModel()).includes('Rubber Band Pull-apart'))));
  t.check('but the coach still sees it', d2.includes('Rubber Band Pull-apart'));
  t.check('the rows say which gym it was done at', /42\.5 kg · Dolphins/.test(d2));
  t.check('and a skipped exercise is marked, not silently dropped',
    /Skipped one\tSKIPPED/.test(d2));

  /* ---------- the question names today's session ---------- */
  await go(page, 'capture/B');
  await page.waitForTimeout(900);
  t.check('the capture screen offers the card', (await page.locator('.aicard').count()) === 1);
  const sent = await askedQuestion(page);
  const q = sent && sent.messages[sent.messages.length - 1].content;
  t.check('it asks something', !!q);
  const inB = await page.evaluate(() => S.templates.B.exercises.map((e) => e.name));
  t.check('every exercise in today\'s session is named',
    inB.every((n) => q.includes(n)));
  t.check('and it says how many there are', q.includes(String(inB.length) + ' exercises'));
  t.check('with an instruction to ignore the rest',
    /ignore anything in my programme that is not on that list/.test(q));
  t.check('the session is named too', q.includes('Session B'));

  /* ---------- a custom session says it is a one-off ---------- */
  await page.evaluate(async () => {
    const ids = sessionKeys().flatMap((k) => (S.templates[k].items || []).slice(0, 1));
    await kvSet('customPick', ids); S.customPick = ids;
  });
  await go(page, 'capture/custom');
  await page.waitForTimeout(900);
  const sent2 = await askedQuestion(page);
  const q2 = sent2 && sent2.messages[sent2.messages.length - 1].content;
  const picked = await page.evaluate(() =>
    S.customPick.map((id) => libEx(id).name));
  t.check('a custom session names its exercises too',
    picked.every((n) => q2.includes(n)));
  t.check('and says it is a one-off, not a usual session',
    /one-off I put together myself/.test(q2));
  t.check('it does not claim to be a programme session', !/Session custom/.test(q2));
  const notPicked = await page.evaluate(() =>
    libAll().map((e) => e.name).filter((n) => !S.customPick.map((i) => libEx(i).name).includes(n)));
  t.check('and nothing he is not doing is named',
    !notPicked.some((n) => q2.includes(n)));

  /* ---------- the list is read when he taps, not when the card appears ---------- */
  await go(page, 'capture/B');
  await page.waitForTimeout(900);
  await page.locator('.exrow').nth(0).locator('.rmbtn').click();
  await page.waitForTimeout(500);
  const sent3 = await askedQuestion(page);
  const q3 = sent3 && sent3.messages[sent3.messages.length - 1].content;
  t.check('an exercise removed before asking is left out of the question',
    !q3.includes(inB[0]));
  t.check('while the rest are still named', inB.slice(1).every((n) => q3.includes(n)));
  t.check('and the count follows', q3.includes(String(inB.length - 1) + ' exercises'));

  await page.evaluate(async () => {
    for (const e of S.entries.filter((x) =>
      ['workout', 'injury', 'physio'].includes(x.type))) await entryDel(e.id);
    await kvSet('aiKey', ''); await kvSet('customPick', []);
    try { localStorage.clear(); } catch (e) {}
  });
  await browser.close();
  t.end(errs);
})();
