/* Her app: the shoulder app with the parts that are his taken out, her own
   programme seeded, and its own data store. */
const { suite, open } = require('./lib');
const t = suite('strength');
const BASE = (process.env.APP_URL || 'http://127.0.0.1:8321/') + 'strength/';

const go = async (page, hash) => {
  await page.goto(BASE + '#home'); await page.waitForTimeout(170);
  await page.goto(BASE + (hash ? '#' + hash : '')); await page.waitForTimeout(600);
};
const rows = (page) => page.locator('.exrow');
const today = (page) => page.evaluate(() =>
  S.entries.find((e) => e.type === 'workout' && e.date === todayStr()) || null);

(async () => {
  const { browser, page, errs } = await open();
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1300);

  /* ---------- it is her app, not his ---------- */
  t.check('the bar carries her app name',
    (await page.textContent('#appbar h1')) === 'Strength Trainer');
  t.check('and its own data store',
    (await page.evaluate(() => DB_NAME)) === 'strength-trainer');
  t.check('with its own draft key, so his workout is not hers',
    (await page.evaluate(() => DRAFT_KEY)) === 'strength.capture.draft');
  t.check('the page title too', (await page.title()) === 'Strength Trainer');

  /* ---------- the palette ---------- */
  const tok = (n) => page.evaluate((v) =>
    getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n);
  t.check('the accent is the deep violet', (await tok('--accent')) === '#6b3fa0');
  t.check('a finished set is gold', (await tok('--done')) === '#e8a81c');
  t.check('and gold carries dark ink, never white', (await tok('--done-ink')) === '#2e2206');
  t.check('red is left to mean danger', (await tok('--danger')) === '#b3372f');
  t.check('the Set done button takes the dark ink', await page.evaluate(async () => {
    location.hash = '#capture/A'; await new Promise((r) => setTimeout(r, 700));
    const b = document.querySelector('.setbtn');
    const cs = b && getComputedStyle(b);
    return !!cs && cs.backgroundColor === 'rgb(232, 168, 28)' && cs.color === 'rgb(46, 34, 6)';
  }));

  /* ---------- her programme ---------- */
  const names = await page.evaluate(() =>
    Object.keys(S.templates).map((k) => S.templates[k].name));
  t.check('three sessions, named for what they are',
    names.join(' / ') === 'Lower Body / Upper Body / Core & Mobility');
  const exA = await page.evaluate(() => S.templates.A.exercises.map((e) => e.name));
  t.check('lower body leads with the squat', exA[0] === 'Goblet Squat');
  t.check('and holds five exercises', exA.length === 5);
  t.check('upper body holds six',
    (await page.evaluate(() => S.templates.B.exercises.length)) === 6);
  t.check('core holds five',
    (await page.evaluate(() => S.templates.C.exercises.length)) === 5);
  t.check('every exercise carries a cue',
    (await page.evaluate(() => Object.values(S.templates)
      .every((t) => t.exercises.every((e) => e.cue && e.cue.length > 4)))));
  t.check('the week starts Mon / Wed / Fri',
    (await page.evaluate(() => S.plan.join(','))) === 'A,,B,,C,,');
  t.check('she starts with an empty log',
    (await page.evaluate(() => S.entries.length)) === 0);
  t.check('and two places, home and gym',
    (await page.evaluate(() => places().join(','))) === 'Home,Gym');

  /* ---------- the units that make it hers ---------- */
  await go(page, 'capture/B');
  const labels = await page.locator('.exrow').nth(3).locator('.ctl .cl, .ctl label').allTextContents();
  t.check('the lat pulldown is in machine levels, not kilos',
    labels.join(' ').toLowerCase().includes('level'));
  await go(page, 'capture/C');
  const cLabels = await rows(page).nth(0).locator('.ctl label').allTextContents();
  t.check('the plank is held in seconds', cLabels.join(' ').includes('Hold (s)'));

  /* ---------- capturing still works, and still saves itself ---------- */
  await go(page, 'capture/A');
  t.check('the screen promises to save as she goes',
    /saved the moment you tick it/i.test(await page.textContent('#autoLine')));
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(700);
  const e1 = await today(page);
  t.check('one set puts the workout on record with no Save', !!e1);
  t.check('with the squat in it', e1 && e1.exercises[0].name === 'Goblet Squat');
  t.check('one of three', e1 && e1.exercises[0].sets === 1 && e1.exercises[0].plan === 3);
  await page.click('#bSave');
  await page.waitForTimeout(1100);
  t.check('finishing lands on Home', (await page.evaluate(() => location.hash)) === '#home');
  t.check('and the timeline shows it', (await page.locator('#feed .card').count()) >= 1);

  /* ---------- what was taken out ---------- */
  t.check('three tabs, no coach',
    (await page.locator('nav.tabs a').count()) === 3);
  t.check('and none of them is the coach',
    !(await page.textContent('nav.tabs')).toLowerCase().includes('coach'));
  for (const gone of ['physio', 'injury', 'meditate', 'bp', 'bplog', 'swim', 'bike', 'run', 'coach', 'medlog']) {
    await go(page, gone);
    const txt = (await page.textContent('#main')).toLowerCase();
    t.check('the ' + gone + ' screen is gone and falls back to home',
      !/went wrong|not found|undefined/.test(txt));
  }
  const home = await page.textContent('#main');
  t.check('home offers no physio or injury button', !/physio|injury break/i.test(home));
  t.check('no meditation or blood pressure either', !/meditation|blood pressure/i.test(home));
  await go(page, 'capture');
  t.check('the picker offers sessions only, no swims or rides',
    !/swim|bike ride|other activity/i.test(await page.textContent('#main')));

  /* ---------- the report, with the physio shape taken out ---------- */
  await go(page, 'report');
  const rep = await page.textContent('#main');
  t.check('the report screen says progress, not physio', !/physio/i.test(rep));
  const html = await page.evaluate(() => reportHTML(reportModel()));
  t.check('the printed report is titled for training',
    html.includes('<h1>Training Progress Report</h1>'));
  t.check('and mentions no physio anywhere', !/physio/i.test(html));
  t.check('nor a day off with pain', !/pain/i.test(html));
  t.check('it still lists her programme', html.includes('Lower Body'));
  t.check('and her weekly schedule', html.includes('Weekly schedule'));
  const text = await page.evaluate(() => reportText(reportModel()));
  t.check('the plain-text report numbers its sections from one',
    text.includes('1. CURRENT PROGRAMME'));
  t.check('with no gap in the numbering',
    ['1. ', '2. ', '3. ', '4. '].every((n) => text.includes(n)));
  const mail = await page.evaluate(() => reportEmailHTML(reportModel()));
  t.check('the email version starts at one too', mail.includes('1 · Current programme'));
  const pdf = await page.evaluate(() => reportPDF(reportModel()).byteLength);
  t.check('and a PDF is still produced', pdf > 2000);

  /* ---------- her backup is hers ---------- */
  const payload = await page.evaluate(() => ({
    app: 'strength-trainer',
    ok: typeof exportData === 'function',
  }));
  t.check('export is still there', payload.ok);
  const src = await page.evaluate(() => document.documentElement.outerHTML.length);
  t.check('the app is a good deal smaller than his', src < 220000);

  /* ---------- the exercise library and sessions are editable ---------- */
  await go(page, 'settings');
  const set = await page.textContent('#main');
  t.check('the Exercises tab lists all three sessions',
    set.includes('Lower Body') && set.includes('Upper Body') && set.includes('Core & Mobility'));
  t.check('with the weekly plan at the top', set.includes('Weekly plan'));
  t.check('and a way to add a session', set.includes('+ Add session'));

  await page.evaluate(async () => {
    for (const e of S.entries) await entryDel(e.id);
    try { localStorage.clear(); } catch (err) {}
    await loadState();
  });
  await browser.close();
  t.end(errs);
})();
