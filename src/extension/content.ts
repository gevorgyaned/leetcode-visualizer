import { installCodeProbe } from './debugger/code';
import { createFloating } from './floating';
import { isOurs } from './host';
import { fetchProblem, slugFromPath, type Problem } from './meta';
import { scanPage } from './scan';
import { createTab } from './tab';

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
  const tab = createTab(scan);
  const floating = createFloating(scan);
  const views = () => [tab.view(), floating.view()].filter((v) => v !== null);

  const tick = () => {
    const nextSlug = slugFromPath(location.pathname);
    if (nextSlug !== slug) {
      slug = nextSlug;
      problem = null;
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
    floating.setVisible(slug !== null && !hasTab && Date.now() - problemPageSince >= FALLBACK_AFTER_MS);
    tab.syncTheme();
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
