import { parseValueArray } from './lexer';
import { ParseError, type Value } from './types';

export type GraphFormat = 'edges' | 'adjacency' | 'matrix';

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
 * Parses an edge list `[[u,v],...]` / `[[u,v,w],...]`, an adjacency list `[[nbrs of 0],...]`
 * or an adjacency matrix `[[1,1,0],[1,1,0],[0,0,1]]`.
 * Without `format`, a square 0/1 matrix is read as a matrix; otherwise input where every inner array
 * has 2 or 3 entries is read as an edge list, unless it is a consistent adjacency list.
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
  const base0 = isSymmetricAdjacency(lists, 0);
  const base1 = !base0 && isSymmetricAdjacency(lists, 1);
  const allPairs = lists.length > 0 && lists.every((r) => r.length === 2 || r.length === 3);
  const detected: GraphFormat =
    format ?? (isMatrix(lists) ? 'matrix' : allPairs && !base0 && !base1 ? 'edges' : 'adjacency');
  // Clone Graph style inputs number nodes from 1.
  const indexBase = base1 ? 1 : 0;

  const raw: GraphEdge[] = [];
  const seenNodes = new Set<string>();

  if (detected === 'matrix') {
    const n = lists.length;
    lists.forEach((r, i) => {
      if (r.length !== n || !r.every(isScalar)) {
        throw new ParseError(`Row ${i + 1} of the matrix must have ${n} plain values`, 0);
      }
      seenNodes.add(String(i));
      r.forEach((v, j) => {
        // The diagonal (a node connected to itself) is how LeetCode writes "every city is its own
        // province"; it is not an edge.
        if (i !== j && v !== '0' && v !== 'false') {
          raw.push(v === '1' || v === 'true' ? { from: String(i), to: String(j) } : { from: String(i), to: String(j), weight: v });
        }
      });
    });
  } else if (detected === 'edges') {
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
      const from = String(i + indexBase);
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

/**
 * True when `lists` is a square matrix (at least 3×3) of 0s and 1s. A 2×2 one is also a valid edge
 * list over nodes 0 and 1 (Course Schedule's `[[1,0],[0,1]]`), so it is left to the edge-list reading.
 */
function isMatrix(lists: Value[][]): boolean {
  const n = lists.length;
  return n >= 3 && lists.every((r) => r.length === n && r.every((v) => v === '0' || v === '1'));
}

/**
 * True when `lists` reads as an undirected adjacency list numbered from `base`:
 * every value is a node index in range, no node lists itself, and v is in row u exactly when u is in row v.
 */
function isSymmetricAdjacency(lists: Value[][], base: number): boolean {
  const n = lists.length;
  if (n === 0) return false;
  const sets: Set<number>[] = [];
  for (let i = 0; i < n; i++) {
    const set = new Set<number>();
    for (const v of lists[i]) {
      if (!isScalar(v) || !/^\d+$/.test(v)) return false;
      const j = Number(v) - base;
      if (j < 0 || j >= n || j === i) return false;
      set.add(j);
    }
    sets.push(set);
  }
  return sets.every((set, i) => [...set].every((j) => sets[j].has(i)));
}
