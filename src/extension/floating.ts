import type { Candidate } from '../core/candidates';
import { createHost, syncTheme } from './host';
import { createView, type View } from './view';

/** Keeps a fixed-position element's top-left corner inside the viewport. */
function clampIntoView(el: HTMLElement, left: number, top: number) {
  const maxLeft = Math.max(0, window.innerWidth - 120);
  const maxTop = Math.max(0, window.innerHeight - 48);
  el.style.left = `${Math.min(Math.max(0, left), maxLeft)}px`;
  el.style.top = `${Math.min(Math.max(0, top), maxTop)}px`;
  el.style.right = 'auto';
}

export interface Floating {
  setVisible(visible: boolean): void;
  view(): View | null;
  syncTheme(): void;
}

/** The fallback UI: a Visualize button in the corner that opens a draggable panel. */
export function createFloating(scan: () => Candidate[]): Floating {
  const { host, root } = createHost('floating');
  root.append(
    document.createRange().createContextualFragment(`
<button type="button" class="launch" title="Draw this problem's test case">Visualize</button>
<section class="panel" role="dialog" aria-label="LeetCode Visualizer" hidden>
  <header><h2>LeetCode Visualizer</h2><button type="button" class="close" aria-label="Close">Close</button></header>
  <div class="body"></div>
</section>`),
  );
  host.hidden = true;
  document.body.append(host);

  const launch = root.querySelector('.launch') as HTMLButtonElement;
  const panel = root.querySelector('.panel') as HTMLElement;
  const header = root.querySelector('header') as HTMLElement;
  const body = root.querySelector('.body') as HTMLElement;
  let view: View | null = null;

  const close = () => {
    view?.destroy();
    view = null;
    panel.hidden = true;
    launch.hidden = false;
  };

  launch.addEventListener('mousedown', (e) => e.preventDefault());
  launch.addEventListener('click', () => {
    panel.hidden = false;
    launch.hidden = true;
    view = createView(body, scan);
    view.refresh();
  });
  (root.querySelector('.close') as HTMLButtonElement).addEventListener('click', close);

  header.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button')) return;
    const rect = panel.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    header.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => clampIntoView(panel, ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      header.removeEventListener('pointermove', move);
      header.removeEventListener('pointerup', up);
    };
    header.addEventListener('pointermove', move);
    header.addEventListener('pointerup', up);
  });
  window.addEventListener('resize', () => {
    if (panel.style.left) {
      const rect = panel.getBoundingClientRect();
      clampIntoView(panel, rect.left, rect.top);
    }
  });

  return {
    setVisible(visible) {
      if (!visible && view) close();
      if (!host.isConnected) document.body.append(host);
      host.hidden = !visible;
    },
    view: () => view,
    syncTheme: () => syncTheme(host),
  };
}
