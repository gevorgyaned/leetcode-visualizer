// Browser check for the extension's content script against local LeetCode-like fixtures.
// Run after `npm run build:extension`: node tests/extension-check.cjs (needs Playwright with Chromium).
// A local server plays leetcode.com: fixture pages under /problems/… and a fake /graphql.
// Exits non-zero if any check fails.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..');
const fixture = (name) => path.join(repo, 'tests/fixtures', name);
const PAGES = {
  '/problems/path-sum/': fixture('problems/flexlayout.html'),
  '/problems/leetcode-like/': fixture('problems/leetcode-like.html'),
  '/problems/empty/': fixture('problems/empty.html'),
  '/problemset/': fixture('problemset.html'),
};
const QUESTIONS = {
  'path-sum': {
    metaData: JSON.stringify({ name: 'hasPathSum', params: [{ name: 'root', type: 'TreeNode' }, { name: 'targetSum', type: 'integer' }], return: { type: 'boolean' } }),
    exampleTestcaseList: ['[5,4,8,11,null,13,4,7,2,null,null,null,1]\n22', '[1,2,3]\n5'],
    topicTags: [{ slug: 'tree' }, { slug: 'binary-tree' }],
  },
};

const graphqlSlugs = [];
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/graphql') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const slug = JSON.parse(body).variables?.titleSlug;
      graphqlSlugs.push(slug);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: { question: QUESTIONS[slug] ?? null } }));
    });
    return;
  }
  if (req.url === '/content.js') {
    res.setHeader('content-type', 'text/javascript');
    return res.end(fs.readFileSync(path.join(repo, 'dist-extension/chrome/content.js')));
  }
  const file = PAGES[req.url];
  if (!file) return res.writeHead(404).end();
  res.setHeader('content-type', 'text/html');
  res.end(fs.readFileSync(file));
});

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
const near = (a, b) => Math.abs(a - b) <= 2;

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const b = await chromium.launch();
  const errs = [];
  const open = async (url) => {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(base + url);
    await p.addScriptTag({ url: '/content.js' });
    return p;
  };

  // ---- The Visualize tab on a flexlayout page ----
  const p = await open('/problems/path-sum/');
  const tabBtn = p.locator('[data-lcv-tab]');
  await p.waitForTimeout(300);
  check('tab injected once', (await tabBtn.count()) === 1);
  check('tab sits in the Description tab bar', (await p.locator('#left-tabs [data-lcv-tab]').count()) === 1);
  check('no floating button when the tab exists', !(await p.locator('[data-lcv=floating] >> .launch').isVisible()));
  const btnText = (sel) => p.locator(`#left-tabs .flexlayout__tab_button:has-text("${sel}")`).first();
  const selected = async (loc) => (await loc.getAttribute('class')).includes('--selected');

  // Every copy of the cloned label says Visualize, so whichever one LeetCode shows is readable
  const labelCopies = async () =>
    tabBtn.evaluate((b) =>
      [...b.querySelectorAll('.label > div')].map((d) => ({ text: d.textContent, shown: getComputedStyle(d).opacity !== '0' })),
    );
  const unselectedLabels = await labelCopies();
  check(
    'Visualize label visible when unselected',
    unselectedLabels.length === 2 && unselectedLabels.every((l) => l.text === 'Visualize') && unselectedLabels.some((l) => l.shown),
    JSON.stringify(unselectedLabels),
  );

  await tabBtn.click();
  await p.waitForTimeout(400);
  check('Visualize label visible when selected', (await labelCopies()).some((l) => l.text === 'Visualize' && l.shown));
  const overlay = p.locator('[data-lcv=overlay]');
  check('overlay shown', await overlay.isVisible());
  const ob = await overlay.boundingBox();
  const pb = await p.locator('[data-layout-path="/ts0/t0"]').boundingBox();
  check('overlay covers the left pane', near(ob.x, pb.x) && near(ob.y, pb.y) && near(ob.width, pb.width) && near(ob.height, pb.height), JSON.stringify({ ob, pb }));
  check('Visualize selected, Description not', (await selected(tabBtn)) && !(await selected(btnText('Description'))));
  const opts = await overlay.locator('.found option').allTextContents();
  check('test case read via parameter types', opts[0] === 'root = [5,4,8] (test case)', JSON.stringify(opts));
  check('integer parameter not offered', !opts.some((o) => o.startsWith('targetSum')));
  check('examples come from metadata', opts.some((o) => o.startsWith('root = [5,4,8,11,null,13,4,7,2') && o.endsWith('(example)')));
  check('tree drawn', (await overlay.locator('svg .node').count()) === 3);

  // Live update from the Testcase editor
  await p.evaluate(() => {
    const el = document.getElementById('arg-root');
    el.textContent = '[1,2,3,4,5]';
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
  });
  await p.waitForTimeout(700);
  check('live update from the Testcase editor', (await overlay.locator('svg .node').count()) === 5);

  // Clicking the tab that was selected before (React does nothing) must show it again
  await btnText('Description').click();
  await p.waitForTimeout(300);
  check('overlay closes on a native tab click', !(await overlay.count()));
  check('previously selected tab restored', (await selected(btnText('Description'))) && !(await selected(tabBtn)));

  // Switch to another native tab
  await tabBtn.click();
  await p.waitForTimeout(300);
  await btnText('Editorial').click();
  await p.waitForTimeout(300);
  check('other native tab works', (await selected(btnText('Editorial'))) && !(await selected(btnText('Description'))) && !(await overlay.count()));

  // Overlay follows a pane resize
  await tabBtn.click();
  await p.waitForTimeout(300);
  await p.evaluate(() => (document.querySelector('[data-layout-path="/ts0/t1"]').style.width = '420px'));
  await p.waitForTimeout(400);
  check('overlay follows pane resize', near((await overlay.boundingBox()).width, 420), String((await overlay.boundingBox()).width));

  // LeetCode selecting a tab itself (e.g. after Submit) must not stay hidden under the overlay
  await p.evaluate(() => window.selectTab(0));
  await p.waitForTimeout(300);
  check('overlay closes when LeetCode selects a tab itself', !(await overlay.count()));
  check('only that tab is selected', (await selected(btnText('Description'))) && !(await selected(btnText('Editorial'))) && !(await selected(tabBtn)));

  // Double-clicking our tab must not reach the tabset's own handlers (maximize)
  await tabBtn.dblclick();
  await p.waitForTimeout(300);
  check('double-click on our tab does not maximize the panel', (await p.locator('.flexlayout__tabset').first().getAttribute('data-maximized')) === null);
  await p.evaluate(() => (document.querySelector('[data-layout-path="/ts0/t0"]').style.display = ''));

  // Dark theme
  await p.evaluate(() => document.documentElement.classList.replace('light', 'dark'));
  await p.waitForTimeout(300);
  check('dark theme followed', (await overlay.getAttribute('data-theme')) === 'dark');
  await p.screenshot({ path: path.join(process.env.SHOT_DIR || '/tmp', 'lcv-tab-dark.png') });

  // A layout reset re-renders the tab bar
  await p.evaluate(() => window.resetLayout());
  await p.waitForTimeout(400);
  check('tab re-injected after a re-render', (await tabBtn.count()) === 1);
  check('script loaded twice is harmless', await (async () => {
    await p.addScriptTag({ url: '/content.js' });
    await p.waitForTimeout(300);
    return (await tabBtn.count()) === 1 && (await p.locator('[data-lcv=floating]').count()) === 1;
  })());

  // SPA navigation to another problem: one tab, metadata for the new slug
  await p.evaluate(() => window.navigateTo('other-problem'));
  await p.waitForTimeout(600);
  check('one tab after SPA navigation', (await tabBtn.count()) === 1);
  check('metadata fetched for the new problem', graphqlSlugs.includes('other-problem'), JSON.stringify(graphqlSlugs));

  // ---- Floating fallback on pages without the layout ----
  const f = await open('/problems/leetcode-like/');
  const launch = f.locator('[data-lcv=floating] >> .launch');
  await f.waitForTimeout(1000);
  check('no floating button before the fallback delay', !(await launch.isVisible()));
  await launch.waitFor({ state: 'visible', timeout: 7000 }).catch(() => {});
  check('floating button after the fallback delay', await launch.isVisible());
  await launch.click();
  await f.waitForTimeout(400);
  const fopts = await f.locator('[data-lcv=floating] >> .found option').allTextContents();
  check('fallback reads the test case', /^root = \[1,2,3,null,4\] \(test case\)/.test(fopts[0] || ''), JSON.stringify(fopts));
  check('fallback ignores code', !fopts.some((o) => o.includes('[0]') || o.startsWith('[] ')));
  check('fallback draws the tree', (await f.locator('[data-lcv=floating] >> svg .node').count()) === 4);
  const hb = await f.locator('[data-lcv=floating] >> header h2').boundingBox();
  await f.mouse.move(hb.x + 10, hb.y + 5);
  await f.mouse.down();
  await f.mouse.move(-600, -600, { steps: 5 });
  await f.mouse.up();
  const fb = await f.locator('[data-lcv=floating] >> .panel').boundingBox();
  check('fallback panel clamped in viewport', fb.x >= 0 && fb.y >= 0);

  // The layout showing up later takes over from the floating button
  await f.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `<div class="flexlayout__layout" style="position:relative;height:300px">
      <div class="flexlayout__tabset"><div class="flexlayout__tabset_tabbar_inner_tab_container">
        <div class="flexlayout__tab_button flexlayout__tab_button--selected" data-layout-path="/ts0/tb0">Description</div>
      </div></div>
      <div class="flexlayout__tab" data-layout-path="/ts0/t0" style="height:260px">Description pane</div></div>`);
  });
  await f.waitForTimeout(600);
  check('tab takes over when the layout appears later', (await f.locator('[data-lcv-tab]').count()) === 1 && !(await launch.isVisible()));

  const e = await open('/problems/empty/');
  await e.locator('[data-lcv=floating] >> .launch').click({ timeout: 7000 });
  check('empty page shows hint', await e.locator('[data-lcv=floating] >> .hint').isVisible());

  const n = await open('/problemset/');
  await n.waitForTimeout(5500);
  check('nothing shown off problem pages', !(await n.locator('[data-lcv=floating] >> .launch').isVisible()) && !(await n.locator('[data-lcv-tab]').count()));

  check('no page errors', errs.length === 0, errs.join('; '));
  console.log(results.join('\n'));
  if (results.some((r) => r.startsWith('FAIL'))) process.exitCode = 1;
  await b.close();
  server.close();
})();
