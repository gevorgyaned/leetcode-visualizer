import { installCodeProbe } from './debugger/code';
import { debuggerTab } from './debugger/debugTab';
import { createFloating } from './floating';
import { isOurs } from './host';
import { fetchProblem, slugFromPath, type Problem } from './meta';
import { scanPage } from './scan';
import { TREE_ICON, createTab } from './tab';
import { createView } from './view';

/** How long to wait for LeetCode's panel layout before showing the floating button instead. */
const FALLBACK_AFTER_MS = 5000;

if (!document.documentElement.hasAttribute('data-lcv-loaded')) {
  document.documentElement.setAttribute('data-lcv-loaded', '');
  if (__LCV_TEST__) installCodeProbe();
  start();
}

function start() {
  let slug: string | null = null;
  let problem: Problem | null = null;
  let problemPageSince = 0;

  const scan = () => scanPage(document, isOurs, problem);
  // Two tabs in LeetCode's left panel; opening one closes the other.
  const tab = createTab({
    label: 'Visualize',
    attr: 'data-lcv-tab',
    title: 'Draw the test case',
    icon: TREE_ICON,
    mount: (container) => createView(container, scan),
    beforeOpen: () => debug.close(),
  });
  const debug = createTab(debuggerTab({ problem: () => problem, scan }, () => tab.close()));
  const floating = createFloating(scan);
  const views = () => [tab.view(), debug.view(), floating.view()].filter((v) => v !== null);

  const tick = () => {
    const nextSlug = slugFromPath(location.pathname);
    if (nextSlug !== slug) {
      slug = nextSlug;
      problem = null;
      debug.reset();
      problemPageSince = Date.now();
      if (nextSlug) {
        fetchProblem(nextSlug).then((p) => {
          if (slug !== nextSlug) return;
          problem = p;
          views().forEach((v) => v.liveUpdate());
        });
      }
    }
    const hasTab = slug !== null && tab.ensure();
    if (hasTab) debug.ensure();
    floating.setVisible(slug !== null && !hasTab && Date.now() - problemPageSince >= FALLBACK_AFTER_MS);
    tab.syncTheme();
    debug.syncTheme();
    floating.syncTheme();
  };

  // React re-renders and SPA navigation both show up as DOM changes; batch them per frame.
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      tick();
    });
  };
  new MutationObserver((records) => {
    // Ignore changes made inside our own elements.
    if (records.every((r) => r.target instanceof Element && isOurs(r.target))) return;
    schedule();
  }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  window.setInterval(tick, 1000);
  tick();

  // Live updates: re-read the test case when the user edits it on the page.
  let timer: number | undefined;
  document.addEventListener(
    'input',
    (e) => {
      if (e.target instanceof Element && isOurs(e.target)) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => views().forEach((v) => v.liveUpdate()), 250);
    },
    true,
  );
}
