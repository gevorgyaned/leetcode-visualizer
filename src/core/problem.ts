import { extractCandidates, type Candidate, type CandidateSource } from './candidates';

export interface Param {
  name: string;
  type: string;
  kind: 'tree' | 'graph' | null;
}

const GRAPH_TAGS = new Set([
  'graph',
  'topological-sort',
  'union-find',
  'shortest-path',
  'minimum-spanning-tree',
  'eulerian-circuit',
  'strongly-connected-component',
  'biconnected-component',
]);
const GRAPH_NAME = /edge|graph|adj|prereq|connection|road|flight|times/i;

function kindOf(name: string, type: string, graphProblem: boolean): Param['kind'] {
  if (type === 'TreeNode') return 'tree';
  // `Node` is Clone Graph's type, but also N-ary trees' and Copy List with Random Pointer's.
  if (type === 'Node') return graphProblem ? 'graph' : null;
  if (type === 'integer[][]' && (graphProblem || GRAPH_NAME.test(name))) return 'graph';
  return null;
}

/** Reads parameter names and types from LeetCode's `metaData` JSON; `[]` when it can't be read. */
export function parseParams(metaData: string, topicTags: string[]): Param[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(metaData);
  } catch {
    return [];
  }
  const params = (parsed as { params?: unknown })?.params;
  if (!Array.isArray(params)) return [];
  const graphProblem = topicTags.some((t) => GRAPH_TAGS.has(t));
  return params
    .filter((p): p is { name: string; type: string } => typeof p?.name === 'string' && typeof p?.type === 'string')
    .map((p) => ({ name: p.name, type: p.type, kind: kindOf(p.name, p.type, graphProblem) }));
}

/**
 * Turns one test case's argument values (one per parameter, in order) into drawable candidates.
 * With matching parameters, names and kinds come from the types and undrawable ones are dropped;
 * otherwise each value is read heuristically.
 */
export function candidatesFromValues(values: string[], params: Param[], source: CandidateSource): Candidate[] {
  if (params.length > 0 && values.length === params.length) {
    return values.flatMap((input, i) => {
      const p = params[i];
      return p.kind ? [{ name: p.name, input: input.trim(), source, kind: p.kind }] : [];
    });
  }
  return values.flatMap((v) => extractCandidates(v, source, { strict: true }));
}

/** The solution method's name and return type from `metaData`; nulls for class-design problems or bad JSON. */
export function parseSignature(metaData: string): { method: string | null; returnType: string | null } {
  try {
    const m = JSON.parse(metaData) as { name?: unknown; return?: { type?: unknown }; classname?: unknown };
    if (typeof m?.name === 'string' && !m.classname) {
      return { method: m.name, returnType: typeof m.return?.type === 'string' ? m.return.type : null };
    }
  } catch {
    // fall through
  }
  return { method: null, returnType: null };
}
