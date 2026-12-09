import { parseValueArray } from './lexer';

export type CandidateSource = 'selection' | 'testcase' | 'example';

export interface Candidate {
  name?: string;
  input: string;
  source: CandidateSource;
  kind: 'tree' | 'graph';
}

const TREE_NAME = /^root\d*$|tree/i;
const GRAPH_NAME = /edge|graph|adj|prereq|connection|road|flight|times|pairs/i;
const SCALAR_LINE = /^(-?\d+(\.\d+)?|"(?:[^"\\]|\\.)*"|true|false|null)$/;

/** Guesses tree vs graph from the parameter name, then from the shape (nested arrays → graph). */
export function guessKind(name: string | undefined, input: string): 'tree' | 'graph' {
  if (name && TREE_NAME.test(name)) return 'tree';
  if (name && GRAPH_NAME.test(name)) return 'graph';
  return /\[\s*\[/.test(input) ? 'graph' : 'tree';
}

/** Index just past the bracket that closes the `[` at `start`, skipping quoted strings; -1 if unbalanced. */
function matchBracket(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\') i++;
        i++;
      }
    } else if (c === '[') {
      depth++;
    } else if (c === ']') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** True when every non-empty line is a single value (array literal, number, quoted string, boolean, null). */
export function isValueOnly(text: string): boolean {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .every((l) => SCALAR_LINE.test(l) || (l.startsWith('[') && matchBracket(l, 0) === l.length));
}

/**
 * Finds outermost array literals in `text` that parse as LeetCode values.
 * With `strict`, every non-empty line must be a single value (as in a test-case editor);
 * otherwise nothing is returned, so code like `dp = [0]*n` is ignored.
 */
export function extractCandidates(
  text: string,
  source: CandidateSource,
  opts: { strict?: boolean; name?: string } = {},
): Candidate[] {
  if (opts.strict && !isValueOnly(text)) return [];

  const out: Candidate[] = [];
  let i = 0;
  while ((i = text.indexOf('[', i)) !== -1) {
    const end = matchBracket(text, i);
    if (end === -1) break;
    const input = text.slice(i, end);
    try {
      parseValueArray(input);
    } catch {
      i++;
      continue;
    }
    const lineStart = text.lastIndexOf('\n', i - 1) + 1;
    const label = /(\w+)\s*=\s*$/.exec(text.slice(lineStart, i));
    const name = label?.[1] ?? opts.name;
    const c: Candidate = { input, source, kind: guessKind(name, input) };
    if (name) c.name = name;
    out.push(c);
    i = end;
  }
  return out;
}

/** Concatenates candidate lists in priority order, dropping later duplicates (whitespace ignored). */
export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of lists.flat()) {
    const key = c.input.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/**
 * Reads candidates from a problem's example text, looking only at `Input:` lines, so code blocks
 * (editorials, solutions) that happen to contain array literals are ignored.
 */
export function extractExampleCandidates(text: string): Candidate[] {
  return text
    .split('\n')
    .map((line) => /^\s*Input\s*:(.*)$/i.exec(line)?.[1])
    .filter((rest): rest is string => rest !== undefined)
    .flatMap((rest) => extractCandidates(rest, 'example'));
}
