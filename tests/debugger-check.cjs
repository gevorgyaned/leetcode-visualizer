// Browser check for the Debugger: loads the real unpacked Chrome test build (dist-extension/chrome-test,
// from `npm run build:test`), which also matches http://localhost, against the local fixture server.
// Run: npm run build:test && node tests/debugger-check.cjs. Exits non-zero if any check fails.
const { chromium } = require('playwright');
const crypto = require('crypto');
const path = require('path');
const { repo, server } = require('./fixture-server.cjs');

const extDir = path.join(repo, 'dist-extension/chrome-test');
// Chrome derives an unpacked extension's id from its absolute path: sha256, first 32 hex digits mapped to a–p.
const extId = [...crypto.createHash('sha256').update(extDir).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join('');
const extUrl = (file) => `chrome-extension://${extId}/${file}`;

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);

(async () => {
  await new Promise((r) => server.listen(0, r));
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  const errs = [];
  try {
    // ---- Smoke: the bundled Pyodide answers from the extension's own page ----
    const s = await ctx.newPage();
    s.on('pageerror', (e) => errs.push(e.message));
    await s.goto(extUrl('debugger.html?smoke=1')).catch((e) => errs.push(String(e)));
    const python = await s
      .waitForFunction(() => /Python 3\./.test(document.body?.innerText ?? ''), null, { timeout: 30000 })
      .then(() => s.evaluate(() => document.body.innerText.trim()))
      .catch(() => null);
    check('smoke: Pyodide answers', python !== null, python ?? 'no answer');
    await s.close();
  } finally {
    check('smoke: no page errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
    server.close();
  }
  console.log(results.join('\n'));
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();
