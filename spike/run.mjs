// Runs spike/index.html headless: one fresh Chromium context per voice, so no
// cache hides a download. Serves spike/ over gzip on 127.0.0.1, fails if any
// request leaves localhost, and writes spike/results.json and spike/samples/*.wav.
//
//   node spike/run.mjs

import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.dirname(fileURLToPath(import.meta.url));
const VOICE_KEYS = ['heartnano', 'amy-nano', 'amy', 'portuguese', 'portuguese-tiny'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.npz': 'application/octet-stream',
  '.h': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

// Bytes this server sent per request path, as a cross-check on the browser's numbers.
let served = new Map();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) throw Object.assign(new Error('outside root'), { code: 'ENOENT' });
    const target = url.pathname.endsWith('/') ? path.join(file, 'index.html') : file;
    const body = await fs.readFile(target);
    const type = TYPES[path.extname(target)] || 'application/octet-stream';
    const gzip = req.headers['accept-encoding']?.includes('gzip');
    const out = gzip ? await new Promise((ok, no) => zlib.gzip(body, { level: 6 }, (e, b) => (e ? no(e) : ok(b)))) : body;
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': out.length,
      ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
      'Cache-Control': 'no-store',
    });
    res.end(out);
    served.set(url.pathname, { gzipBytes: out.length, rawBytes: body.length });
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500);
    res.end();
    served.set(new URL(req.url, 'http://127.0.0.1').pathname, { status: error.code === 'ENOENT' ? 404 : 500 });
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const externalRequests = [];
const rows = [];

try {
  for (const key of VOICE_KEYS) {
    served = new Map();
    const context = await browser.newContext(); // fresh: empty HTTP cache, no compiled wasm
    await context.route('**/*', (route) => {
      const { hostname, protocol } = new URL(route.request().url());
      const local = hostname === '127.0.0.1' || hostname === 'localhost' || protocol === 'blob:' || protocol === 'data:';
      if (local) return route.continue();
      externalRequests.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('pageerror', (e) => consoleErrors.push(String(e)));

    await page.goto(`${origin}/index.html`);
    await page.waitForFunction(() => window.__ready === true);
    const row = await page.evaluate((k) => window.measureVoice(k), key);

    if (row.wavBase64) {
      await fs.mkdir(path.join(root, 'samples'), { recursive: true });
      await fs.writeFile(path.join(root, 'samples', `${key}.wav`), Buffer.from(row.wavBase64, 'base64'));
    }
    delete row.wavBase64;
    row.consoleErrors = consoleErrors;
    row.serverSentGzipBytes = [...served.values()].reduce((s, v) => s + (v.gzipBytes || 0), 0);
    row.serverNotFound = [...served.entries()].filter(([, v]) => v.status === 404).map(([p]) => p);
    rows.push(row);
    await context.close();
    console.log(`${key}: ${row.error ? 'ERROR ' + row.error.split('\n')[0] : Math.round(row.firstAudioMs) + ' ms to first audio, ' + Math.round(row.transferBytes / 1024) + ' KB transferred'}`);
  }
} finally {
  await browser.close();
  server.close();
}

// dist/ sizes: total, and with the files this voice never requested removed.
const distDir = path.join(root, 'assets', 'dist');
const distFiles = await fs.readdir(distDir);
const distSizes = Object.fromEntries(await Promise.all(distFiles.map(async (f) => [f, (await fs.stat(path.join(distDir, f))).size])));
const distTotal = Object.values(distSizes).reduce((a, b) => a + b, 0);
for (const row of rows) {
  const needed = [...new Set(row.files.filter((f) => f.name.startsWith('dist/')).map((f) => f.name.slice(5)))];
  row.distNeeded = needed;
  row.distNeededBytes = needed.reduce((s, f) => s + (distSizes[f] || 0), 0);
}
const union = [...new Set(rows.flatMap((r) => r.distNeeded))];

const results = {
  generatedAt: new Date().toISOString(),
  browser: `Chromium ${browser.version?.() ?? ''}`.trim(),
  externalRequests,
  distTotalBytes: distTotal,
  distFileCount: distFiles.length,
  distUnionNeededBytes: union.reduce((s, f) => s + (distSizes[f] || 0), 0),
  distUnionNeeded: union,
  distSizes,
  rows,
};
await fs.writeFile(path.join(root, 'results.json'), JSON.stringify(results, null, 2) + '\n');

if (externalRequests.length > 0) {
  console.error('FAIL: requests left localhost:\n' + externalRequests.join('\n'));
  process.exit(1);
}
console.log(`Wrote ${rows.length} rows to spike/results.json; no request left localhost.`);
