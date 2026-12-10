// Main-world script (runs in LeetCode's own page context, not the extension's isolated one): reads the
// solution from LeetCode's Monaco code editor for the Debugger, which can't see the page's globals.
//
// Request (from content.js, on window): { source: 'lcv', type: 'get-code', nonce }
// Reply:    { source: 'lcv-editor', nonce, code, lang } or { source: 'lcv-editor', nonce, error: 'no-editor' }

interface MonacoEditor {
  getContainerDomNode(): HTMLElement;
  getModel(): { getValue(): string; getLanguageId(): string } | null;
}

window.addEventListener('message', (e: MessageEvent) => {
  const msg = e.data as { source?: unknown; type?: unknown; nonce?: unknown };
  if (e.source !== window || msg?.source !== 'lcv' || msg.type !== 'get-code' || typeof msg.nonce !== 'string') return;
  const monaco = (window as unknown as { monaco?: { editor?: { getEditors?(): MonacoEditor[] } } }).monaco;
  // The solution editor sits in LeetCode's code panel (#editor); a hidden helper editor does not.
  const model = monaco?.editor?.getEditors?.().find((ed) => ed.getContainerDomNode()?.closest('#editor'))?.getModel();
  const reply = model
    ? { source: 'lcv-editor', nonce: msg.nonce, code: model.getValue(), lang: model.getLanguageId() }
    : { source: 'lcv-editor', nonce: msg.nonce, error: 'no-editor' };
  window.postMessage(reply, location.origin);
});
