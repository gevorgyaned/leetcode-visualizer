import './ui/style.css';
import { parseGraph } from './core/graph';
import { parseTree } from './core/tree';
import { ParseError } from './core/types';
import { renderGraph } from './ui/renderGraph';
import { renderTree } from './ui/renderTree';
import { decodeState, encodeState, type AppState } from './ui/urlState';

const EXAMPLES: Record<AppState['kind'], { label: string; input: string; directed?: boolean }[]> = {
  tree: [
    { label: 'Balanced', input: '[3,9,20,null,null,15,7]' },
    { label: 'BST', input: '[5,3,6,2,4,null,7]' },
    { label: 'Skewed', input: '[1,null,2,null,3,null,4]' },
  ],
  graph: [
    { label: 'Edge list', input: '[[0,1],[0,2],[1,3],[2,3],[3,4]]' },
    { label: 'Weighted, directed', input: '[[2,1,1],[2,3,1],[3,4,1]]', directed: true },
    { label: 'Adjacency list', input: '[[1,3],[0,2],[1,3],[0,2]]' },
  ],
};

const HINTS: Record<AppState['kind'], string> = {
  tree: 'Level order, with null for missing children, e.g. [1,2,3,null,4].',
  graph: 'Edge list like [[0,1],[1,2]] (add a third number for a weight) or an adjacency list like [[1,2],[0],[0]].',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>('input');
const errorBox = $('error');
const hint = $('hint');
const graphOpts = $('graph-opts');
const directedBox = $<HTMLInputElement>('directed');
const formatSelect = $<HTMLSelectElement>('format');
const detected = $('detected');
const examples = $('examples');
const svg = document.getElementById('canvas') as unknown as SVGSVGElement;
const empty = $('empty');
const copyBtn = $<HTMLButtonElement>('copy');
const kindRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="kind"]')];

let state: AppState = decodeState(location.hash) ?? { kind: 'tree', input: EXAMPLES.tree[0].input, directed: false, format: 'auto' };
let stopSim = () => {};
let drawnKind: AppState['kind'] | null = null;

function syncControls() {
  kindRadios.forEach((r) => (r.checked = r.value === state.kind));
  input.value = state.input;
  directedBox.checked = state.directed;
  formatSelect.value = state.format;
  graphOpts.hidden = state.kind !== 'graph';
  hint.textContent = HINTS[state.kind];
  examples.replaceChildren(
    ...EXAMPLES[state.kind].map((ex) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = ex.label;
      b.title = ex.input;
      b.addEventListener('click', () => {
        update({ input: ex.input, directed: ex.directed ?? false, format: 'auto' }, true);
      });
      return b;
    }),
  );
}

function showError(err: ParseError) {
  const before = state.input.slice(0, err.index);
  const line = before.split('\n').length;
  const lineStart = before.lastIndexOf('\n') + 1;
  const lineEnd = state.input.indexOf('\n', err.index);
  const lineText = state.input.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
  const col = err.index - lineStart;

  errorBox.replaceChildren();
  const msg = document.createElement('p');
  msg.textContent = `${err.message} (line ${line}, column ${col + 1}).`;
  const pre = document.createElement('pre');
  pre.textContent = `${lineText}\n${' '.repeat(col)}^`;
  errorBox.append(msg, pre);
  errorBox.hidden = false;
  input.setAttribute('aria-invalid', 'true');
}

function draw() {
  errorBox.hidden = true;
  svg.classList.remove('stale');
  input.removeAttribute('aria-invalid');
  detected.textContent = '';
  try {
    if (state.kind === 'tree') {
      const root = parseTree(state.input);
      stopSim();
      stopSim = () => {};
      renderTree(svg, root);
      empty.hidden = root !== null;
    } else {
      const g = parseGraph(state.input, state.directed, state.format === 'auto' ? undefined : state.format);
      stopSim();
      stopSim = renderGraph(svg, g, state.directed);
      empty.hidden = g.nodes.length > 0;
      if (g.nodes.length > 0) {
        const what = g.format === 'edges' ? 'an edge list' : 'an adjacency list';
        detected.textContent = `Reading this as ${what}: ${g.nodes.length} nodes, ${g.edges.length} edges.`;
      }
    }
    svg.classList.toggle('graph-view', state.kind === 'graph');
    drawnKind = state.kind;
  } catch (e) {
    if (e instanceof ParseError) {
      showError(e);
    } else {
      console.error(e);
      errorBox.replaceChildren(Object.assign(document.createElement('p'), {
        textContent: `This input couldn't be drawn: ${e instanceof Error ? e.message : String(e)}`,
      }));
      errorBox.hidden = false;
    }
    // Keep the last good drawing (faded) while the user is mid-edit, but never show the other kind's drawing.
    if (drawnKind === state.kind) {
      svg.classList.add('stale');
    } else {
      stopSim();
      stopSim = () => {};
      svg.replaceChildren();
      drawnKind = null;
      empty.hidden = true;
    }
  }
}

function update(patch: Partial<AppState>, resync = false) {
  state = { ...state, ...patch };
  history.replaceState(null, '', '#' + encodeState(state));
  if (resync) syncControls();
  draw();
}

let timer: number | undefined;
input.addEventListener('input', () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => update({ input: input.value }), 150);
});
kindRadios.forEach((r) =>
  r.addEventListener('change', () => {
    const kind = r.value as AppState['kind'];
    update({ kind, input: EXAMPLES[kind][0].input, directed: false, format: 'auto' }, true);
  }),
);
directedBox.addEventListener('change', () => update({ directed: directedBox.checked }));
formatSelect.addEventListener('change', () => update({ format: formatSelect.value as AppState['format'] }));
copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    copyBtn.textContent = 'Link copied';
  } catch {
    copyBtn.textContent = 'Copy the address bar to share';
  }
  setTimeout(() => (copyBtn.textContent = 'Copy link to this test case'), 1800);
});
window.addEventListener('hashchange', () => {
  const s = decodeState(location.hash);
  if (s) {
    state = s;
    syncControls();
    draw();
  }
});
// Redraw only when the canvas width changes: height-only resizes (e.g. a mobile address bar
// showing or hiding while scrolling) would otherwise reshuffle the graph and lose dragged nodes.
let lastWidth = svg.clientWidth;
let resizeTimer: number | undefined;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (svg.clientWidth === lastWidth) return;
    lastWidth = svg.clientWidth;
    draw();
  }, 200);
});

syncControls();
draw();
