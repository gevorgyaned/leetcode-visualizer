import { layoutTree, type TreeNode } from '../core/tree';
import { NODE_R, drawNode, el } from './svg';

const DX = 52;
const DY = 76;
const PAD = NODE_R + 16;

export function renderTree(svg: SVGSVGElement, root: TreeNode | null): void {
  svg.replaceChildren();
  const { nodes, edges, width, height } = layoutTree(root);
  if (nodes.length === 0) return;

  const w = (width - 1) * DX + PAD * 2;
  const h = (height - 1) * DY + PAD * 2;
  // Never scale a small tree up: use the canvas size as the minimum viewBox and centre the tree in it.
  const vw = Math.max(w, svg.clientWidth || w);
  const vh = Math.max(h, svg.clientHeight || h);
  svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
  const ox = (vw - w) / 2;
  const oy = Math.min((vh - h) / 2, 40);

  const pos = new Map(nodes.map((n) => [n.id, { x: ox + PAD + n.x * DX, y: oy + PAD + n.y * DY }]));
  const edgeLayer = el('g', { class: 'edges' }, svg);
  for (const [a, b] of edges) {
    const p = pos.get(a)!;
    const q = pos.get(b)!;
    el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y }, edgeLayer);
  }
  const nodeLayer = el('g', {}, svg);
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    drawNode(nodeLayer, n.val).setAttribute('transform', `translate(${p.x},${p.y})`);
  }
}
