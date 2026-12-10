// Runs Python in the debugger's worker, so a stuck solution can be stopped with terminate().
// Pyodide is loaded from the copy bundled in the extension (pyodide/ at the extension's root), never
// from the network.

type PyodideAPI = { runPython(code: string): unknown };
type LoadPyodide = (opts: { indexURL: string }) => Promise<PyodideAPI>;

const indexURL = new URL('/pyodide/', self.location.origin).href;

const ready: Promise<PyodideAPI> = (async () => {
  const { loadPyodide } = (await import(/* @vite-ignore */ indexURL + 'pyodide.mjs')) as { loadPyodide: LoadPyodide };
  return loadPyodide({ indexURL });
})();

self.onmessage = async (e: MessageEvent<{ type: string }>) => {
  if (e.data?.type !== 'ping') return;
  const py = await ready;
  const python = String(py.runPython('import sys; sys.version.split()[0]'));
  self.postMessage({ type: 'ready', python });
};
