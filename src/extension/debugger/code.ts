// Content-script side of reading the solution: asks the main-world bridge (editor-bridge.ts).

export type CodeResult = { code: string; lang: string } | { error: 'no-editor' | 'timeout' };

/** Reads the code and language from LeetCode's editor; `timeout` when the bridge doesn't answer. */
export function getCode(timeoutMs = 1000): Promise<CodeResult> {
  const nonce = crypto.randomUUID();
  return new Promise((resolve) => {
    const done = (r: CodeResult) => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(r);
    };
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { source?: unknown; nonce?: unknown; code?: unknown; lang?: unknown; error?: unknown };
      if (e.source !== window || d?.source !== 'lcv-editor' || d.nonce !== nonce) return;
      if (typeof d.code === 'string' && typeof d.lang === 'string') done({ code: d.code, lang: d.lang });
      else done({ error: 'no-editor' });
    };
    const timer = setTimeout(() => done({ error: 'timeout' }), timeoutMs);
    window.addEventListener('message', onMessage);
    window.postMessage({ source: 'lcv', type: 'get-code', nonce }, location.origin);
  });
}

/** Test build only: answers the page's `lcv-test-get-code` event with getCode's result, in a data attribute. */
export function installCodeProbe(): void {
  window.addEventListener('lcv-test-get-code', async () => {
    document.documentElement.dataset.lcvCodeProbe = JSON.stringify(await getCode());
  });
}
