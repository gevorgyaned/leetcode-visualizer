import type { Candidate } from '../core/candidates';
import { createDrawer, renderError, type AppState } from '../ui/draw';

const TEMPLATE = `
<div class="view">
  <div class="controls">
    <div class="row">
      <select class="found" aria-label="Test case found on the page"></select>
      <button type="button" class="refresh" title="Read the test case from the page again">Refresh</button>
    </div>
    <p class="hint" hidden>No tree or graph found in this test case. Select one on the page and press Refresh, or paste it below.</p>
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
        <option value="matrix">Adjacency matrix</option>
      </select>
    </div>
    <p class="summary"></p>
    <div class="error" role="status" aria-live="polite" hidden></div>
  </div>
  <div class="stage">
    <svg role="img" aria-label="Rendered data structure"><title>Scroll to zoom, drag the background to pan, double-click to fit</title></svg>
    <button type="button" class="fit" title="Fit the drawing in view (or double-click the background)" hidden>Fit</button>
  </div>
</div>`;

const SOURCE_LABEL: Record<Candidate['source'], string> = {
  selection: 'selection',
  testcase: 'test case',
  example: 'example',
};

function describe(c: Candidate): string {
  const value = c.input.length > 48 ? c.input.slice(0, 47) + '…' : c.input;
  return `${c.name ? c.name + ' = ' : ''}${value} (${SOURCE_LABEL[c.source]})`;
}

const sameSlot = (a: Candidate, b: Candidate) => a.source === b.source && a.name === b.name;

export interface View {
  /** Re-reads the page and shows the first candidate, or the one the user had chosen if it's still there. */
  refresh(): void;
  /** Re-reads the page after the user edits LeetCode's test case; does nothing if they typed in our box. */
  liveUpdate(): void;
  destroy(): void;
}

/** Renders the visualizer (candidate list, input, options, drawing) into `container`. */
export function createView(container: HTMLElement, scan: () => Candidate[]): View {
  container.append(document.createRange().createContextualFragment(TEMPLATE));
  const $ = <T extends Element>(sel: string) => container.querySelector(sel) as T;
  const found = $<HTMLSelectElement>('.found');
  const hint = $<HTMLElement>('.hint');
  const input = $<HTMLTextAreaElement>('textarea');
  const kindButtons = [...container.querySelectorAll<HTMLButtonElement>('.kind button')];
  const graphOnly = [...container.querySelectorAll<HTMLElement>('.graph-only')];
  const directed = $<HTMLInputElement>('.directed');
  const format = $<HTMLSelectElement>('.format');
  const summary = $<HTMLElement>('.summary');
  const errorBox = $<HTMLElement>('.error');
  const svg = $<SVGSVGElement>('svg');
  const refreshBtn = $<HTMLButtonElement>('.refresh');
  const fitBtn = $<HTMLButtonElement>('.fit');

  const drawer = createDrawer(svg);
  drawer.onUserMoved((moved) => (fitBtn.hidden = !moved));
  fitBtn.addEventListener('click', () => drawer.fit());
  let state: AppState = { kind: 'tree', input: '', directed: false, format: 'auto' };
  let candidates: Candidate[] = [];
  let chosen: Candidate | undefined;
  let userEdited = false;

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

  const choose = (c: Candidate | undefined, keepOptions = false) => {
    chosen = c;
    userEdited = false;
    found.value = c ? String(candidates.indexOf(c)) : '';
    if (keepOptions && c && c.kind === state.kind) {
      if (c.input !== state.input) update({ input: c.input }, true);
      return;
    }
    update({ kind: c?.kind ?? state.kind, input: c?.input ?? '', directed: false, format: 'auto' }, true);
  };

  const rescan = () => {
    candidates = scan();
    found.replaceChildren(
      ...candidates.map((c, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: describe(c) })),
    );
    found.hidden = candidates.length === 0;
    hint.hidden = candidates.length > 0;
  };

  const view: View = {
    refresh() {
      const prev = chosen;
      rescan();
      choose((prev && candidates.find((c) => sameSlot(c, prev))) ?? candidates[0]);
    },
    liveUpdate() {
      if (userEdited) return;
      const prev = chosen;
      rescan();
      const next = (prev && candidates.find((c) => sameSlot(c, prev))) ?? (prev ? undefined : candidates[0]);
      if (next) choose(next, true);
      else if (prev) found.value = '';
    },
    destroy() {
      drawer.destroy();
      container.replaceChildren();
    },
  };

  // Keep the user's text selection on the page when they press Refresh.
  refreshBtn.addEventListener('mousedown', (e) => e.preventDefault());
  refreshBtn.addEventListener('click', () => view.refresh());
  found.addEventListener('change', () => choose(candidates[Number(found.value)]));
  let timer: number | undefined;
  input.addEventListener('input', () => {
    userEdited = true;
    clearTimeout(timer);
    timer = window.setTimeout(() => update({ input: input.value }), 150);
  });
  kindButtons.forEach((b) => b.addEventListener('click', () => update({ kind: b.dataset.kind as AppState['kind'] }, true)));
  directed.addEventListener('change', () => update({ directed: directed.checked }));
  format.addEventListener('change', () => update({ format: format.value as AppState['format'] }));
  // Keep LeetCode's keyboard shortcuts from firing while typing in the view.
  ['keydown', 'keyup', 'keypress'].forEach((t) => container.addEventListener(t, (e) => e.stopPropagation()));

  return view;
}
