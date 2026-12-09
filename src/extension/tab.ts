import type { Candidate } from '../core/candidates';
import { OURS_ATTR, createHost, syncTheme } from './host';
import { createView, type View } from './view';

const TAB_ATTR = 'data-lcv-tab';
const SELECTED = 'flexlayout__tab_button--selected';
const UNSELECTED = 'flexlayout__tab_button--unselected';

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
<line x1="12" y1="7" x2="6.5" y2="16"/><line x1="12" y1="7" x2="17.5" y2="16"/>
<circle cx="12" cy="5" r="2.6" fill="currentColor"/><circle cx="6" cy="18" r="2.6"/><circle cx="18" cy="18" r="2.6"/></svg>`;

/**
 * A tab button's label. LeetCode writes each label twice (a hidden bold copy that reserves the width,
 * and the visible one on top), so textContent reads "DescriptionDescription"; take the first text node.
 */
function tabLabel(button: Element): string {
  const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.trim();
    if (text) return text;
  }
  return '';
}

/** The tabset whose tab bar has a "Description" tab: LeetCode's left panel. Found by text, not position. */
function findTabset(): Element | null {
  for (const ts of document.querySelectorAll('.flexlayout__tabset')) {
    const buttons = ts.querySelectorAll('.flexlayout__tab_button');
    if ([...buttons].some((b) => tabLabel(b) === 'Description')) return ts;
  }
  return null;
}

const px = (v: string) => parseFloat(v) || 0;

/**
 * Elements that can draw the panel's outline: the tabset, the pane, the wrappers round them up to
 * the layout, and the first few elements inside the pane that span its width and reach its bottom.
 */
const frameCandidates = (pane: Element, tabset: Element, layout: Element): Element[] => {
  const out = new Set<Element>();
  for (const start of [tabset, pane]) {
    for (let e: Element | null = start; e && e !== layout; e = e.parentElement) out.add(e);
  }
  const pr = pane.getBoundingClientRect();
  let e: Element | null = pane.firstElementChild;
  for (let depth = 0; e && depth < 4; depth++, e = e.firstElementChild) {
    const r = e.getBoundingClientRect();
    if (Math.abs(r.left - pr.left) > 2 || Math.abs(r.right - pr.right) > 2 || Math.abs(r.bottom - pr.bottom) > 2) break;
    out.add(e);
  }
  return [...out];
};

/**
 * The pane's box with its edges moved in from under any border drawn round the panel, and bottom
 * corners that follow that border's inside curve. LeetCode draws the panel's outline on an element
 * the pane runs under (or on the pane itself); an edge only moves when it reaches that border.
 */
const insideFrame = (pane: Element, tabset: Element, layout: Element) => {
  const p = pane.getBoundingClientRect();
  const box = { left: p.left, top: p.top, right: p.right, bottom: p.bottom };
  const near = (a: number, b: number, width: number) => width > 0 && Math.abs(a - b) <= width + 1;
  let radiusFrom: Element = tabset;
  for (const el of frameCandidates(pane, tabset, layout)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const [bl, bt, br, bb] = [cs.borderLeftWidth, cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth].map(px);
    if (near(p.left, r.left, bl)) box.left = Math.max(box.left, r.left + bl);
    if (near(p.top, r.top, bt)) box.top = Math.max(box.top, r.top + bt);
    if (near(p.right, r.right, br)) box.right = Math.min(box.right, r.right - br);
    if (near(p.bottom, r.bottom, bb)) {
      box.bottom = Math.min(box.bottom, r.bottom - bb);
      radiusFrom = el;
    }
  }
  const cs = getComputedStyle(radiusFrom);
  const inset = (radius: string, side: string) => `${Math.max(0, px(radius) - px(side))}px`;
  return {
    box,
    radii: {
      borderBottomLeftRadius: inset(cs.borderBottomLeftRadius, cs.borderLeftWidth),
      borderBottomRightRadius: inset(cs.borderBottomRightRadius, cs.borderRightWidth),
    },
  };
};

/** Parses `rgb()` / `rgba()` from getComputedStyle; null for anything else. */
function parseColor(c: string): [number, number, number, number] | null {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a];
}

/**
 * The opaque colour `el` appears to have: its own and its ancestors' backgrounds blended together.
 * LeetCode's tab bar is a 2% grey wash over the panel, so copying its own colour would let the
 * tabs behind our pinned tab show through.
 */
function apparentBackground(el: Element): string {
  const layers: [number, number, number, number][] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = parseColor(getComputedStyle(e).backgroundColor);
    if (!c || c[3] === 0) continue;
    layers.push(c);
    if (c[3] >= 1) break;
  }
  const dark = document.documentElement.classList.contains('dark');
  let [r, g, b] = dark ? [26, 26, 26] : [255, 255, 255];
  for (const [lr, lg, lb, la] of layers.reverse()) {
    r = lr * la + r * (1 - la);
    g = lg * la + g * (1 - la);
    b = lb * la + b * (1 - la);
  }
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

const isVisible = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';

/** Builds our tab button by cloning a native one, so it picks up LeetCode's own styling. */
function makeButton(template: Element): HTMLElement {
  const button = template.cloneNode(true) as HTMLElement;
  button.removeAttribute('data-layout-path');
  button.removeAttribute('id');
  button.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  button.classList.remove(SELECTED);
  button.classList.add(UNSELECTED);
  button.setAttribute(TAB_ATTR, '');
  button.setAttribute(OURS_ATTR, 'tab');
  button.title = 'Draw the test case';
  // LeetCode's own tabs aren't focusable; ours is, so the visualizer can be opened from the keyboard.
  button.tabIndex = 0;
  button.setAttribute('role', 'button');
  // Stays in view at the right edge when the panel is too narrow for every tab: LeetCode's
  // "hidden tabs" menu only knows its own tabs, so a clipped Visualize tab would be unreachable.
  Object.assign(button.style, { position: 'sticky', right: '0', zIndex: '1' });

  const oldIcon = button.querySelector('svg');
  if (oldIcon) {
    const icon = document.createRange().createContextualFragment(ICON).firstElementChild as SVGElement;
    for (const a of ['class', 'width', 'height']) {
      const v = oldIcon.getAttribute(a);
      if (v !== null) icon.setAttribute(a, v);
    }
    oldIcon.replaceWith(icon);
  }
  // Relabel every copy of the label: LeetCode shows one copy or the other depending on selection.
  const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
  let labelled = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    n.textContent = 'Visualize';
    labelled = true;
  }
  if (!labelled) button.append('Visualize');
  return button;
}

export interface Tab {
  /** Injects the tab if LeetCode's layout is present; returns whether it is. Call after every DOM change. */
  ensure(): boolean;
  view(): View | null;
  syncTheme(): void;
}

/** The Visualize tab in LeetCode's left panel, with an overlay over that panel's content. */
export function createTab(scan: () => Candidate[]): Tab {
  let button: HTMLElement | null = null;
  let overlay: {
    host: HTMLElement;
    view: View;
    pane: Element;
    tabset: Element;
    layout: Element;
    ro: ResizeObserver;
  } | null = null;
  let flipped: Element | null = null;
  const watched = new WeakSet<Element>();

  /** Removes the overlay. `restore` puts back the selection we took over, unless LeetCode already moved it. */
  const close = (restore = true) => {
    if (!overlay) return;
    overlay.ro.disconnect();
    overlay.view.destroy();
    overlay.host.remove();
    overlay = null;
    if (!restore) flipped = null;
    if (flipped && restore) {
      flipped.classList.remove(UNSELECTED);
      flipped.classList.add(SELECTED);
      flipped = null;
    }
    button?.classList.remove(SELECTED);
    button?.classList.add(UNSELECTED);
  };

  /** The visible content pane belonging to the tabset: matched by layout path, else by geometry. */
  const findPane = (tabset: Element, layout: Element): Element | null => {
    const panes = [...layout.querySelectorAll('.flexlayout__tab')].filter(isVisible);
    const path = tabset.querySelector('.flexlayout__tab_button[data-layout-path]')?.getAttribute('data-layout-path');
    const prefix = path?.replace(/\/tb\d+$/, '');
    const byPath = prefix && panes.find((p) => p.getAttribute('data-layout-path')?.startsWith(prefix + '/t'));
    if (byPath) return byPath;
    const t = tabset.getBoundingClientRect();
    return (
      panes
        .map((p) => ({ p, r: p.getBoundingClientRect() }))
        .filter(({ r }) => r.top >= t.top - 1 && r.left < t.right && r.right > t.left)
        .sort((a, b) => Math.abs(a.r.left - t.left) - Math.abs(b.r.left - t.left))[0]?.p ?? null
    );
  };

  /** Gives our tab an opaque background, and a shadow while it is pinned over clipped tabs. */
  const pin = () => {
    if (!button?.isConnected) return;
    button.style.background = apparentBackground(button.parentElement!);
    const prev = button.previousElementSibling;
    const pinned = prev !== null && prev.getBoundingClientRect().right > button.getBoundingClientRect().left + 1;
    button.style.boxShadow = pinned ? '-8px 0 8px -6px rgb(0 0 0 / 0.25)' : '';
  };

  const position = () => {
    pin();
    if (!overlay) return;
    const pane = overlay.pane;
    if (!pane.isConnected || !isVisible(pane)) {
      const tabset = findTabset();
      const next = tabset && findPane(tabset, overlay.layout);
      if (!next) return close();
      overlay.ro.unobserve(pane);
      overlay.ro.observe(next);
      overlay.pane = next;
      overlay.tabset = tabset!;
    }
    const l = overlay.layout.getBoundingClientRect();
    const { box, radii } = insideFrame(overlay.pane, overlay.tabset, overlay.layout);
    Object.assign(overlay.host.style, {
      left: `${box.left - l.left + overlay.layout.scrollLeft}px`,
      top: `${box.top - l.top + overlay.layout.scrollTop}px`,
      width: `${Math.max(0, box.right - box.left)}px`,
      height: `${Math.max(0, box.bottom - box.top)}px`,
      ...radii,
    });
  };

  const open = () => {
    const tabset = findTabset();
    const layout = tabset?.closest('.flexlayout__layout');
    const pane = tabset && layout && findPane(tabset, layout);
    if (!tabset || !layout || !pane || !button) return;
    if (overlay) return;
    flipped = [...tabset.querySelectorAll(`.${SELECTED}`)].find((b) => b !== button) ?? null;
    flipped?.classList.remove(SELECTED);
    flipped?.classList.add(UNSELECTED);
    button.classList.remove(UNSELECTED);
    button.classList.add(SELECTED);

    const { host, root } = createHost('overlay');
    host.className = 'lcv-overlay';
    Object.assign(host.style, { position: 'absolute', zIndex: '50', overflow: 'hidden' });
    syncTheme(host);
    const container = document.createElement('div');
    container.className = 'tab-view';
    root.append(container);
    layout.append(host);
    const view = createView(container, scan);
    const ro = new ResizeObserver(position);
    ro.observe(pane);
    ro.observe(layout);
    overlay = { host, view, pane, tabset, layout, ro };
    position();
    view.refresh();
  };

  window.addEventListener('resize', position);

  return {
    ensure() {
      const tabset = findTabset();
      const container = tabset?.querySelector('.flexlayout__tabset_tabbar_inner_tab_container');
      if (!tabset || !container) {
        close();
        return false;
      }
      if (!button || !container.contains(button)) {
        // React re-rendered (or we navigated): drop stale pieces and inject again.
        close();
        document.querySelectorAll(`[${TAB_ATTR}]`).forEach((b) => b.remove());
        const template = container.querySelector('.flexlayout__tab_button');
        if (!template) return false;
        button = makeButton(template);
        button.addEventListener('click', (e) => {
          e.stopPropagation();
          open();
        });
        button.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          open();
        });
        // Keep presses on our tab away from the tabset's own handlers (drag, double-click to maximize).
        for (const type of ['pointerdown', 'mousedown', 'dblclick']) button.addEventListener(type, (e) => e.stopPropagation());
        if (!watched.has(container)) {
          watched.add(container);
          // Dragging the splitter resizes the tab bar without any DOM change: re-check the pin.
          new ResizeObserver(() => position()).observe(container.parentElement ?? container);
          // A native tab click closes our overlay before React handles it.
          container.addEventListener(
            'click',
            (e) => {
              const target = (e.target as Element).closest('.flexlayout__tab_button');
              if (target && !target.hasAttribute(TAB_ATTR)) close();
            },
            true,
          );
        }
        container.append(button);
      }
      // LeetCode selected a tab itself (e.g. the submission result): get out of its way.
      const other = [...container.querySelectorAll(`.${SELECTED}`)].some((b) => b !== button && b !== flipped);
      if (overlay && other) close(false);
      position();
      return true;
    },
    view: () => overlay?.view ?? null,
    syncTheme: () => {
      if (overlay) syncTheme(overlay.host);
      pin();
    },
  };
}
