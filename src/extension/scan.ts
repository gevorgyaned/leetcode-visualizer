import { extractCandidates, extractExampleCandidates, isValueOnly, mergeCandidates, type Candidate } from '../core/candidates';
import { candidatesFromValues } from '../core/problem';
import type { Problem } from './meta';

/** Editable areas that may hold a test case. Code editors match too, but strict reading rejects code. */
const EDITABLE = '[contenteditable="true"], textarea, .cm-content, .view-lines';
/** Where problem examples usually live, when metadata is unavailable. Only `Input:` lines are read. */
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

const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** Lines of each test-case editor whose whole content is plain values (so not code), outermost editors only. */
function valueEditors(doc: Document, isOurs: (el: Element) => boolean): string[][] {
  const all = [...doc.querySelectorAll(EDITABLE)].filter((el) => !isOurs(el));
  return all
    .filter((el) => !all.some((o) => o !== el && o.contains(el)))
    .map((el) => textOf(el))
    .filter((text) => text.trim() !== '' && isValueOnly(text))
    .map(lines);
}

/**
 * The Testcase box's values, one string per parameter in order, or null when they can't be matched
 * to the problem's parameters.
 */
export function testcaseValues(doc: Document, isOurs: (el: Element) => boolean, problem: Problem | null): string[] | null {
  const params = problem?.params ?? [];
  if (params.length === 0) return null;
  const groups = valueEditors(doc, isOurs);
  // The raw-source editor holds every argument, one per line.
  const whole = groups.find((g) => g.length === params.length && g.length > 1);
  if (whole) return whole;
  // Otherwise one editor per parameter, in order.
  const singles = groups.filter((g) => g.length === 1).map((g) => g[0]);
  return singles.length === params.length ? singles : null;
}

/** The problem's examples as values, one string per parameter (from LeetCode's metadata). */
export function exampleValues(problem: Problem | null): string[][] {
  return (problem?.examples ?? []).map(lines).filter((v) => v.length === (problem?.params.length ?? -1));
}

function testcaseCandidates(doc: Document, isOurs: (el: Element) => boolean, problem: Problem | null): Candidate[] {
  const params = problem?.params ?? [];
  const values = testcaseValues(doc, isOurs, problem);
  if (values) return candidatesFromValues(values, params, 'testcase');
  const kinds = new Map(params.map((p) => [p.name, p.kind]));
  return [...doc.querySelectorAll(EDITABLE)]
    .filter((el) => !isOurs(el))
    .flatMap((el) => extractCandidates(textOf(el), 'testcase', { strict: true, name: labelFor(el) }))
    .flatMap((c) => {
      if (!c.name || !kinds.has(c.name)) return [c];
      const kind = kinds.get(c.name);
      return kind ? [{ ...c, kind }] : [];
    });
}

function exampleCandidates(doc: Document, isOurs: (el: Element) => boolean, problem: Problem | null): Candidate[] {
  if (problem && problem.params.length > 0 && problem.examples.length > 0) {
    return problem.examples.flatMap((ex) => candidatesFromValues(lines(ex), problem.params, 'example'));
  }
  return [...doc.querySelectorAll(EXAMPLES)].filter((el) => !isOurs(el)).flatMap((el) => extractExampleCandidates(textOf(el)));
}

/** Collects test-case candidates: selection first, then the Testcase editors, then examples. */
export function scanPage(doc: Document, isOurs: (el: Element) => boolean, problem: Problem | null): Candidate[] {
  return mergeCandidates([
    extractCandidates(selectedText(doc), 'selection'),
    testcaseCandidates(doc, isOurs, problem),
    exampleCandidates(doc, isOurs, problem),
  ]);
}
