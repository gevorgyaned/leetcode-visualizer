// The debugger page, shown in an iframe in the Debugger tab. With ?smoke=1 it only checks that
// Python loads (used by the browser check and the Firefox check).

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

if (new URLSearchParams(location.search).has('smoke')) {
  document.body.textContent = 'Loading Python…';
  worker.onmessage = (e: MessageEvent<{ type: string; python: string }>) => {
    if (e.data.type === 'ready') document.body.textContent = `Python ${e.data.python}`;
  };
  worker.onerror = (e) => (document.body.textContent = `Python failed to load: ${e.message}`);
  worker.postMessage({ type: 'ping' });
}
