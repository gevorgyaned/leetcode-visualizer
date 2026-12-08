import { parseValueArray } from './lexer';
import { ParseError } from './types';

export interface TreeNode {
  id: number;
  val: string;
  left: TreeNode | null;
  right: TreeNode | null;
}

export interface PositionedNode {
  id: number;
  val: string;
  x: number;
  y: number;
}

export interface TreeLayout {
  nodes: PositionedNode[];
  edges: [number, number][];
  width: number;
  height: number;
}

/** Parses a LeetCode level-order tree like `[1,2,3,null,4]`. Blank or `[]` gives `null`. */
export function parseTree(input: string): TreeNode | null {
  if (input.trim() === '') return null;
  const values = parseValueArray(input);
  for (const v of values) {
    if (Array.isArray(v)) {
      throw new ParseError('Tree values cannot be nested arrays', input.indexOf('[', input.indexOf('[') + 1));
    }
  }
  if (values.length === 0 || values[0] === null) return null;

  let nextId = 0;
  const make = (v: unknown): TreeNode => ({ id: nextId++, val: String(v), left: null, right: null });
  const root = make(values[0]);
  const queue: TreeNode[] = [root];
  let i = 1;
  while (queue.length && i < values.length) {
    const node = queue.shift()!;
    for (const side of ['left', 'right'] as const) {
      if (i >= values.length) break;
      const v = values[i++];
      if (v !== null) {
        node[side] = make(v);
        queue.push(node[side]!);
      }
    }
  }
  return root;
}

/** Top-down layout: x = in-order position, y = depth (both in unit steps). */
export function layoutTree(root: TreeNode | null): TreeLayout {
  const nodes: PositionedNode[] = [];
  const edges: [number, number][] = [];
  let order = 0;
  let maxDepth = -1;
  const walk = (n: TreeNode | null, depth: number) => {
    if (!n) return;
    walk(n.left, depth + 1);
    nodes.push({ id: n.id, val: n.val, x: order++, y: depth });
    maxDepth = Math.max(maxDepth, depth);
    walk(n.right, depth + 1);
    if (n.left) edges.push([n.id, n.left.id]);
    if (n.right) edges.push([n.id, n.right.id]);
  };
  walk(root, 0);
  return { nodes, edges, width: order, height: maxDepth + 1 };
}
