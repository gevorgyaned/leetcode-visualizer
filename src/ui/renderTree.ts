import { layoutTree, type TreeNode } from '../core/tree';
import type { Bounds } from './canvas';
import { NODE_R, drawNode, el } from './svg';

const DX = 52;
const DY = 76;

/**
 * Draws a tree into `layer` with the root at (0, 0); returns the drawing's bounds, or null when empty.
 * The node whose id is `highlight` gets the class `current`.
 */
export function renderTree(layer: SVGGElement, root: TreeNode | null, highlight?: number): Bounds | null {
  layer.replaceChildren();
  const { nodes, edges, width, height } = layoutTree(root);
  if (nodes.length === 0) return null;

  const pos = new Map(nodes.map((n) => [n.id, { x: n.x * DX, y: n.y * DY }]));
  const edgeLayer = el('g', { class: 'edges' }, layer);
  for (const [a, b] of edges) {
    const p = pos.get(a)!;
    const q = pos.get(b)!;
    el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y }, edgeLayer);
  }
  const nodeLayer = el('g', {}, layer);
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    const g = drawNode(nodeLayer, n.val);
    g.setAttribute('transform', `translate(${p.x},${p.y})`);
    if (n.id === highlight) g.classList.add('current');
  }
  return {
    x: -NODE_R,
    y: -NODE_R,
    width: (width - 1) * DX + NODE_R * 2,
    height: (height - 1) * DY + NODE_R * 2,
  };
}
