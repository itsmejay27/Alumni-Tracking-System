// Load test: serves the production build (dist/) and hammers it with concurrent requests.
// Usage:  npm run test:load            (defaults: 100 connections, 20s per route)
//         set CONNECTIONS=500&& set DURATION=30&& npm run test:load   (Windows cmd)
import { preview } from 'vite';
import autocannon from 'autocannon';
import fs from 'fs';
import path from 'path';

const CONNECTIONS = Number(process.env.CONNECTIONS || 100);
const DURATION = Number(process.env.DURATION || 20);
const PORT = 4173;

if (!fs.existsSync('dist/index.html')) {
  console.error('dist/ not found. Run "npm run build" first.');
  process.exit(1);
}

const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const base = `http://localhost:${PORT}`;

// Test the largest JavaScript file (the heaviest download)
const jsFile = fs.readdirSync('dist/assets').filter(f => f.endsWith('.js'))
  .sort((a, b) => fs.statSync(path.join('dist/assets', b)).size - fs.statSync(path.join('dist/assets', a)).size)[0];
const cssFile = fs.readdirSync('dist/assets').find(f => f.endsWith('.css'));
const routes = [
  { name: 'Home page (index.html)', path: '/' },
  { name: 'SPA deep link', path: '/records' },
  { name: `Largest JS file (${(fs.statSync(path.join('dist/assets', jsFile)).size / 1024).toFixed(0)} KB)`, path: `/assets/${jsFile}` },
  { name: 'CSS bundle', path: `/assets/${cssFile}` },
];

console.log(`\nLoad test: ${CONNECTIONS} concurrent connections, ${DURATION}s per route\n`);
const results = [];
for (const r of routes) {
  process.stdout.write(`Testing ${r.name} ... `);
  const res = await autocannon({ url: base + r.path, connections: CONNECTIONS, duration: DURATION });
  const errors = res.errors + res.timeouts + res.non2xx;
  results.push({
    Route: r.name,
    'Req/sec': Math.round(res.requests.average),
    'Avg latency ms': res.latency.average.toFixed(1),
    'p99 latency ms': res.latency.p99,
    'Total requests': res.requests.total,
    Errors: errors,
  });
  console.log('done');
}
await new Promise(resolve => server.httpServer.close(resolve));

console.table(results);
const failed = results.filter(r => r.Errors > 0 || r['p99 latency ms'] > 2000);
if (failed.length) {
  console.log('FAIL: some routes had errors or p99 latency > 2000ms');
  process.exit(1);
}
console.log('PASS: no errors, p99 latency under 2000ms on every route');
