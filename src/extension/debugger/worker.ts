// Runs Python in the debugger's worker, so a stuck solution can be stopped with terminate().
// Pyodide is loaded from the copy bundled in the extension (pyodide/ at the extension's root), never
// from the network.
import RUNNER from './runner.py?raw';
import type { WorkerIn, WorkerOut } from './recording';

type PyodideAPI = { runPython(code: string): unknown; globals: { get(name: string): unknown } };
type LoadPyodide = (opts: { indexURL: string }) => Promise<PyodideAPI>;
type Run = (code: string, method: string, args: string, maxSteps: number, maxSeconds: number) => string;

/** Limits from the design: 10 000 recorded steps or 5 seconds of run time, whichever comes first. */
export const MAX_STEPS = 10_000;
export const MAX_SECONDS = 5;

const indexURL = new URL('/pyodide/', self.location.origin).href;
const post = (msg: WorkerOut | { type: 'ready'; python: string }) => self.postMessage(msg);

const ready: Promise<{ py: PyodideAPI; run: Run }> = (async () => {
  const { loadPyodide } = (await import(/* @vite-ignore */ indexURL + 'pyodide.mjs')) as { loadPyodide: LoadPyodide };
  const py = await loadPyodide({ indexURL });
  py.runPython(RUNNER);
  post({ type: 'loaded' });
  return { py, run: py.globals.get('run') as Run };
})();

self.onmessage = async (e: MessageEvent<WorkerIn | { type: 'ping' }>) => {
  const msg = e.data;
  if (msg?.type === 'ping') {
    const { py } = await ready;
    post({ type: 'ready', python: String(py.runPython('import sys; sys.version.split()[0]')) });
    return;
  }
  if (msg?.type !== 'run') return;
  try {
    const { run } = await ready;
    post({ type: 'done', id: msg.id, recording: run(msg.code, msg.method, JSON.stringify(msg.args), MAX_STEPS, MAX_SECONDS) });
  } catch (err) {
    post({ type: 'failed', id: msg.id, error: String(err) });
  }
};
