// Browser check for the extension's content script against local LeetCode-like fixtures.
// Run after `npm run build:extension`: node tests/extension-check.cjs (needs Playwright with Chromium).
// Exits non-zero if any check fails.
const { chromium } = require('playwright');
const path = require('path');
const repo = path.resolve(__dirname, '..');
const script = path.join(repo, 'dist-extension/content.js');
const fx = (n) => 'file://' + path.join(repo, 'tests/fixtures/problems', n);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(fx('leetcode-like.html'));
  await p.addScriptTag({ path: script });
  const sr = (sel) => p.locator('#lcv-host').locator(sel);
  check('launch button visible', await sr('.launch').isVisible());
  await sr('.launch').click();
  await p.waitForTimeout(400);
  const opts = await sr('.found option').allTextContents();
  check('test case listed first', /^root = \[1,2,3,null,4\] \(test case\)/.test(opts[0] || ''), JSON.stringify(opts));
  check('code editor ignored', !opts.some((o) => o.includes('[0]')));
  check('editorial code ignored', !opts.some((o) => o.startsWith('dp = ') || o.startsWith('[] ')), JSON.stringify(opts));
  check('example offered', opts.some((o) => o.startsWith('edges = ')));
  check('tree drawn with 4 nodes', (await sr('svg .node').count()) === 4);
  const edgesIdx = opts.findIndex((o) => o.startsWith('edges = '));
  await sr('.found').selectOption(String(edgesIdx));
  await p.waitForTimeout(1500);
  check('graph drawn with 3 nodes', (await sr('svg .node').count()) === 3);
  check('graph kind pressed', (await sr('.kind button[data-kind=graph]').getAttribute('aria-pressed')) === 'true');
  // drag far off-screen
  const hb = await sr('header h2').boundingBox();
  await p.mouse.move(hb.x + 10, hb.y + 5);
  await p.mouse.down();
  await p.mouse.move(-600, -600, { steps: 5 });
  await p.mouse.up();
  const pb = await sr('.panel').boundingBox();
  check('panel clamped in viewport', pb.x >= 0 && pb.y >= 0, JSON.stringify({ x: pb.x, y: pb.y }));
  // typing does not leak keys to page
  let leaked = false;
  await p.exposeFunction('leak', () => (leaked = true));
  await p.evaluate(() => document.addEventListener('keydown', () => window.leak()));
  await sr('textarea').fill('[5,3,8]');
  await sr('textarea').press('End');
  await p.waitForTimeout(400);
  check('keys not leaked to page', !leaked);
  // selection wins
  await sr('.close').click();
  await p.evaluate(() => {
    const pre = document.querySelector('.description pre');
    const r = document.createRange();
    const t = pre.childNodes[1];
    const i = t.textContent.indexOf('[[');
    r.setStart(t, i); r.setEnd(t, t.textContent.indexOf(']]') + 2);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  await sr('.launch').click();
  await p.waitForTimeout(300);
  const first = (await sr('.found option').allTextContents())[0];
  check('selection listed first', /\(selection\)$/.test(first), first);
  // idempotent mount
  await p.addScriptTag({ path: script });
  check('mount is idempotent', (await p.locator('#lcv-host').count()) === 1);
  // empty page
  const e = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await e.goto(fx('empty.html'));
  await e.addScriptTag({ path: script });
  await e.locator('#lcv-host .launch').click();
  check('empty page shows hint', await e.locator('#lcv-host .hint').isVisible());
  // not a problem page: no button
  const np = await b.newPage();
  await np.goto('file://' + path.join(repo, 'tests/fixtures/not-a-problem.html'));
  await np.addScriptTag({ path: script });
  check('button hidden off problem pages', !(await np.locator('#lcv-host .launch').isVisible()));
  check('no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  if (results.some((r) => r.startsWith('FAIL'))) process.exitCode = 1;
  await b.close();
})();
