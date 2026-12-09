import drawingCss from '../ui/drawing.css?inline';
import css from './panel.css?inline';

/** Marks every element the extension adds, so page scans skip them. */
export const OURS_ATTR = 'data-lcv';

export const isOurs = (el: Element) => el.closest(`[${OURS_ATTR}]`) !== null;

/** Creates an element with an open shadow root carrying the extension's styles. */
export function createHost(role: string): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('div');
  host.setAttribute(OURS_ATTR, role);
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css + '\n' + drawingCss;
  root.append(style);
  return { host, root };
}

/** Follows LeetCode's light/dark theme. */
export function syncTheme(host: HTMLElement): void {
  const dark = document.documentElement.classList.contains('dark');
  if (host.dataset.theme !== (dark ? 'dark' : 'light')) host.dataset.theme = dark ? 'dark' : 'light';
}
