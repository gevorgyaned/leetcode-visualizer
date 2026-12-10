import type { Param } from './problem';
import { ParseError } from './types';

/**
 * How the debugger's Python runner builds an argument: `scalar` is plain JSON (numbers, strings,
 * booleans and nested arrays of them); the others are LeetCode's linked structures, written in
 * level order (`tree`) or as a plain array (`list`).
 */
export type ArgType = 'scalar' | 'tree' | 'list' | 'tree[]' | 'list[]';

/** One argument for the runner: the parsed value, and its exact text (Python re-reads it, so big integers stay exact). */
export interface RunArg {
  type: ArgType;
  value: unknown;
  text: string;
}

/** A parameter type the debugger can't build yet (e.g. `Node`). */
export class UnsupportedError extends Error {
  constructor(public type: string) {
    super(`Unsupported parameter type ${type}`);
    this.name = 'UnsupportedError';
  }
}

const SCALARS = new Set(['integer', 'long', 'double', 'boolean', 'string', 'character']);

/** Strips `[]` suffixes and `list<…>` wrappers: `list<list<integer>>` → integer with depth 2. */
function unwrap(type: string): { base: string; depth: number } {
  let t = type.trim();
  let depth = 0;
  for (;;) {
    if (t.endsWith('[]')) t = t.slice(0, -2);
    else if (/^list<.*>$/.test(t)) t = t.slice(5, -1);
    else return { base: t, depth };
    depth++;
  }
}

/** Maps a LeetCode parameter or return type to how the runner builds it; `null` when it can't. */
export function argType(leetcodeType: string): ArgType | null {
  const { base, depth } = unwrap(leetcodeType);
  if (SCALARS.has(base)) return 'scalar';
  if (base === 'TreeNode') return depth === 0 ? 'tree' : depth === 1 ? 'tree[]' : null;
  if (base === 'ListNode') return depth === 0 ? 'list' : depth === 1 ? 'list[]' : null;
  return null;
}

/** Turns one test case's values (one string per parameter, in order) into runner arguments. */
export function buildArgs(values: string[], params: Param[]): RunArg[] {
  if (values.length !== params.length) {
    throw new ParseError(`Expected ${params.length} value${params.length === 1 ? '' : 's'}, got ${values.length}`, 0);
  }
  return params.map((param, i) => {
    const type = argType(param.type);
    if (!type) throw new UnsupportedError(param.type);
    const text = values[i].trim();
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (e) {
      throw new ParseError(`${param.name}: ${(e as Error).message}`, 0);
    }
    return { type, value, text };
  });
}

const trimNulls = (a: unknown[]) => {
  let end = a.length;
  while (end > 0 && a[end - 1] === null) end--;
  return a.slice(0, end);
};

/** Formats a returned value (plain JSON from the runner) the way LeetCode shows outputs. */
export function formatResult(json: unknown, returnType: string): string {
  const { base } = unwrap(returnType);
  const fmt = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(fmt).join(',')}]`;
    if (base === 'double' && typeof v === 'number') return v.toFixed(5);
    return JSON.stringify(v);
  };
  if ((base === 'TreeNode' || base === 'ListNode') && (json === null || Array.isArray(json))) {
    if (json === null) return '[]';
    const kind = argType(returnType);
    if (kind === 'tree' || kind === 'list') return fmt(trimNulls(json));
    return `[${json.map((x) => (Array.isArray(x) ? fmt(trimNulls(x)) : '[]')).join(',')}]`;
  }
  return fmt(json);
}
