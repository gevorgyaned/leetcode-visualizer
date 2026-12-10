// The Debugger tab: its overlay holds an iframe of the extension's debugger page (debugger.html),
// which runs Python in its own worker. The iframe is kept while the tab is closed, so Python
// doesn't reload when switching tabs.
import type { Candidate } from '../../core/candidates';
import { isOurs } from '../host';
import type { Problem } from '../meta';
import { exampleValues, testcaseValues } from '../scan';
import type { TabContent, TabSpec } from '../tab';
import { getCode } from './code';
import type { DebugCase, PageContext } from './messages';

/** What the debugger needs from the page. */
export interface DebugContext {
  problem(): Problem | null;
  scan(): Candidate[];
}

/** The test cases on offer: the Testcase box first, then the problem's examples. */
function cases(problem: Problem | null): DebugCase[] {
  const out: DebugCase[] = [];
  const box = testcaseValues(document, isOurs, problem);
  if (box) out.push({ label: 'Testcase', values: box });
  exampleValues(problem).forEach((values, i) => out.push({ label: `Example ${i + 1}`, values }));
  return out;
}

/** Everything the debugger page needs for a run, read fresh from the page. */
async function pageContext(ctx: DebugContext, req: number): Promise<PageContext> {
  const problem = ctx.problem();
  const code = await getCode();
  return {
    type: 'context',
    req,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    code: 'code' in code ? code.code : null,
    codeError: 'error' in code ? code.error : null,
    lang: 'lang' in code ? code.lang : null,
    problemLoaded: problem !== null,
    method: problem?.method ?? null,
    returnType: problem?.returnType ?? null,
    params: problem?.params ?? [],
    cases: cases(problem),
    expected: null,
  };
}

const BUG_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M12 7v13M9 4l1.5 2M15 4l-1.5 2M3 11h4M17 11h4M4 17h3M17 17h3"/></svg>`;

type Runtime = { runtime: { getURL(path: string): string } };
/** The extension API (`browser` in Firefox, `chrome` in Chrome); looked up when used, not at load. */
const extensionURL = (path: string) =>
  ((globalThis as { browser?: Runtime }).browser ?? (globalThis as unknown as { chrome: Runtime }).chrome).runtime.getURL(path);

/** Fills the Debugger overlay with the debugger page. */
export function mountDebugger(container: HTMLElement, ctx: DebugContext): TabContent {
  const frame = document.createElement('iframe');
  const src = extensionURL('debugger.html');
  const origin = new URL(src).origin;
  frame.src = src;
  frame.title = 'Debugger';
  Object.assign(frame.style, { border: '0', width: '100%', height: '100%', display: 'block' });
  container.append(frame);

  const send = async (req: number) => frame.contentWindow?.postMessage(await pageContext(ctx, req), origin);
  // Only our own iframe may ask; the page's scripts share this window and could post too.
  const onMessage = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    const msg = e.data as { type?: unknown; req?: unknown };
    if (msg?.type === 'need-context' && typeof msg.req === 'number') send(msg.req);
  };
  window.addEventListener('message', onMessage);
  return {
    // On open: send a context unasked (req 0), so the picker and theme are current.
    refresh: () => send(0),
    liveUpdate() {},
    destroy: () => {
      window.removeEventListener('message', onMessage);
      frame.remove();
    },
  };
}

export function debuggerTab(ctx: DebugContext, beforeOpen: () => void): TabSpec {
  return {
    label: 'Debugger',
    attr: 'data-lcv-debug-tab',
    title: 'Step through your Python solution',
    icon: BUG_ICON,
    keepAlive: true,
    beforeOpen,
    mount: (container) => mountDebugger(container, ctx),
  };
}
