// Load test of the LIVE site (https://omsualumnitrack.site by default).
//
// Simulates many users browsing at the same time. Each virtual user opens the site the way a
// browser does (the page, then its JavaScript and CSS files), waits a moment like a person
// reading, then opens another page. Like a real browser, a user downloads the JavaScript and CSS
// once and keeps them (browser cache); later pages only load the page itself. It measures requests per second, response times
// and errors for every kind of request.
//
// Two times are measured for every request:
//   Server time   = from sending the request until the server starts answering (time to first byte).
//                   This is how fast the system responds, and the pass rule uses it.
//   Total time    = server time + downloading the whole file. On a slow home connection this part
//                   depends on the internet speed of the testing computer, not on the system.
//
// Usage (Command Prompt):   npm run test:load
// Change the load:          set USERS=30&& set DURATION=90&& npm run test:load
// Test another address:     set TARGET=https://example.com&& npm run test:load
import { Agent, ProxyAgent, request } from 'undici';

const TARGET = (process.env.TARGET || 'https://omsualumnitrack.site').replace(/\/+$/, '');
const USERS = Number(process.env.USERS || 20); // users browsing at the same time
const DURATION = Number(process.env.DURATION || 60); // seconds
const RAMP = Number(process.env.RAMP || 20); // seconds over which users arrive (not all at once)
const THINK_MS = Number(process.env.THINK_MS || 1000); // pause between page visits
const P99_LIMIT_MS = 2000;

// Uses a proxy only if the computer is set up with one (HTTPS_PROXY); otherwise connects directly
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
// Patient timeouts: a slow home connection should not be counted as a server error
const TIMEOUTS = { connectTimeout: 30_000, headersTimeout: 60_000, bodyTimeout: 60_000 };
const dispatcher = proxy
  ? new ProxyAgent({ uri: proxy, connections: USERS, ...TIMEOUTS })
  : new Agent({ connections: USERS, keepAliveTimeout: 30_000, ...TIMEOUTS });
const UA = 'OMSU-Alumni-Track-load-test';

async function get(url, compressed = true) {
  const headers = compressed ? { 'accept-encoding': 'gzip, br', 'user-agent': UA } : { 'user-agent': UA };
  const t = performance.now();
  const res = await request(url, { headers, dispatcher });
  const ttfb = performance.now() - t; // headers arrived: the server has answered
  const body = Buffer.from(await res.body.arrayBuffer());
  return { status: res.statusCode, server: String(res.headers['server'] || ''), bytes: body.length, ttfb, text: () => body.toString('utf8') };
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

// 2. Check this computer's download speed: the second download of the JavaScript file, so the
//    time to open the connection is not counted
await get(TARGET + js);
const t0 = performance.now();
const probe = await get(TARGET + js);
const probeSec = (performance.now() - t0) / 1000;
const mbps = (probe.bytes * 8) / 1e6 / probeSec;
console.log(`\nYour download speed to the site: about ${mbps.toFixed(1)} Mbps (${(probe.bytes / 1024).toFixed(0)} KB in ${probeSec.toFixed(2)} s)`);
if (mbps < 5) console.log('Your connection is slow; if the test reports timeouts, run it with fewer users: set USERS=10&& npm run test:load');

const ROUTES = { home: 'Home page (/)', deep: 'Deep link to an inner page (/jobs)', js: 'Main JavaScript file (first visit)', css: 'CSS file (first visit)', page: 'Page visit (all files needed)' };
const stats = Object.fromEntries(Object.keys(ROUTES).map((k) => [k, { times: [], server: [], errors: 0, bytes: 0, why: {} }]));

async function timed(key, path) {
  const s = stats[key];
  const t = performance.now();
  try {
    const r = await get(TARGET + path);
    s.times.push(performance.now() - t);
    s.server.push(r.ttfb);
    timed.last = r.ttfb;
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
    s.server.push(performance.now() - t);
    timed.last = performance.now() - t;
    s.errors++;
    const reason = e.code || e.message;
    s.why[reason] = (s.why[reason] || 0) + 1;
    return false;
  }
}

// 3. Each virtual user: open a page like a browser, read for a moment, repeat
const end = Date.now() + DURATION * 1000;
async function user(n) {
  await sleep((n / USERS) * RAMP * 1000); // users arrive one after another, not all at once
  let visit = n;
  let cached = false;
  while (Date.now() < end) {
    const t = performance.now();
    const deep = visit++ % 2 === 1;
    let ok = await timed(deep ? 'deep' : 'home', deep ? '/jobs' : '/');
    let server = timed.last;
    if (!cached) {
      const files = await Promise.all([
        timed('js', js).then((k) => [k, timed.last]),
        timed('css', css).then((k) => [k, timed.last]),
      ]);
      ok = files.every(([k]) => k) && ok;
      server += Math.max(...files.map(([, ms]) => ms)); // the two files load side by side
      cached = ok;
    }
    stats.page.times.push(performance.now() - t);
    stats.page.server.push(server);
    if (!ok) stats.page.errors++;
    await sleep(THINK_MS);
  }
}

console.log(`\nLoad test of the LIVE site: ${TARGET}`);
console.log(`${USERS} users browsing at the same time for ${DURATION}s (arriving over the first ${RAMP}s, ${THINK_MS / 1000}s pause between pages)\n`);
const started = performance.now();
await Promise.all(Array.from({ length: USERS }, (_, i) => user(i)));
const seconds = (performance.now() - started) / 1000;
await dispatcher.close();

const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.ceil((p / 100) * arr.length) - 1)] : 0);
const rows = Object.entries(ROUTES).map(([k, name]) => {
  const s = stats[k];
  s.times.sort((a, b) => a - b);
  s.server.sort((a, b) => a - b);
  const avg = (arr) => Number((arr.reduce((a, b) => a + b, 0) / (arr.length || 1)).toFixed(1));
  return {
    Route: name,
    'Req/sec': Number((s.times.length / seconds).toFixed(1)),
    'Server avg ms': avg(s.server),
    'Server p99 ms': Math.round(pct(s.server, 99)),
    'Total avg ms': avg(s.times),
    'Total p99 ms': Math.round(pct(s.times, 99)),
    Requests: s.times.length,
    Errors: s.errors,
  };
});
console.table(rows);
for (const [k, name] of Object.entries(ROUTES)) {
  const list = Object.entries(stats[k].why);
  if (list.length) console.log(`Errors on ${name}: ${list.map(([r, n]) => `${r} x${n}`).join(', ')}`);
}
const requests = rows.slice(0, 4).reduce((a, r) => a + r.Requests, 0);
const errors = rows.slice(0, 4).reduce((a, r) => a + r.Errors, 0);
const mb = Object.values(stats).slice(0, 4).reduce((a, s) => a + s.bytes, 0) / 1048576;
console.log(`Pages opened: ${stats.page.times.length}, requests: ${requests}, errors: ${errors}, data received: ${mb.toFixed(1)} MB`);

console.log('Server = time until the server starts answering. Total = server time + downloading the file on this computer\'s connection.');
const failed = rows.filter((r) => r.Errors > 0 || r['Server p99 ms'] > P99_LIMIT_MS);
const slowDownload = rows.filter((r) => r['Total p99 ms'] > P99_LIMIT_MS);
if (failed.length) {
  console.log(`FAIL: ${failed.map((r) => r.Route).join(', ')} had errors or a server p99 over ${P99_LIMIT_MS} ms`);
  const all = Object.values(stats).flatMap((s) => Object.keys(s.why)).join(' ');
  if (/TIMEOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN/.test(all))
    console.log('Timeouts come from this computer\'s internet connection, not the server. Try fewer users: set USERS=10&& npm run test:load');
  process.exit(1);
}
console.log(`PASS: no errors and the server started answering 99% of requests in under ${P99_LIMIT_MS} ms`);
if (slowDownload.length)
  console.log(`Note: on this computer's connection (about ${mbps.toFixed(1)} Mbps), the full download took over ${P99_LIMIT_MS} ms for the slowest 1% of: ${slowDownload.map((r) => r.Route).join(', ')}`);
