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

  // ---- Drawing canvas: fits the panel, follows resizes, zoom and Fit ----
  if (!(await overlay.count())) await tabBtn.click();
  await p.waitForTimeout(300);
  const box = overlay.locator('textarea');
  const stage = overlay.locator('.stage');
  const nodesInside = async () =>
    overlay.evaluate((host) => {
      const svg = host.shadowRoot.querySelector('.stage svg').getBoundingClientRect();
      const nodes = [...host.shadowRoot.querySelectorAll('svg .node circle')].map((c) => c.getBoundingClientRect());
      const out = nodes.filter((n) => n.left < svg.left - 1 || n.right > svg.right + 1 || n.top < svg.top - 1 || n.bottom > svg.bottom + 1);
      return { count: nodes.length, outside: out.length };
    });
  const typeInput = async (text) => {
    await box.fill(text);
    await p.waitForTimeout(700);
  };
  await overlay.locator('.kind button[data-kind=tree]').click();
  // 63 nodes, 6 levels: wider than the panel at full size.
  await typeInput('[' + Array.from({ length: 63 }, (_, i) => i + 1).join(',') + ']');
  let inside = await nodesInside();
  check('big tree fits the panel', inside.count === 63 && inside.outside === 0, JSON.stringify(inside));
  await p.evaluate(() => (document.querySelector('[data-layout-path="/ts0/t1"]').style.width = '300px'));
  await p.waitForTimeout(500);
  inside = await nodesInside();
  check('tree refits when the panel narrows', inside.outside === 0, JSON.stringify(inside));
  await p.evaluate(() => (document.querySelector('[data-layout-path="/ts0/t1"]').style.width = '640px'));
  await p.waitForTimeout(400);

  // Graphs: disconnected parts stay in view after the layout settles
  await overlay.locator('.kind button[data-kind=graph]').click();
  await typeInput('[[0,1],[2,3],[4,5],[6,7],[8,9],[10,11],[12,13]]');
  await p.waitForTimeout(2500);
  inside = await nodesInside();
  check('disconnected graph stays in view', inside.count === 14 && inside.outside === 0, JSON.stringify(inside));

  // Editing keeps the nodes where they were
  const nodePos = () => overlay.evaluate((h) => [...h.shadowRoot.querySelectorAll('svg .node')].map((n) => n.getAttribute('transform')));
  const before = await nodePos();
  await typeInput('[[0,1],[2,3],[4,5],[6,7],[8,9],[10,11],[12,13],[0,2]]');
  const after = await nodePos();
  const moved = before.filter((t, i) => {
    const [ax, ay] = t.match(/-?[\d.]+/g).map(Number);
    const [bx, by] = after[i].match(/-?[\d.]+/g).map(Number);
    return Math.hypot(ax - bx, ay - by) > 60;
  }).length;
  check('adding an edge does not reshuffle the drawing', moved <= 2, `${moved} nodes jumped`);

  // Zoom shows Fit; Fit frames the drawing again
  const fitBtn = overlay.locator('.fit');
  check('Fit hidden until the user zooms', !(await fitBtn.isVisible()));
  const sb = await stage.boundingBox();
  await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -300);
  await p.waitForTimeout(300);
  check('Fit shown after zooming', await fitBtn.isVisible());
  await fitBtn.click();
  await p.waitForTimeout(300);
  inside = await nodesInside();
  check('Fit frames the drawing again', !(await fitBtn.isVisible()) && inside.outside === 0, JSON.stringify(inside));

  // Adjacency matrix (Number of Provinces)
  await typeInput('[[1,1,0],[1,1,0],[0,0,1]]');
  const summaryText = await overlay.locator('.summary').textContent();
  check('adjacency matrix detected', summaryText === 'Reading this as an adjacency matrix: 3 nodes, 1 edges.', summaryText);
  check('matrix draws 3 nodes', (await overlay.locator('svg .node').count()) === 3);

  // Overlay corners follow the panel's
  await p.evaluate(() => (document.querySelector('.flexlayout__tabset').style.borderRadius = '8px'));
  await btnText('Description').click();
  await p.waitForTimeout(200);
  await tabBtn.click();
  await p.waitForTimeout(300);
  const radius = await overlay.evaluate((h) => getComputedStyle(h).borderBottomLeftRadius);
  check('overlay corners match the panel', radius === '8px', radius);

  // Like LeetCode: the panel has a 1px border round it and the pane runs under that border.
  // The overlay must stay inside the border so the panel's outline shows all the way round.
  await btnText('Description').click();
  await p.waitForTimeout(200);
  await p.evaluate(() => {
    const ts = document.querySelector('.flexlayout__tabset');
    Object.assign(ts.style, { height: '596px', alignItems: 'flex-start', border: '1px solid #d9d9d9', boxSizing: 'border-box' });
    Object.assign(document.querySelector('[data-layout-path="/ts0/t0"]').style, { top: '36px', height: '560px' });
  });
  await tabBtn.click();
  await p.waitForTimeout(300);
  const fit = await p.evaluate(() => {
    const o = document.querySelector('.lcv-overlay').getBoundingClientRect();
    const t = document.querySelector('.flexlayout__tabset').getBoundingClientRect();
    return { o: [o.left, o.right, o.bottom], t: [t.left, t.right, t.bottom], r: getComputedStyle(document.querySelector('.lcv-overlay')).borderBottomRightRadius };
  });
  check(
    'overlay stays inside the panel border',
    fit.o[0] === fit.t[0] + 1 && fit.o[1] === fit.t[1] - 1 && fit.o[2] === fit.t[2] - 1,
    JSON.stringify(fit),
  );
  check('overlay corners follow the inside of the border', fit.r === '7px', fit.r);
  await btnText('Description').click();
  await p.waitForTimeout(200);
  await p.evaluate(() => {
    document.querySelector('.flexlayout__tabset').style.cssText = 'left: 0; top: 0; width: 640px; border-radius: 8px';
  });

  // On LeetCode the outline is the tabset's ::after, laid over the whole panel.
  await p.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'test-after';
    style.textContent =
      '.flexlayout__tabset.test-after::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none; border: 1px solid #d9d9d9; border-radius: 8px; }';
    document.head.append(style);
    // Like LeetCode, the tabset spans the whole panel, pane included.
    const ts = document.querySelector('.flexlayout__tabset');
    ts.classList.add('test-after');
    Object.assign(ts.style, { height: '596px', alignItems: 'flex-start' });
  });
  await tabBtn.click();
  await p.waitForTimeout(300);
  const outline = await p.evaluate(() => {
    const o = document.querySelector('.lcv-overlay').getBoundingClientRect();
    const t = document.querySelector('.flexlayout__tabset').getBoundingClientRect();
    return { o: [o.left, o.right, o.bottom], t: [t.left, t.right, t.bottom], r: getComputedStyle(document.querySelector('.lcv-overlay')).borderBottomLeftRadius };
  });
  check(
    'overlay stays inside an outline drawn by ::after',
    outline.o[0] === outline.t[0] + 1 && outline.o[1] === outline.t[1] - 1 && outline.o[2] === outline.t[2] - 1 && outline.r === '7px',
    JSON.stringify(outline),
  );
  await btnText('Description').click();
  await p.waitForTimeout(200);
  await p.evaluate(() => {
    document.getElementById('test-after').remove();
    const ts = document.querySelector('.flexlayout__tabset');
    ts.classList.remove('test-after');
    ts.style.cssText = 'left: 0; top: 0; width: 640px; border-radius: 8px';
  });

  // The outline can also be drawn by the pane itself, or by a wrapper inside it.
  const paneSel = '[data-layout-path="/ts0/t0"]';
  for (const where of ['pane', 'wrapper']) {
    await p.evaluate(({ paneSel, where }) => {
      const pane = document.querySelector(paneSel);
      let el = pane;
      if (where === 'wrapper') {
        el = document.createElement('div');
        el.className = 'test-wrapper';
        el.append(...pane.childNodes);
        pane.append(el);
        pane.style.padding = '0';
        Object.assign(el.style, { boxSizing: 'border-box', minHeight: '100%', display: 'flow-root' });
      }
      Object.assign(el.style, { border: '1px solid #d9d9d9', borderTop: '0', borderRadius: '0 0 8px 8px' });
    }, { paneSel, where });
    await tabBtn.click();
    await p.waitForTimeout(300);
    const got = await p.evaluate((paneSel) => {
      const o = document.querySelector('.lcv-overlay').getBoundingClientRect();
      const t = document.querySelector(paneSel).getBoundingClientRect();
      return { o: [o.left, o.right, o.bottom], t: [t.left, t.right, t.bottom], r: getComputedStyle(document.querySelector('.lcv-overlay')).borderBottomLeftRadius };
    }, paneSel);
    check(
      `overlay stays inside a border drawn by the ${where}`,
      got.o[0] === got.t[0] + 1 && got.o[1] === got.t[1] - 1 && got.o[2] === got.t[2] - 1 && got.r === '7px',
      JSON.stringify(got),
    );
    await btnText('Description').click();
    await p.waitForTimeout(200);
    await p.evaluate(({ paneSel, where }) => {
      const pane = document.querySelector(paneSel);
      if (where === 'wrapper') {
        const w = pane.querySelector('.test-wrapper');
        pane.append(...w.childNodes);
        w.remove();
        pane.style.padding = '';
      }
      Object.assign(pane.style, { border: '', borderTop: '', borderRadius: '' });
    }, { paneSel, where });
  }

  // Keyboard: the tab can be focused and opened with Enter
  await btnText('Description').click();
  await p.waitForTimeout(300);
  await tabBtn.focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  check('Enter on the focused tab opens the visualizer', (await overlay.count()) === 1 && (await selected(tabBtn)));

  // Pressing the tab Visualize covered (still selected in LeetCode's state) goes back to it
  await btnText('Editorial').click();
  await p.waitForTimeout(200);
  await tabBtn.click();
  await p.waitForTimeout(300);
  await btnText('Editorial').click();
  await p.waitForTimeout(300);
  check('pressing the covered tab closes the visualizer', (await overlay.count()) === 0);
  check('covered tab is selected again', (await selected(btnText('Editorial'))) && !(await selected(tabBtn)));
  // Dragging a native tab (press, move, release) is not a selection
  await tabBtn.click();
  await p.waitForTimeout(300);
  const eb = await btnText('Description').boundingBox();
  await p.mouse.move(eb.x + 10, eb.y + 5);
  await p.mouse.down();
  await p.mouse.move(eb.x + 60, eb.y + 40, { steps: 5 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  check('dragging a native tab leaves the visualizer open', (await overlay.count()) === 1);

  // Behaves like LeetCode's own tabs: their styles (hover, clipping) apply, nothing of ours on top
  const inline = await tabBtn.evaluate((b) => ({ position: b.style.position, background: b.style.background, shadow: b.style.boxShadow }));
  check('tab has no styles of its own', !inline.position && !inline.background && !inline.shadow, JSON.stringify(inline));
  await tabBtn.hover();
  const hoverBg = await tabBtn.evaluate((b) => getComputedStyle(b).backgroundColor);
  await btnText('Editorial').hover();
  const nativeHoverBg = await btnText('Editorial').evaluate((b) => getComputedStyle(b.closest('.flexlayout__tab_button')).backgroundColor);
  check('tab hover looks like a native tab hover', hoverBg === nativeHoverBg && hoverBg !== 'rgba(0, 0, 0, 0)', `${hoverBg} vs ${nativeHoverBg}`);
  await p.mouse.move(5, 600);

  // Pressing the tab, or inside the visualizer, makes the panel LeetCode's active one, as a press
  // on a native tab or panel does (the fixture's pane mimics LeetCode's mousedown handler).
  const leftActive = () => p.evaluate(() => document.querySelector('.flexlayout__tabset').classList.contains('flexlayout__tabset-active'));
  const activateRight = () =>
    p.evaluate(() => {
      document.querySelectorAll('.flexlayout__tabset').forEach((t) => t.classList.remove('flexlayout__tabset-active'));
      document.querySelectorAll('.flexlayout__tabset')[1].classList.add('flexlayout__tabset-active');
    });
  await btnText('Description').click();
  await p.waitForTimeout(200);
  await activateRight();
  await tabBtn.click();
  await p.waitForTimeout(200);
  check('pressing the tab activates its panel', await leftActive());
  await activateRight();
  await overlay.locator('.stage').click({ position: { x: 20, y: 20 } });
  await p.waitForTimeout(200);
  check('pressing inside the visualizer activates its panel', await leftActive());
  check('visualizer stays open after activating', (await overlay.count()) === 1);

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
