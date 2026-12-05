/* Her app: the core of the shoulder app, on charcoal with red, with the
   report, the health import, the coach and the body logs all gone. */
const { suite, open } = require('./lib');
const t = suite('gymapp');
const BASE = (process.env.APP_URL || 'http://127.0.0.1:8321/') + 'gymapp/';

const go = async (page, hash) => {
  await page.goto(BASE + '#home'); await page.waitForTimeout(170);
  await page.goto(BASE + (hash ? '#' + hash : '')); await page.waitForTimeout(600);
};
const rows = (page) => page.locator('.exrow');
const today = (page) => page.evaluate(() =>
  S.entries.find((e) => e.type === 'workout' && e.date === todayStr()) || null);
/* contrast ratio between two 'rgb(r, g, b)' strings */
const ratio = (a, b) => {
  const L = (c) => { const m = c.match(/\d+/g).slice(0, 3).map(Number);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

(async () => {
  const { browser, page, errs } = await open();
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1300);

  /* ---------- it is hers, and it is named ---------- */
  t.check('the bar carries the name',
    (await page.textContent('#appbar h1')) === "Yeah That's Gym App");
  t.check('so does the page title', (await page.title()) === "Yeah That's Gym App");
  t.check('the home-screen name is the short one',
    (await page.getAttribute('meta[name="apple-mobile-web-app-title"]', 'content')) === 'Gym App');
  t.check('its data store is its own, and is not renamed with the app',
    (await page.evaluate(() => DB_NAME)) === 'strength-trainer');
  t.check('with its own draft key', (await page.evaluate(() => DRAFT_KEY)) === 'strength.capture.draft');

  /* ---------- red on charcoal ---------- */
  const tok = (n) => page.evaluate((v) =>
    getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n);
  t.check('the ground is charcoal', (await tok('--page')) === '#16181c');
  t.check('the accent is red', (await tok('--accent')) === '#ff5f58');
  t.check('with a deeper red for filled buttons', (await tok('--accent-fill')) === '#d6342f');
  t.check('the body paints the charcoal itself', await page.evaluate(() =>
    getComputedStyle(document.body).backgroundColor === 'rgb(22, 24, 28)'));
  t.check('the page is declared dark, so native controls follow', await page.evaluate(() =>
    getComputedStyle(document.documentElement).colorScheme === 'dark'));
  t.check('there is no yellow left anywhere in the palette', await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return !['--accent','--accent-fill','--done','--chart','--chart2','--warn']
      .some((v) => /^#(e8a81c|f0b429|e0a020|eda100)/i.test(cs.getPropertyValue(v).trim()));
  }));

  /* contrast, measured rather than assumed */
  const c = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    const probe = (css) => { const el = document.createElement('div');
      el.style.cssText = css; document.body.appendChild(el);
      const g = getComputedStyle(el); const r = [g.color, g.backgroundColor];
      el.remove(); return r; };
    return {
      body: [cs.color, cs.backgroundColor],
      link: probe('color:var(--accent);background:var(--page)'),
      btn: probe('color:#fff;background:var(--accent-fill)'),
      setdone: probe('color:var(--done-ink);background:var(--done)'),
      muted: probe('color:var(--muted);background:var(--page)'),
    };
  });
  t.check('body text reads on the ground (>7:1)', ratio(c.body[0], c.body[1]) > 7);
  t.check('a red link reads on the ground (>4.5:1)', ratio(c.link[0], c.link[1]) > 4.5);
  t.check('white on a red button reads (>4.5:1)', ratio(c.btn[0], c.btn[1]) > 4.5);
  t.check('Set done reads (>4.5:1)', ratio(c.setdone[0], c.setdone[1]) > 4.5);
  t.check('even the quietest text clears 4.5:1', ratio(c.muted[0], c.muted[1]) > 4.5);
  t.check('nothing on a screen is left on a near-white block', await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('#main *, nav.tabs *, header *').forEach((el) => {
      const b = el.getBoundingClientRect(); if (b.width < 40 || b.height < 14) return;
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (!m || (m.length > 3 && +m[3] < 0.5)) return;
      if ((+m[0] + +m[1] + +m[2]) / 3 > 200) bad.push(el.className || el.tagName);
    });
    return bad.join(',');
  }) === '');

  /* ---------- her programme survived the rebuild ---------- */
  const names = await page.evaluate(() =>
    Object.keys(S.templates).map((k) => S.templates[k].name));
  t.check('three sessions, named for what they are',
    names.join(' / ') === 'Lower Body / Upper Body / Core & Mobility');
  t.check('the week still starts Mon / Wed / Fri',
    (await page.evaluate(() => S.plan.join(','))) === 'A,,B,,C,,');
  t.check('places are home and gym',
    (await page.evaluate(() => places().join(','))) === 'Home,Gym');
  await go(page, 'capture/B');
  t.check('the lat pulldown is still in machine levels',
    (await rows(page).nth(3).locator('.ctl .cl, .ctl label').allTextContents())
      .join(' ').toLowerCase().includes('level'));

  /* ---------- it still does the job ---------- */
  await go(page, 'capture/A');
  await rows(page).nth(0).locator('.setbtn').click();
  await page.waitForTimeout(700);
  const e1 = await today(page);
  t.check('a set goes on record without pressing Save', !!e1);
  t.check('one of three', e1 && e1.exercises[0].sets === 1 && e1.exercises[0].plan === 3);
  t.check('a finished row is ringed in red, not filled in gold', await page.evaluate(async () => {
    document.querySelector('.exrow .donebtn').click();
    await new Promise((r) => setTimeout(r, 300));
    const row = document.querySelector('.exrow.done');
    return !!row && /255, 95, 88/.test(getComputedStyle(row).boxShadow);
  }));
  await page.click('#bSave');
  await page.waitForTimeout(1100);
  t.check('finishing lands on Home', (await page.evaluate(() => location.hash)) === '#home');
  t.check('and the timeline shows it', (await page.locator('#feed .card').count()) >= 1);

  /* ---------- what he asked to be taken out ---------- */
  t.check('three tabs', (await page.locator('nav.tabs a').count()) === 3);
  const home = await page.textContent('#main');
  t.check('home offers nothing but capturing a workout', !/health data|physio|injury|meditation|blood pressure/i.test(home));
  for (const gone of ['report', 'health', 'physio', 'injury', 'meditate', 'bp', 'swim', 'bike', 'run', 'coach']) {
    await go(page, gone);
    t.check('the ' + gone + ' screen is gone and falls back to home',
      !/went wrong|not found|undefined/i.test(await page.textContent('#main')));
  }
  t.check('none of the report code is still shipped', await page.evaluate(() =>
    ['reportModel', 'reportHTML', 'reportText', 'reportPDF', 'viewReport', 'svgChart',
     'viewHealth', 'parseHealthImport', 'applyHealthImport', 'viewCoach']
      .every((n) => typeof window[n] === 'undefined')));
  await go(page, 'settings');
  const set = await page.textContent('#main');
  t.check('settings offers no report', !/report/i.test(set));
  t.check('but still offers a backup', /export|backup/i.test(set));
  t.check('and still lists all three sessions',
    set.includes('Lower Body') && set.includes('Upper Body') && set.includes('Core & Mobility'));

  /* ---------- the old address still reaches it ---------- */
  await page.goto(BASE.replace('/gymapp/', '/strength/'), { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  t.check('the old /strength/ link redirects to the new one',
    page.url().includes('/gymapp/'));

  await page.evaluate(async () => {
    for (const e of S.entries) await entryDel(e.id);
    try { localStorage.clear(); } catch (err) {}
  });
  await browser.close();
  t.end(errs);
})();
