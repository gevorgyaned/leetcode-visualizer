import { extractCandidates, extractExampleCandidates, mergeCandidates, type Candidate } from '../core/candidates';

/** Editable areas that may hold a test case. Code editors match too, but strict mode rejects code. */
const EDITABLE = '[contenteditable="true"], textarea, .cm-content, .view-lines';
/** Where problem examples usually live. Only their `Input:` lines are read. */
const EXAMPLES = 'pre, [class*="example"]';

function selectedText(doc: Document): string {
  const active = doc.activeElement;
  if (active instanceof HTMLTextAreaElement && active.selectionStart !== active.selectionEnd) {
    return active.value.slice(active.selectionStart, active.selectionEnd);
  }
  return doc.getSelection()?.toString() ?? '';
}

/** Looks for a `name =` label just before the element (LeetCode puts it above each parameter's editor). */
function labelFor(el: Element): string | undefined {
  let node: Element | null = el;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    const prev = node.previousElementSibling;
    const m = prev && /^(\w+)\s*=$/.exec((prev.textContent ?? '').trim());
    if (m) return m[1];
  }
  return undefined;
}

function textOf(el: Element): string {
  if (el instanceof HTMLTextAreaElement) return el.value;
  return (el as HTMLElement).innerText ?? el.textContent ?? '';
}

/** Collects test-case candidates from the page: selection first, then editors, then examples. */
export function scanPage(doc: Document, exclude: Element): Candidate[] {
  const outside = (el: Element) => !exclude.contains(el);
  const selection = extractCandidates(selectedText(doc), 'selection');
  const editors = [...doc.querySelectorAll(EDITABLE)]
    .filter(outside)
    .flatMap((el) => extractCandidates(textOf(el), 'testcase', { strict: true, name: labelFor(el) }));
  const examples = [...doc.querySelectorAll(EXAMPLES)]
    .filter(outside)
    .flatMap((el) => extractExampleCandidates(textOf(el)));
  return mergeCandidates([selection, editors, examples]);
}
