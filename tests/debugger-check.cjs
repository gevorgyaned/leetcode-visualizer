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

    // ---- The Debugger tab ----
    const d = await ctx.newPage({ viewport: { width: 1280, height: 800 } });
    d.on('pageerror', (e) => errs.push(e.message));
    await d.goto(base + '/problems/path-sum/');
    await d.waitForTimeout(500);
    const vizTab = d.locator('[data-lcv-tab]');
    const dbgTab = d.locator('[data-lcv-debug-tab]');
    const order = await d.evaluate(() =>
      [...document.querySelectorAll('#left-tabs [data-lcv-tab], #left-tabs [data-lcv-debug-tab]')].map((b) => (b.hasAttribute('data-lcv-tab') ? 'viz' : 'dbg')),
    );
    check('Debugger tab appears after Visualize', JSON.stringify(order) === '["viz","dbg"]', JSON.stringify(order));
    await dbgTab.click({ timeout: 3000 }).catch(() => {});
    await d.waitForTimeout(300);
    const visibleOverlays = () => d.evaluate(() => [...document.querySelectorAll('.lcv-overlay')].filter((h) => h.getClientRects().length > 0).length);
    const frameSrc = await d.evaluate(() => {
      const host = [...document.querySelectorAll('.lcv-overlay')].find((h) => h.getClientRects().length > 0);
      return host?.shadowRoot?.querySelector('iframe')?.src ?? null;
    });
    check('opening Debugger shows the extension iframe', /^chrome-extension:\/\/[a-p]{32}\/debugger\.html/.test(frameSrc ?? ''), String(frameSrc));
    const dbgFrame = () => d.frames().find((f) => f.url().includes('/debugger.html'));
    await d.waitForTimeout(500);
    await dbgFrame()?.evaluate(() => (window.__lcvMark = 1)).catch(() => {});
    await vizTab.click({ timeout: 3000 }).catch(() => {});
    await d.waitForTimeout(300);
    check('opening Visualize closes Debugger', (await visibleOverlays()) === 1 && (await d.locator('[data-lcv=overlay] >> .found').count()) > 0);
    await dbgTab.click({ timeout: 3000 }).catch(() => {});
    await d.waitForTimeout(300);
    const marked = await dbgFrame()?.evaluate(() => window.__lcvMark === 1).catch(() => false);
    check('switching back keeps the iframe', marked === true && (await visibleOverlays()) === 1);
    const sel = async (loc) => ((await loc.getAttribute('class', { timeout: 1000 }).catch(() => '')) ?? '').includes('--selected');
    check('Debugger tab is selected while open', (await sel(dbgTab)) && !(await sel(vizTab)));
    await d.locator('#left-tabs .flexlayout__tab_button:has-text("Description")').first().click();
    await d.waitForTimeout(300);
    check('pressing Description closes the overlay', (await visibleOverlays()) === 0 && !(await sel(dbgTab)));
    await d.close();

    // ---- Debugging a run ----
    const g = await ctx.newPage({ viewport: { width: 1280, height: 800 } });
    g.on('pageerror', (e) => errs.push(e.message));
    await g.goto(base + '/problems/path-sum/');
    await g.waitForTimeout(800);
    await g.locator('[data-lcv-debug-tab]').click({ timeout: 3000 }).catch(() => {});
    const frameOf = async (page) => {
      for (let i = 0; i < 50; i++) {
        const f = page.frames().find((fr) => fr.url().includes('/debugger.html'));
        if (f) return f;
        await page.waitForTimeout(100);
      }
      return null;
    };
    const f = await frameOf(g);
    const text = (sel) => f.locator(sel).innerText({ timeout: 1000 }).catch(() => '');
    const debugBtn = f?.locator('button.debug');
    const runAndWait = async (until, timeout = 30000) => {
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      return f.waitForFunction(until, null, { timeout }).then(() => true).catch(() => false);
    };
    const footer = () => text('.result');
    const ok1 = f && (await runAndWait(() => /step 1 \//.test(document.body.innerText)));
    check('Debug runs and shows steps', !!ok1, f ? await text('body') : 'no frame');
    if (f) {
      const marked = () => f.evaluate(() => document.querySelector('.code .current')?.dataset.line ?? null);
      const before = await marked();
      for (let i = 0; i < 3; i++) await f.locator('button.next').click({ timeout: 1000 }).catch(() => {});
      const after = await marked();
      check('stepping moves the line marker', before !== null && after !== null && before !== after, `${before} → ${after}`);

      // Walk forward until a step has the tree drawn with the current node.
      let highlighted = 0;
      for (let i = 0; i < 40 && highlighted !== 1; i++) {
        highlighted = await f.evaluate(() => document.querySelectorAll('svg .node.current').length);
        if (highlighted !== 1) await f.locator('button.next').click({ timeout: 1000 }).catch(() => {});
      }
      check('the tree highlights the current node', highlighted === 1, String(highlighted));

      await f
        .evaluate(() => {
          const r = document.querySelector('input.slider');
          r.value = r.max;
          r.dispatchEvent(new Event('input', { bubbles: true }));
        })
        .catch(() => {});
      const last = await text('.pos');
      check('slider jumps to the last step', /step (\d+) \/ \1$/.test(last.trim()), last);
      check('the run returns the solution result', /Returned false/.test(await footer()), await footer());

      await f.locator('button.prev').focus().catch(() => {});
      await f.evaluate(() => document.querySelector('button.first').click()).catch(() => {});
      await f.locator('body').press('ArrowRight');
      check('arrow keys step', /step 2 \//.test(await text('.pos')), await text('.pos'));

      const setCode = (code) => g.evaluate((c) => window.__setCode(c), code);
      const ALWAYS = (v) => `class Solution:\n    def hasPathSum(self, root, targetSum):\n        return ${v}\n`;
      await setCode(ALWAYS('True'));
      check('Debug re-reads the editor', await runAndWait(() => /Returned true/.test(document.querySelector('.result')?.innerText ?? '')), await footer());

      // A slow first run, then at once a second: only the second run's result may ever show.
      await setCode('class Solution:\n    def hasPathSum(self, root, targetSum):\n        sum(range(30_000_000))\n        return False\n');
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      await setCode(ALWAYS('True'));
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      const seen = [];
      for (let i = 0; i < 60; i++) {
        seen.push(await footer());
        await f.waitForTimeout(100);
      }
      check('a second Debug discards the first run', /Returned true/.test(seen[seen.length - 1]) && !seen.some((s) => /Returned false/.test(s)), seen.filter(Boolean).slice(-1)[0]);

      // Debug again while a run is busy up to its time limit, with the same slow code: the second run
      // waits ~5 s for the first, then runs ~5 s itself. It must end with its own recording (steps
      // shown), not be cut off by a watchdog that started counting while it was queued.
      await setCode(
        'class Solution:\n    def hasPathSum(self, root, targetSum):\n' +
          '        a = b = c = d = e = f = g = h = i = j = list(range(60))\n' +
          '        while True:\n            k = sum(range(2000))\n',
      );
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      await f.waitForTimeout(1000);
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      const queued = await f
        .waitForFunction(() => /Stopped after/.test(document.querySelector('.result')?.innerText ?? ''), null, { timeout: 30000 })
        .then(() => f.evaluate(() => ({ text: document.querySelector('.result').innerText, steps: !document.querySelector('.run').hidden })))
        .catch(() => ({ text: 'timeout', steps: false }));
      check('Debug during a slow run keeps the new run', queued.steps && /Stopped after 5 seconds/.test(queued.text), JSON.stringify(queued));

      // A run that swallows the stop (bare except) hangs the worker; a Debug pressed meanwhile must
      // still run once the watchdog replaces the worker.
      await setCode('class Solution:\n    def hasPathSum(self, root, targetSum):\n        while True:\n            try:\n                x = 1\n            except:\n                pass\n');
      await debugBtn.click({ timeout: 3000 }).catch(() => {});
      await f.waitForTimeout(1000);
      await setCode(ALWAYS('True'));
      check(
        'Debug after a hung run still answers',
        await runAndWait(() => /Returned true/.test(document.querySelector('.result')?.innerText ?? ''), 30000),
        await footer(),
      );

      await setCode('class Solution:\n    def hasPathSum(self, root, targetSum):\n        while True:\n            pass\n');
      check('infinite loop stops', await runAndWait(() => /Stopped after (10,000 steps|5 seconds)\./.test(document.querySelector('.result')?.innerText ?? ''), 15000), await footer());

      await setCode('class Solution:\n    def hasPathSum(self, root, targetSum):\n        return (\n');
      check('a syntax error is shown with its line', await runAndWait(() => /SyntaxError.*line 3/.test(document.querySelector('.result')?.innerText ?? '')), await footer());

      await g.evaluate(() => window.__setLang('cpp'));
      check('other languages get a message', await runAndWait(() => document.body.innerText.includes('The debugger runs Python 3 solutions.'), 5000), await text('body'));
      await g.evaluate(() => window.__dropEditor());
      check('a missing editor gets a message', await runAndWait(() => document.body.innerText.includes("Couldn't read your code from the editor."), 5000), await text('body'));
    }
    await g.close();

    const u = await ctx.newPage({ viewport: { width: 1280, height: 800 } });
    u.on('pageerror', (e) => errs.push(e.message));
    await u.goto(base + '/problems/clone-graph/');
    await u.waitForTimeout(800);
    await u.locator('[data-lcv-debug-tab]').click({ timeout: 3000 }).catch(() => {});
    const uf = await frameOf(u);
    await uf?.locator('button.debug').click({ timeout: 3000 }).catch(() => {});
    const unsupported = await uf
      ?.waitForFunction(() => document.body.innerText.includes("This problem's input types aren't supported yet."), null, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    check('unsupported types get a message', !!unsupported, uf ? await uf.locator('body').innerText().catch(() => '') : 'no frame');
    await u.close();
  } finally {
    check('smoke: no page errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
    server.close();
  }
  console.log(results.join('\n'));
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();
