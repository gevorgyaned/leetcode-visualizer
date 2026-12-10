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

    // ---- Reading the solution from LeetCode's editor (through the main-world bridge) ----
    const base = `http://localhost:${server.address().port}`;
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(base + '/problems/path-sum/');
    await p.waitForTimeout(500);
    /** Asks the content script (test build) to read the code; resolves to what getCode returned. */
    const probe = async () => {
      await p.evaluate(() => {
        delete document.documentElement.dataset.lcvCodeProbe;
        window.dispatchEvent(new CustomEvent('lcv-test-get-code'));
      });
      return p
        .waitForFunction(() => document.documentElement.dataset.lcvCodeProbe, null, { timeout: 5000 })
        .then(() => p.evaluate(() => JSON.parse(document.documentElement.dataset.lcvCodeProbe)))
        .catch(() => ({ error: 'no answer' }));
    };
    const got = await probe();
    check('editor bridge reads the solution', got.lang === 'python3' && /def hasPathSum/.test(got.code ?? ''), JSON.stringify(got).slice(0, 120));
    check('editor bridge ignores the helper editor', typeof got.code === 'string' && got.code.length > 0);
    await p.evaluate(() => window.__dropEditor());
    const none = await probe();
    check('missing editor is reported', none.error === 'no-editor', JSON.stringify(none));
    await p.close();
  } finally {
    check('smoke: no page errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
    server.close();
  }
  console.log(results.join('\n'));
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();
