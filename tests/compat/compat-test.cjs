// Compatibility test of the LIVE site (https://omsualumnitrack.site by default).
// Opens the site in Chromium (Chrome, Edge), Firefox and WebKit (Safari) on six screen sizes and
// checks that the pages display and work: no script errors, no sideways scrolling, and the main
// buttons, forms and pop-ups respond. Nothing is submitted to the server, so no data is changed.
//
// First time only:   npx playwright install
// Run:               npm run test:compat
// Optional: also sign in and open every menu page with a test account (Command Prompt):
//   set TEST_EMAIL=your-test-account@example.com&& set TEST_PASSWORD=its-password&& npm run test:compat
//   Use the correct password: three wrong passwords lock the account for 30 minutes.
const { chromium, firefox, webkit, devices } = require('playwright');

const TARGET = (process.env.TARGET || 'https://omsualumnitrack.site').replace(/\/+$/, '');
const TEST_EMAIL = process.env.TEST_EMAIL || '';
const TEST_PASSWORD = process.env.TEST_PASSWORD || '';

const viewports = [
  { name: 'Desktop 1920x1080', opts: { viewport: { width: 1920, height: 1080 } } },
  { name: 'Laptop 1366x768', opts: { viewport: { width: 1366, height: 768 } } },
  { name: 'Tablet (iPad Mini)', opts: devices['iPad Mini'] },
  { name: 'Phone (iPhone 13)', opts: devices['iPhone 13'] },
  { name: 'Phone (Pixel 5)', opts: devices['Pixel 5'] },
  { name: 'Small phone 320px', opts: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } },
];

async function checkOverflow(page, step, problems) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) problems.push(`${step}: page scrolls sideways by ${over}px`);
}

// Open a page. A slow connection can stall one load, so try a second time before giving up.
async function open(page, url) {
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
      // Let pictures (like the logo) finish downloading, so leaving the page later does not cut
      // a download in half (Firefox then reports "Image corrupt or truncated")
      await page.waitForLoadState('load', { timeout: 60000 }).catch(() => {});
      return;
    } catch (e) {
      if (attempt >= 2 || !/Timeout/.test(e.message)) throw e;
    }
  }
}

// The site scrolls smoothly (CSS scroll-behavior: smooth). On Safari/WebKit phones a click can land
// while the page is still gliding to the button, so it misses. Scroll first, wait until the page
// stops moving, then click, the way a person waits for the page before tapping.
async function tap(locator) {
  await locator.scrollIntoViewIfNeeded();
  await locator.page().waitForFunction(() => new Promise((done) => {
    let last = window.scrollY, still = 0;
    const tick = () => {
      if (window.scrollY === last) still++; else { still = 0; last = window.scrollY; }
      if (still >= 5) done(true); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), null, { timeout: 15000 }).catch(() => {});
  await locator.click();
}

async function runScenario(browserType, vp) {
  const problems = [];
  const step = (s) => (current = s);
  let current = 'start';
  const browser = await browserType.launch();
  const opts = { ...vp.opts };
  if (browserType.name() === 'firefox') delete opts.isMobile; // not supported by Firefox
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  // Messages that come from outside services, not from the system itself:
  // - the Cloudflare bot-check widget (challenges.cloudflare.com) is a separate website in a frame;
  //   Safari/WebKit reports its own cross-frame security check as an error
  // - Firefox warns that it rejected the "__cf_bm" cookie that Cloudflare sets for the Supabase
  //   database server; it is a privacy notice from the browser and nothing on the page breaks
  // - Firefox reports that the live-update connection (Supabase realtime) "was interrupted while the
  //   page was loading" when the test leaves a page to open another one; every visitor who changes
  //   pages causes this, and the new page opens its own connection
  const outside = (text, where = '') =>
    /challenges\.cloudflare\.com/.test(where) || /challenges\.cloudflare\.com/.test(text) ||
    /Cookie .*__cf_bm.* has been rejected/.test(text) ||
    /The connection to wss:\/\/\S+\/realtime\/\S+ was interrupted while the page was loading/.test(text);
  page.on('pageerror', (e) => {
    if (outside(e.message)) return;
    problems.push(`Script error (${current}): ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const where = m.location()?.url || '';
    if (outside(m.text(), where)) return;
    problems.push(`Console error (${current}): ${m.text().slice(0, 160)}`);
  });

  try {
    // 1. Landing page
    step('landing page');
    await open(page, TARGET + '/');
    if ((await page.title()) !== 'OMSU Alumni Track') problems.push(`Unexpected title: ${await page.title()}`);
    await page.getByRole('heading', { name: /Where has your OMSU degree taken you/i }).waitFor({ timeout: 60000 });
    await checkOverflow(page, 'Landing page', problems);
    for (const section of ['One home for every OMSU graduate', 'Vision, Mission, Goals and Core Values']) {
      if (!(await page.getByText(section).first().count())) problems.push(`Missing section: ${section}`);
    }

    // 2. FAQ opens
    step('FAQ');
    await tap(page.getByRole('button', { name: 'Who can create an account?' }));
    await page.getByText(/OMSU graduates who are in the University graduate records/).waitFor({ timeout: 15000 });

    // 3. Terms of Use and Privacy Policy pop-ups open and close
    for (const doc of ['Terms of Use', 'Privacy Policy']) {
      step(doc);
      await tap(page.getByRole('button', { name: doc }).first());
      const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: doc }) });
      await dialog.waitFor({ timeout: 15000 });
      await checkOverflow(page, doc, problems);
      await tap(dialog.getByRole('button', { name: 'Close' }).first());
      await dialog.waitFor({ state: 'detached', timeout: 15000 });
    }

    // 4. Sign-in panel: shows the form, checks empty fields, reveals the password, opens "Forgot password"
    step('sign-in panel');
    await tap(page.getByRole('button', { name: 'I already have an account' }));
    const panel = page.getByRole('dialog');
    await panel.locator('input[type=email]').waitFor();
    await checkOverflow(page, 'Sign-in panel', problems);
    await panel.getByRole('button', { name: 'Sign In' }).click();
    const msg = await panel.locator('input[type=email]').evaluate((e) => e.validationMessage);
    if (!msg) problems.push('Sign-in panel: empty email was not flagged');
    await panel.locator('input[type=password]').fill('Sample#123');
    await panel.getByRole('button', { name: 'Show password' }).first().click();
    if ((await panel.locator('input[placeholder="••••••••"]').first().getAttribute('type')) !== 'text') problems.push('Show password did not work');
    await panel.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByRole('heading', { name: 'Forgot password' }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: /back/i }).click();

    // 5. Sign-up panel: all fields shown, password strength meter works
    step('sign-up panel');
    await tap(page.getByRole('button', { name: 'Create an alumni account' }));
    await page.getByPlaceholder('Juan').waitFor();
    for (const sel of ['input[placeholder="Dela Cruz"]', 'input[type=date]', 'select', 'input[type=email]', 'input[type=checkbox]']) {
      if (!(await page.getByRole('dialog').locator(sel).count())) problems.push(`Sign-up form is missing ${sel}`);
    }
    await checkOverflow(page, 'Sign-up panel', problems);
    // (the first box may show as text if "Show password" was turned on in the sign-in panel)
    const pw = page.getByRole('dialog').locator('input[placeholder="••••••••"]').first();
    await pw.fill('abc');
    await page.getByText('Weak', { exact: true }).waitFor({ timeout: 15000 });
    await pw.fill('Strong#Pass123');
    await page.getByText('Strong', { exact: true }).waitFor({ timeout: 15000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();

    // 6. A direct link to an inner page still opens the system
    step('deep link');
    await open(page, TARGET + '/jobs');
    await page.getByRole('button', { name: /log in|sign in|I already have an account/i }).first().waitFor({ timeout: 15000 });
    await checkOverflow(page, 'Deep link', problems);

    // 7. Optional: sign in with a test account and open every menu page
    if (TEST_EMAIL && TEST_PASSWORD) {
      step('signed-in pages');
      await open(page, TARGET + '/');
      await page.getByRole('button', { name: 'I already have an account' }).click();
      await page.getByRole('dialog').locator('input[type=email]').fill(TEST_EMAIL);
      await page.getByRole('dialog').locator('input[type=password]').fill(TEST_PASSWORD);
      await page.getByRole('dialog').getByRole('button', { name: 'Sign In' }).click();
      const mobileHeader = page.locator('header.md\\:hidden button').last();
      const openMenu = async () => { if (await mobileHeader.isVisible().catch(() => false)) await mobileHeader.click(); };
      await page.getByRole('button', { name: /sign out/i }).first().waitFor({ state: 'attached', timeout: 30000 });
      await openMenu();
      const nav = page.locator('nav').filter({ visible: true }).last();
      const labels = (await nav.getByRole('button').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
      if (await mobileHeader.isVisible().catch(() => false)) await page.keyboard.press('Escape');
      for (const label of labels) {
        step(`signed-in page "${label}"`);
        await openMenu();
        await page.locator('nav').filter({ visible: true }).last().getByRole('button', { name: label, exact: true }).click();
        await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        await checkOverflow(page, `Signed-in page "${label}"`, problems);
      }
      step('sign out');
      await openMenu();
      await page.getByRole('button', { name: /sign out/i }).filter({ visible: true }).first().click();
      const confirm = page.getByRole('button', { name: /^sign out$/i }).filter({ visible: true });
      if (await confirm.count()) await confirm.last().click().catch(() => {});
    }
  } catch (e) {
    problems.push(`Stopped at ${current}: ${e.message.split('\n')[0]}`);
  } finally {
    await browser.close();
  }
  return problems;
}

(async () => {
  console.log(`\nCompatibility test of the LIVE site: ${TARGET}`);
  console.log(TEST_EMAIL ? `Also signing in as ${TEST_EMAIL}\n` : 'Public pages only (set TEST_EMAIL and TEST_PASSWORD to include signed-in pages)\n');
  const rows = [];
  let anyFail = false;
  for (const bt of [chromium, firefox, webkit]) {
    for (const vp of viewports) {
      let problems;
      let note = '';
      try {
        problems = await runScenario(bt, vp);
        // A time-out usually means the internet was slow for a moment. Run that combination once more.
        if (problems.some((p) => /^Stopped at .*Timeout/.test(p))) {
          console.log(`  [${bt.name()} / ${vp.name}] timed out (${problems.find((p) => /Timeout/.test(p))}), trying once more`);
          problems = await runScenario(bt, vp);
          if (!problems.length) note = ' (2nd try)';
        }
      } catch (e) {
        if (/Executable doesn't exist|browserType.launch/.test(e.message)) {
          anyFail = true;
          rows.push({ Browser: bt.name(), Device: vp.name, Result: 'NOT RUN (run: npx playwright install)' });
          continue;
        }
        problems = [e.message.split('\n')[0]];
      }
      if (problems.length) anyFail = true;
      rows.push({ Browser: bt.name(), Device: vp.name, Result: problems.length ? 'FAIL' : 'PASS' + note });
      problems.forEach((p) => console.log(`  [${bt.name()} / ${vp.name}] ${p}`));
    }
  }
  console.table(rows);
  const passed = rows.filter((r) => r.Result.startsWith('PASS')).length;
  console.log(`${passed} of ${rows.length} combinations passed`);
  process.exit(anyFail ? 1 : 0);
})();
