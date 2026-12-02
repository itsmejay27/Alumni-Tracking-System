// Compatibility test: runs the app in Chromium, Firefox and WebKit (Safari engine)
// on desktop, tablet and phone screen sizes, and checks the main flows work.
// First time only:  npx playwright install
// Then:             npm run build   and   npm run test:compat
const { chromium, firefox, webkit, devices } = require('playwright');
const { preview } = require('vite');
const fs = require('fs');

const PORT = 4174;
const BASE = `http://localhost:${PORT}`;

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

async function runScenario(browserType, vp) {
  const problems = [];
  const browser = await browserType.launch();
  // isMobile is not supported in Firefox
  const opts = { ...vp.opts };
  if (browserType.name() === 'firefox') delete opts.isMobile;
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`JS error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });

  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await checkOverflow(page, 'Login page', problems);

    // Invalid login shows an error
    await page.fill('input[type=email]', 'nobody@gmail.com');
    await page.fill('input[type=password]', 'x');
    await page.click('button[type=submit]');
    if (!(await page.getByText(/invalid credentials/i).isVisible())) problems.push('Invalid login error not shown');

    // Admin login -> analytics dashboard
    await page.fill('input[type=email]', 'admin@omsc.edu.ph');
    await page.fill('input[type=password]', 'admin123');
    await page.click('button[type=submit]');
    await page.getByText('Analytics Dashboard').waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    await checkOverflow(page, 'Analytics dashboard', problems);
    if ((await page.locator('svg.recharts-surface').count()) === 0) problems.push('Charts did not render');

    const isMobileLayout = (vp.opts.viewport?.width || 1920) < 768;
    async function openPage(menu, heading) {
      if (isMobileLayout) await page.locator('header button').click();
      await page.getByRole('button', { name: menu, exact: true }).last().click();
      await page.getByRole('heading', { name: heading }).first().waitFor({ timeout: 10000 });
      await page.waitForTimeout(200);
      await checkOverflow(page, `${menu} page`, problems);
    }

    // Visit every admin page
    for (const [menu, heading] of [['Alumni Records', 'College Alumni Registry'], ['Announcements', 'Announcements & Events'],
      ['Job Board', 'Job Board'], ['Settings', 'Account Settings'], ['Analytics', 'Analytics Dashboard']]) {
      await openPage(menu, heading);
    }

    // Records: search + details popup
    await openPage('Alumni Records', 'College Alumni Registry');
    await page.fill('input[placeholder="Search name, ID..."]', 'zzzznotfound');
    const txt = await page.getByText(/Alumni Directory \(/).textContent();
    if (!/\(0\)/.test(txt)) problems.push(`Search did not filter (${txt})`);
    await page.fill('input[placeholder="Search name, ID..."]', '');
    await page.getByRole('button', { name: /details/i }).filter({ visible: true }).first().click();
    await page.getByText(/^Student ID: /).waitFor();
    await checkOverflow(page, 'Record details popup', problems);
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Sign out
    if (isMobileLayout) await page.locator('header button').click();
    await page.getByRole('button', { name: /sign out/i }).last().click();
    await page.getByRole('button', { name: /sign in/i }).waitFor();

    // Alumni login -> visit every alumni page
    await page.fill('input[type=email]', 'juan.cruz@omsc.edu.ph');
    await page.fill('input[type=password]', 'pw');
    await page.click('button[type=submit]');
    await page.getByText(/JUAN CRUZ/).first().waitFor({ state: 'attached', timeout: 10000 });
    await checkOverflow(page, 'Alumni home', problems);
    for (const [menu, heading] of [['Tracer Survey Form', 'My Alumni Profile'], ['College Officials', 'College Officials Directory'],
      ['Announcements', 'Announcements & Events'], ['Job Board', 'Job Board'], ['Contact Us', 'Contact Us'],
      ['Settings', 'Account Settings'], ['Home', 'Occidental Mindoro State College']]) {
      await openPage(menu, heading);
    }

    // Submit the tracer survey
    await openPage('Tracer Survey Form', 'My Alumni Profile');
    await page.getByRole('button', { name: /save profile records/i }).click();
    await page.getByText('Record Saved Successfully!').waitFor({ timeout: 5000 });
  } catch (e) {
    problems.push(`Flow failed: ${e.message.split('\n')[0]}`);
  } finally {
    await browser.close();
  }
  return problems;
}

(async () => {
  if (!fs.existsSync('dist/index.html')) {
    console.error('dist/ not found. Run "npm run build" first.');
    process.exit(1);
  }
  const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
  const rows = [];
  let anyFail = false;

  for (const bt of [chromium, firefox, webkit]) {
    for (const vp of viewports) {
      let problems;
      try {
        problems = await runScenario(bt, vp);
      } catch (e) {
        if (/Executable doesn't exist|browserType.launch/.test(e.message)) {
          rows.push({ Browser: bt.name(), Device: vp.name, Result: 'SKIPPED (browser not installed - run: npx playwright install)' });
          continue;
        }
        problems = [e.message.split('\n')[0]];
      }
      if (problems.length) anyFail = true;
      rows.push({ Browser: bt.name(), Device: vp.name, Result: problems.length ? 'FAIL' : 'PASS' });
      problems.forEach(p => console.log(`  [${bt.name()} / ${vp.name}] ${p}`));
    }
  }
  server.httpServer.close();
  console.table(rows);
  process.exit(anyFail ? 1 : 0);
})();
