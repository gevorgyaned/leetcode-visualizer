import drawingCss from '../ui/drawing.css?inline';
import type { Candidate } from '../core/candidates';
import { createDrawer, renderError } from '../ui/draw';
import type { AppState } from '../ui/urlState';
import panelCss from './panel.css?inline';
import { scanPage } from './scan';

const HOST_ID = 'lcv-host';

const TEMPLATE = `
<button type="button" class="launch" title="Draw this problem's test case">Visualize</button>
<section class="panel" role="dialog" aria-label="LeetCode Visualizer" hidden>
  <header>
    <h2>LeetCode Visualizer</h2>
    <button type="button" class="refresh" title="Read the test case from the page again">Refresh</button>
    <button type="button" class="close" aria-label="Close">Close</button>
  </header>
  <div class="controls">
    <select class="found" aria-label="Test case found on the page"></select>
    <p class="hint" hidden>No test case found. Select one on the page and press Refresh, or paste it below.</p>
    <textarea spellcheck="false" aria-label="Input"></textarea>
    <div class="row">
      <div class="kind" role="group" aria-label="Data structure">
        <button type="button" data-kind="tree">Binary tree</button>
        <button type="button" data-kind="graph">Graph</button>
      </div>
      <label class="check graph-only"><input type="checkbox" class="directed" /> Directed</label>
      <select class="format graph-only" aria-label="Read as">
        <option value="auto">Detect format</option>
        <option value="edges">Edge list</option>
        <option value="adjacency">Adjacency list</option>
      </select>
    </div>
    <p class="summary"></p>
    <div class="error" role="status" aria-live="polite" hidden></div>
  </div>
  <div class="stage"><svg role="img" aria-label="Rendered data structure"></svg></div>
</section>`;

const SOURCE_LABEL: Record<Candidate['source'], string> = {
  selection: 'selection',
  testcase: 'test case',
  example: 'example',
};

function describe(c: Candidate): string {
  const value = c.input.length > 48 ? c.input.slice(0, 47) + '…' : c.input;
  return `${c.name ? c.name + ' = ' : ''}${value} (${SOURCE_LABEL[c.source]})`;
}

/** Keeps a fixed-position element's top-left corner inside the viewport. */
function clampIntoView(el: HTMLElement, left: number, top: number) {
  const maxLeft = Math.max(0, window.innerWidth - 120);
  const maxTop = Math.max(0, window.innerHeight - 48);
  el.style.left = `${Math.min(Math.max(0, left), maxLeft)}px`;
  el.style.top = `${Math.min(Math.max(0, top), maxTop)}px`;
  el.style.right = 'auto';
}

/** Adds the Visualize button and panel to the page. Safe to call more than once. */
export function mountPanel(): void {
  if (document.getElementById(HOST_ID)) return;
  const host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = panelCss + '\n' + drawingCss;
  root.append(style);
  root.append(document.createRange().createContextualFragment(TEMPLATE));
  document.body.append(host);

  const $ = <T extends Element>(sel: string) => root.querySelector(sel) as T;
  const launch = $<HTMLButtonElement>('.launch');
  const panel = $<HTMLElement>('.panel');
  const header = $<HTMLElement>('header');
  const found = $<HTMLSelectElement>('.found');
  const hint = $<HTMLElement>('.hint');
  const input = $<HTMLTextAreaElement>('textarea');
  const kindButtons = [...root.querySelectorAll<HTMLButtonElement>('.kind button')];
  const graphOnly = [...root.querySelectorAll<HTMLElement>('.graph-only')];
  const directed = $<HTMLInputElement>('.directed');
  const format = $<HTMLSelectElement>('.format');
  const summary = $<HTMLElement>('.summary');
  const errorBox = $<HTMLElement>('.error');
  const svg = $<SVGSVGElement>('svg');

  const drawer = createDrawer(svg);
  let state: AppState = { kind: 'tree', input: '', directed: false, format: 'auto' };
  let candidates: Candidate[] = [];

  const syncControls = () => {
    input.value = state.input;
    kindButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind)));
    graphOnly.forEach((el) => (el.hidden = state.kind !== 'graph'));
    directed.checked = state.directed;
    format.value = state.format;
  };

  const draw = () => {
    const result = drawer.draw(state);
    summary.textContent = result.ok ? result.summary : '';
    errorBox.hidden = result.ok;
    if (result.ok) input.removeAttribute('aria-invalid');
    else {
      renderError(errorBox, result.error, state.input);
      input.setAttribute('aria-invalid', 'true');
    }
  };

  const update = (patch: Partial<AppState>, resync = false) => {
    state = { ...state, ...patch };
    if (resync) syncControls();
    draw();
  };

  const choose = (c: Candidate | undefined) => {
    update({ kind: c?.kind ?? state.kind, input: c?.input ?? '', directed: false, format: 'auto' }, true);
  };

  const refresh = () => {
    candidates = scanPage(document, host);
    found.replaceChildren(
      ...candidates.map((c, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: describe(c) })),
    );
    found.hidden = candidates.length === 0;
    hint.hidden = candidates.length > 0;
    choose(candidates[0]);
  };

  // Keep the user's text selection when they press our buttons.
  [launch, $<HTMLButtonElement>('.refresh')].forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));

  launch.addEventListener('click', () => {
    panel.hidden = false;
    launch.hidden = true;
    refresh();
  });
  $<HTMLButtonElement>('.refresh').addEventListener('click', refresh);
  $<HTMLButtonElement>('.close').addEventListener('click', () => {
    panel.hidden = true;
    launch.hidden = false;
    drawer.destroy();
  });
  found.addEventListener('change', () => choose(candidates[Number(found.value)]));
  let timer: number | undefined;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => update({ input: input.value }), 150);
  });
  kindButtons.forEach((b) => b.addEventListener('click', () => update({ kind: b.dataset.kind as AppState['kind'] }, true)));
  directed.addEventListener('change', () => update({ directed: directed.checked }));
  format.addEventListener('change', () => update({ format: format.value as AppState['format'] }));

  // Keep LeetCode's keyboard shortcuts from firing while typing in the panel.
  ['keydown', 'keyup', 'keypress'].forEach((t) => panel.addEventListener(t, (e) => e.stopPropagation()));

  // Drag by the header.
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

  // LeetCode is a single-page app: only show the button on problem pages.
  const syncRoute = () => {
    const onProblem = location.pathname.includes('/problems/');
    host.hidden = !onProblem;
  };
  syncRoute();
  window.setInterval(syncRoute, 1000);
}
