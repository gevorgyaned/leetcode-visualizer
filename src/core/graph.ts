import { parseValueArray } from './lexer';
import { ParseError, type Value } from './types';

export type GraphFormat = 'edges' | 'adjacency';

export interface GraphEdge {
  from: string;
  to: string;
  weight?: string;
}

export interface Graph {
  nodes: string[];
  edges: GraphEdge[];
  format: GraphFormat;
}

const isScalar = (v: Value): v is string => v !== null && !Array.isArray(v);

/**
 * Parses an edge list `[[u,v],...]` / `[[u,v,w],...]` or an adjacency list `[[nbrs of 0],...]`.
 * Without `format`, input where every inner array has 2 or 3 entries is read as an edge list.
 */
export function parseGraph(input: string, directed: boolean, format?: GraphFormat): Graph {
  if (input.trim() === '') return { nodes: [], edges: [], format: format ?? 'edges' };
  const rows = parseValueArray(input);
  rows.forEach((row) => {
    if (!Array.isArray(row)) {
      throw new ParseError('Expected a list of lists, e.g. [[0,1],[1,2]]', input.indexOf('[') + 1);
    }
  });
  const lists = rows as Value[][];
  const detected: GraphFormat =
    format ?? (lists.length > 0 && lists.every((r) => r.length === 2 || r.length === 3) ? 'edges' : 'adjacency');

  const raw: GraphEdge[] = [];
  const seenNodes = new Set<string>();

  if (detected === 'edges') {
    lists.forEach((r, i) => {
      if ((r.length !== 2 && r.length !== 3) || !r.every(isScalar)) {
        throw new ParseError(`Edge ${i + 1} must look like [from, to] or [from, to, weight]`, 0);
      }
      const [from, to, weight] = r as string[];
      seenNodes.add(from).add(to);
      raw.push(weight === undefined ? { from, to } : { from, to, weight });
    });
  } else {
    lists.forEach((r, i) => {
      const from = String(i);
      seenNodes.add(from);
      for (const v of r) {
        if (!isScalar(v)) throw new ParseError(`Neighbours of node ${i} must be plain values`, 0);
        seenNodes.add(v);
        raw.push({ from, to: v });
      }
    });
  }

  // Undirected: [u,v] and [v,u] are the same edge, keep one. Directed: keep every edge.
  const edges: GraphEdge[] = [];
  const keys = new Set<string>();
  for (const e of raw) {
    const key = [e.from, e.to].sort().join('\u0000');
    if (!directed && keys.has(key)) continue;
    keys.add(key);
    edges.push(e);
  }

  const nodes = [...seenNodes];
  if (nodes.every((n) => /^-?\d+$/.test(n))) nodes.sort((a, b) => Number(a) - Number(b));

  return { nodes, edges, format: detected };
}
