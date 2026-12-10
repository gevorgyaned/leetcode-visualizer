// The Debugger tab: its overlay holds an iframe of the extension's debugger page (debugger.html),
// which runs Python in its own worker. The iframe is kept while the tab is closed, so Python
// doesn't reload when switching tabs.
import type { Candidate } from '../../core/candidates';
import type { Problem } from '../meta';
import type { TabContent, TabSpec } from '../tab';

/** What the debugger needs from the page; used by the page's messages (Task 6). */
export interface DebugContext {
  problem(): Problem | null;
  scan(): Candidate[];
}

const BUG_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M12 7v13M9 4l1.5 2M15 4l-1.5 2M3 11h4M17 11h4M4 17h3M17 17h3"/></svg>`;

type Runtime = { runtime: { getURL(path: string): string } };
/** The extension API (`browser` in Firefox, `chrome` in Chrome); looked up when used, not at load. */
const extensionURL = (path: string) =>
  ((globalThis as { browser?: Runtime }).browser ?? (globalThis as unknown as { chrome: Runtime }).chrome).runtime.getURL(path);

/** Fills the Debugger overlay with the debugger page. */
export function mountDebugger(container: HTMLElement, ctx: DebugContext): TabContent {
  void ctx;
  const frame = document.createElement('iframe');
  frame.src = extensionURL('debugger.html');
  frame.title = 'Debugger';
  Object.assign(frame.style, { border: '0', width: '100%', height: '100%', display: 'block' });
  container.append(frame);
  return {
    refresh() {},
    liveUpdate() {},
    destroy: () => frame.remove(),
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
