// The debugger page, shown in an iframe in the Debugger tab. It asks the content script for the code
// and test cases, runs the solution in a worker (Python via Pyodide), and lets the user step through
// the recording. With ?smoke=1 it only checks that Python loads (browser check and Firefox check).
import '../../ui/drawing.css';
import './debugger.css';
import { argType, buildArgs, formatResult, UnsupportedError, type RunArg } from '../../core/pyinput';
import { createCanvas } from '../../ui/canvas';
import { renderTree } from '../../ui/renderTree';
import type { DebugCase, NeedContext, PageContext } from './messages';
import { MAX_SECONDS, type PyValue, type Recording, type Step, type WorkerIn, type WorkerOut } from './recording';
import { treeFromSnap } from './snapshot';

const COPY = {
  notPython: 'The debugger runs Python 3 solutions.',
  unsupported: "This problem's input types aren't supported yet.",
  noCode: "Couldn't read your code from the editor.",
  noProblem: "Couldn't load this problem's details. Reload the page and try again.",
  classDesign: "The debugger doesn't support class-design problems yet.",
  stoppedSteps: 'Stopped after 10,000 steps.',
  stoppedTime: 'Stopped after 5 seconds.',
  loading: 'Loading Python…',
  running: 'Running…',
};
/** How long after the run's own time limit the page gives up on the worker and replaces it. */
const WATCHDOG_MS = (MAX_SECONDS + 3) * 1000;
/** Where the content script lives. The test build runs on http://localhost. */
const PARENT_ORIGIN = __LCV_TEST__ ? '*' : 'https://leetcode.com';

/** A finished run being shown, with what it was run with. */
interface Shown {
  rec: Recording;
  code: string[];
  returnType: string | null;
  params: PageContext['params'];
  expected: string | null;
}

const newWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

function smoke() {
  const worker = newWorker();
  document.body.textContent = COPY.loading;
  worker.onmessage = (e: MessageEvent<{ type: string; python: string }>) => {
    if (e.data.type === 'ready') document.body.textContent = `Python ${e.data.python}`;
  };
  worker.onerror = (e) => (document.body.textContent = `Python failed to load: ${e.message}`);
  worker.postMessage({ type: 'ping' });
}

const TEMPLATE = `
<header class="bar">
  <select class="case" aria-label="Test case"></select>
  <button type="button" class="debug">Debug</button>
</header>
<textarea class="input" spellcheck="false" aria-label="Input, one name = value per line"></textarea>
<p class="message" hidden></p>
<section class="run" hidden>
  <div class="controls">
    <button type="button" class="first" title="First step (Home)">⏮</button>
    <button type="button" class="prev" title="Previous step (←)">◀</button>
    <span class="pos"></span>
    <button type="button" class="next" title="Next step (→)">▶</button>
    <button type="button" class="last" title="Last step (End)">⏭</button>
    <input type="range" class="slider" min="1" value="1" aria-label="Step" />
  </div>
  <div class="main">
    <div class="code" role="list" aria-label="Your code"></div>
    <aside class="state">
      <h3>Call stack</h3>
      <ol class="stack"></ol>
      <h3>Variables</h3>
      <dl class="vars"></dl>
    </aside>
  </div>
  <svg class="tree" role="img" aria-label="Tree at this step"><title>Scroll to zoom, drag to pan, double-click to fit</title></svg>
</section>
<footer class="result" aria-live="polite"></footer>`;

function main() {
  document.body.innerHTML = TEMPLATE;
  const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
  const casePicker = $<HTMLSelectElement>('.case');
  const input = $<HTMLTextAreaElement>('.input');
  const debugBtn = $<HTMLButtonElement>('.debug');
  const message = $<HTMLElement>('.message');
  const runView = $<HTMLElement>('.run');
  const pos = $<HTMLElement>('.pos');
  const slider = $<HTMLInputElement>('.slider');
  const codeView = $<HTMLElement>('.code');
  const stackView = $<HTMLElement>('.stack');
  const varsView = $<HTMLElement>('.vars');
  const svg = $<SVGSVGElement>('svg.tree');
  const result = $<HTMLElement>('.result');
  const canvas = createCanvas(svg);

  let ctx: PageContext | null = null;
  let cases: DebugCase[] = [];
  let inputEdited = false;
  let reqCounter = 0;
  let pendingReq = 0;
  let runId = 0;
  let loaded = false;
  let watchdog: number | undefined;
  let shown: Shown | null = null;
  /** What the run in flight was started with. */
  let pendingRun: Omit<Shown, 'rec'> | null = null;
  let step = 0;

  // ---- worker ----
  let worker = newWorker();
  /** A run waiting for Python to load, or for its answer. */
  let inFlight: WorkerIn | null = null;
  const startWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = window.setTimeout(() => {
      // The run ignored its own limits (e.g. a bare `except:` swallowed the stop): replace the worker.
      worker.terminate();
      loaded = false;
      worker = newWorker();
      worker.onmessage = onWorker;
      inFlight = null;
      showOutcomeOnly(COPY.stoppedTime);
    }, WATCHDOG_MS);
  };
  const onWorker = (e: MessageEvent<WorkerOut>) => {
    const msg = e.data;
    if (msg.type === 'loaded') {
      loaded = true;
      if (inFlight) {
        result.textContent = COPY.running;
        startWatchdog();
      }
      return;
    }
    if (msg.id !== runId) return; // an answer to a run the user has since replaced
    clearTimeout(watchdog);
    inFlight = null;
    if (msg.type === 'failed') return showOutcomeOnly(`The debugger failed: ${msg.error}`);
    showRecording(JSON.parse(msg.recording) as Recording);
  };
  worker.onmessage = onWorker;

  // ---- context from the content script ----
  const requestContext = () => {
    pendingReq = ++reqCounter;
    const msg: NeedContext = { type: 'need-context', req: pendingReq };
    parent.postMessage(msg, PARENT_ORIGIN);
  };
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== parent) return;
    const msg = e.data as PageContext;
    if (msg?.type !== 'context') return;
    ctx = msg;
    document.documentElement.dataset.theme = msg.theme;
    setCases(msg.cases);
    if (msg.req !== 0 && msg.req === pendingReq) {
      pendingReq = 0;
      run(msg);
    }
  });

  const setCases = (next: DebugCase[]) => {
    const keep = casePicker.selectedOptions[0]?.textContent ?? null;
    cases = next;
    casePicker.replaceChildren(...cases.map((c, i) => Object.assign(document.createElement('option'), { value: String(i), textContent: c.label })));
    casePicker.hidden = cases.length === 0;
    const again = cases.findIndex((c) => c.label === keep);
    casePicker.value = String(Math.max(0, again));
    if (!inputEdited || again < 0) fillInput();
  };
  const fillInput = () => {
    const c = cases[Number(casePicker.value)];
    const names = ctx?.params.map((p) => p.name) ?? [];
    input.value = c ? c.values.map((v, i) => (names[i] ? `${names[i]} = ${v}` : v)).join('\n') : '';
    inputEdited = false;
  };
  casePicker.addEventListener('change', fillInput);
  input.addEventListener('input', () => (inputEdited = true));

  /** The input box as one value per parameter: `name = value` lines, or bare values in order. */
  const readInput = (params: PageContext['params']): string[] => {
    const lines = input.value.split('\n').map((l) => l.trim()).filter(Boolean);
    const named = new Map<string, string>();
    for (const l of lines) {
      const m = /^(\w+)\s*=\s*(.*)$/.exec(l);
      if (m) named.set(m[1], m[2]);
    }
    if (params.every((p) => named.has(p.name))) return params.map((p) => named.get(p.name)!);
    return lines.map((l) => l.replace(/^\w+\s*=\s*/, ''));
  };

  // ---- running ----
  debugBtn.addEventListener('click', () => {
    runId++;
    clearTimeout(watchdog);
    requestContext();
  });

  const say = (text: string) => {
    message.textContent = text;
    message.hidden = false;
    runView.hidden = true;
    result.textContent = '';
    shown = null;
  };

  const run = (c: PageContext) => {
    message.hidden = true;
    if (c.codeError || c.code === null) return say(COPY.noCode);
    if (c.lang !== 'python3') return say(COPY.notPython);
    if (!c.problemLoaded) return say(COPY.noProblem);
    if (!c.method) return say(COPY.classDesign);
    if (c.params.some((p) => argType(p.type) === null)) return say(COPY.unsupported);
    let args: RunArg[];
    try {
      args = buildArgs(readInput(c.params), c.params);
    } catch (err) {
      if (err instanceof UnsupportedError) return say(COPY.unsupported);
      return say(`Couldn't read the input: ${(err as Error).message}`);
    }
    const msg: WorkerIn = { type: 'run', id: runId, code: c.code, method: c.method, args };
    inFlight = msg;
    pendingRun = { code: c.code.split('\n'), returnType: c.returnType, params: c.params, expected: c.expected };
    runView.hidden = true;
    result.textContent = loaded ? COPY.running : COPY.loading;
    if (loaded) startWatchdog();
    worker.postMessage(msg);
  };

  const showOutcomeOnly = (text: string) => {
    shown = null;
    runView.hidden = true;
    result.textContent = text;
  };

  const showRecording = (rec: Recording) => {
    if (!pendingRun) return;
    const s: Shown = { rec, ...pendingRun };
    shown = s;
    result.textContent = outcomeText(s);
    if (rec.steps.length === 0) {
      runView.hidden = true;
      return;
    }
    runView.hidden = false;
    codeView.replaceChildren(
      ...s.code.map((text, i) => {
        const row = document.createElement('div');
        row.className = 'ln';
        row.dataset.line = String(i + 1);
        row.setAttribute('role', 'listitem');
        const no = Object.assign(document.createElement('span'), { className: 'no', textContent: String(i + 1) });
        const src = Object.assign(document.createElement('span'), { className: 'src', textContent: text || ' ' });
        row.append(no, src);
        return row;
      }),
    );
    slider.max = String(rec.steps.length);
    goTo(1);
  };

  const outcomeText = (s: Shown): string => {
    const { rec } = s;
    if (rec.stopped === 'steps') return COPY.stoppedSteps;
    if (rec.stopped === 'time') return COPY.stoppedTime;
    const o = rec.outcome;
    if (o.kind === 'exception') return `${o.type}: ${o.message}${o.line ? ` (line ${o.line})` : ''}`;
    let text = `Returned ${formatResult(o.json, s.returnType ?? '')}`;
    if (o.json === null && o.mutated !== undefined && s.params[0]) {
      text = `${s.params[0].name} became ${formatResult(o.mutated, s.params[0].type)}`;
    }
    if (s.expected !== null) text += ` · Expected ${s.expected}`;
    return text;
  };

  // ---- stepping ----
  const valueText = (v: PyValue, rec: Recording): string => {
    if (v.kind === 'repr') return v.text;
    if (v.kind === 'list') return v.items.length ? `${v.items.join(' → ')}${v.more ? ' → …' : ''}` : 'empty list';
    const snap = rec.snaps[v.snap];
    return `TreeNode(${snap.vals[snap.ids.indexOf(v.node)] ?? '?'})`;
  };

  const goTo = (n: number) => {
    if (!shown) return;
    const { rec } = shown;
    step = Math.min(Math.max(1, n), rec.steps.length);
    const s: Step = rec.steps[step - 1];
    pos.textContent = `step ${step} / ${rec.steps.length}`;
    slider.value = String(step);

    codeView.querySelector('.current')?.classList.remove('current');
    const row = codeView.querySelector<HTMLElement>(`[data-line="${s.line}"]`);
    row?.classList.add('current');
    row?.scrollIntoView({ block: 'nearest' });

    const frames = [...s.stack].reverse();
    stackView.replaceChildren(
      ...frames.map(([i, line], k) => {
        const f = rec.frames[i];
        const args = Object.entries(f.args).map(([name, v]) => `${name}=${valueText(v, rec)}`);
        const li = document.createElement('li');
        li.textContent = `${f.fn}(${args.join(', ')})  line ${line}`;
        if (k === 0) li.className = 'top';
        return li;
      }),
    );
    if (s.depth > s.stack.length) {
      stackView.append(Object.assign(document.createElement('li'), { className: 'more', textContent: `… ${s.depth - s.stack.length} more` }));
    }

    varsView.replaceChildren(
      ...Object.entries(s.locals).flatMap(([name, v]) => [
        Object.assign(document.createElement('dt'), { textContent: name }),
        Object.assign(document.createElement('dd'), { textContent: valueText(v, rec) }),
      ]),
    );
    if (!Object.keys(s.locals).length) varsView.append(Object.assign(document.createElement('dd'), { textContent: 'none', className: 'none' }));

    // The tree being worked on: the first tree among the variables, else among the call's arguments.
    const [inner] = s.stack[s.stack.length - 1];
    const tree = [...Object.values(s.locals), ...Object.values(rec.frames[inner].args)].find((v) => v.kind === 'tree') as
      | Extract<PyValue, { kind: 'tree' }>
      | undefined;
    svg.classList.toggle('empty', !tree);
    if (tree) {
      const bounds = renderTree(canvas.layer, treeFromSnap(rec.snaps[tree.snap]), tree.node);
      canvas.setContent(bounds, 'top');
      canvas.fit();
    } else {
      canvas.layer.replaceChildren();
      canvas.setContent(null);
    }
  };

  $<HTMLButtonElement>('.first').addEventListener('click', () => goTo(1));
  $<HTMLButtonElement>('.prev').addEventListener('click', () => goTo(step - 1));
  $<HTMLButtonElement>('.next').addEventListener('click', () => goTo(step + 1));
  $<HTMLButtonElement>('.last').addEventListener('click', () => goTo(Number.MAX_SAFE_INTEGER));
  slider.addEventListener('input', () => goTo(Number(slider.value)));
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (!shown || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    const to = { ArrowLeft: step - 1, ArrowRight: step + 1, Home: 1, End: Number.MAX_SAFE_INTEGER }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    goTo(to);
  });

  requestContext();
  // The first request only fills the picker and theme; it must not start a run.
  pendingReq = 0;
}

if (new URLSearchParams(location.search).has('smoke')) smoke();
else main();
