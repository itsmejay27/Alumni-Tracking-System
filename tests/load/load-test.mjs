// Load test of the LIVE site (https://omsualumnitrack.site by default).
//
// Simulates many users browsing at the same time. Each virtual user opens the site the way a
// browser does (the page, then its JavaScript and CSS files), waits a moment like a person
// reading, then opens another page. Like a real browser, a user downloads the JavaScript and CSS
// once and keeps them (browser cache); later pages only load the page itself. It measures requests per second, response times
// and errors for every kind of request.
//
// Usage (Command Prompt):   npm run test:load
// Change the load:          set USERS=50&& set DURATION=30&& npm run test:load
// Test another address:     set TARGET=https://example.com&& npm run test:load
import { Agent, ProxyAgent, request } from 'undici';

const TARGET = (process.env.TARGET || 'https://omsualumnitrack.site').replace(/\/+$/, '');
const USERS = Number(process.env.USERS || 100); // users browsing at the same time
const DURATION = Number(process.env.DURATION || 60); // seconds
const THINK_MS = Number(process.env.THINK_MS || 1000); // pause between page visits
const P99_LIMIT_MS = 2000;

// Uses a proxy only if the computer is set up with one (HTTPS_PROXY); otherwise connects directly
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const dispatcher = proxy ? new ProxyAgent({ uri: proxy, connections: USERS }) : new Agent({ connections: USERS, keepAliveTimeout: 30_000 });
const UA = 'OMSU-Alumni-Track-load-test';

async function get(url, compressed = true) {
  const headers = compressed ? { 'accept-encoding': 'gzip, br', 'user-agent': UA } : { 'user-agent': UA };
  const res = await request(url, { headers, dispatcher });
  const body = Buffer.from(await res.body.arrayBuffer());
  return { status: res.statusCode, server: String(res.headers['server'] || ''), bytes: body.length, text: () => body.toString('utf8') };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Find the real file names from the live home page
const home = await get(TARGET + '/', false);
if (home.status !== 200) {
  console.error(`Could not open ${TARGET} (status ${home.status}).`);
  process.exit(1);
}
const html = home.text();
const js = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
const css = html.match(/href="(\/assets\/[^"]+\.css)"/)?.[1];
if (!js || !css) {
  console.error('Could not find the JavaScript or CSS file on the home page.');
  process.exit(1);
}

const ROUTES = { home: 'Home page (/)', deep: 'Deep link to an inner page (/jobs)', js: 'Main JavaScript file (first visit)', css: 'CSS file (first visit)', page: 'Page visit (all files needed)' };
const stats = Object.fromEntries(Object.keys(ROUTES).map((k) => [k, { times: [], errors: 0, bytes: 0, why: {} }]));

async function timed(key, path) {
  const s = stats[key];
  const t = performance.now();
  try {
    const r = await get(TARGET + path);
    s.times.push(performance.now() - t);
    s.bytes += r.bytes;
    if (r.status !== 200) {
      s.errors++;
      const reason = `HTTP ${r.status}${r.server ? ' from ' + r.server : ''}`;
      s.why[reason] = (s.why[reason] || 0) + 1;
      return false;
    }
    return true;
  } catch (e) {
    s.times.push(performance.now() - t);
    s.errors++;
    const reason = e.code || e.message;
    s.why[reason] = (s.why[reason] || 0) + 1;
    return false;
  }
}

// 2. Each virtual user: open a page like a browser, read for a moment, repeat
const end = Date.now() + DURATION * 1000;
async function user(n) {
  await sleep((n / USERS) * THINK_MS); // users arrive spread over the first second
  let visit = n;
  let cached = false;
  while (Date.now() < end) {
    const t = performance.now();
    const deep = visit++ % 2 === 1;
    let ok = await timed(deep ? 'deep' : 'home', deep ? '/jobs' : '/');
    if (!cached) {
      ok = (await Promise.all([timed('js', js), timed('css', css)])).every(Boolean) && ok;
      cached = ok;
    }
    stats.page.times.push(performance.now() - t);
    if (!ok) stats.page.errors++;
    await sleep(THINK_MS);
  }
}

console.log(`\nLoad test of the LIVE site: ${TARGET}`);
console.log(`${USERS} users browsing at the same time for ${DURATION}s (${THINK_MS / 1000}s pause between pages)\n`);
const started = performance.now();
await Promise.all(Array.from({ length: USERS }, (_, i) => user(i)));
const seconds = (performance.now() - started) / 1000;
await dispatcher.close();

const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.ceil((p / 100) * arr.length) - 1)] : 0);
const rows = Object.entries(ROUTES).map(([k, name]) => {
  const s = stats[k];
  s.times.sort((a, b) => a - b);
  return {
    Route: name,
    'Req/sec': Math.round(s.times.length / seconds),
    'Avg ms': Number((s.times.reduce((a, b) => a + b, 0) / (s.times.length || 1)).toFixed(1)),
    'p99 ms': Math.round(pct(s.times, 99)),
    'Total requests': s.times.length,
    Errors: s.errors,
  };
});
console.table(rows);
for (const [k, name] of Object.entries(ROUTES)) {
  const list = Object.entries(stats[k].why);
  if (list.length) console.log(`Errors on ${name}: ${list.map(([r, n]) => `${r} x${n}`).join(', ')}`);
}
const requests = rows.slice(0, 4).reduce((a, r) => a + r['Total requests'], 0);
const errors = rows.slice(0, 4).reduce((a, r) => a + r.Errors, 0);
const mb = Object.values(stats).slice(0, 4).reduce((a, s) => a + s.bytes, 0) / 1048576;
console.log(`Pages opened: ${stats.page.times.length}, requests: ${requests}, errors: ${errors}, data received: ${mb.toFixed(1)} MB`);

const failed = rows.filter((r) => r.Errors > 0 || r['p99 ms'] > P99_LIMIT_MS);
if (failed.length) {
  console.log(`FAIL: ${failed.map((r) => r.Route).join(', ')} had errors or p99 over ${P99_LIMIT_MS} ms`);
  process.exit(1);
}
console.log(`PASS: no errors and 99% of requests answered in under ${P99_LIMIT_MS} ms`);
