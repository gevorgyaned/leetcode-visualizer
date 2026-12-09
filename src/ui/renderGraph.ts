import { drag } from 'd3-drag';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import type { Graph } from '../core/graph';
import type { Bounds } from './canvas';
import { NODE_R, drawNode, el } from './svg';

interface SimNode extends SimulationNodeDatum {
  id: string;
}
interface SimLink {
  source: SimNode;
  target: SimNode;
  weight?: string;
}

export type Positions = Map<string, { x: number; y: number }>;

export interface GraphDrawing {
  stop(): void;
  /** Where each node is now, to start the next drawing of the same graph from. */
  positions(): Positions;
}

/**
 * Draws a force-directed graph with draggable nodes into `layer`, around (0, 0).
 * Nodes found in `previous` start where they were, so editing the input doesn't reshuffle the drawing.
 * `onTick` gets the drawing's bounds as the layout moves; `onNodeDrag` fires when the user starts
 * dragging a node.
 */
export function renderGraph(
  layer: SVGGElement,
  graph: Graph,
  directed: boolean,
  previous: Positions,
  onTick: (bounds: Bounds | null) => void,
  onNodeDrag: () => void = () => {},
): GraphDrawing {
  layer.replaceChildren();
  if (graph.nodes.length === 0) {
    onTick(null);
    return { stop: () => {}, positions: () => new Map() };
  }

  const known = graph.nodes.filter((id) => previous.has(id)).length;
  const nodes: SimNode[] = graph.nodes.map((id) => {
    const p = previous.get(id);
    return p ? { id, x: p.x, y: p.y } : { id };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const links: SimLink[] = graph.edges.map((e) => ({ source: byId.get(e.from)!, target: byId.get(e.to)!, weight: e.weight }));
  // New nodes start next to a neighbour that already has a place.
  for (const l of links) {
    for (const [a, b] of [[l.source, l.target], [l.target, l.source]]) {
      if (a.x === undefined && b.x !== undefined) {
        a.x = b.x + (Math.random() - 0.5) * 40;
        a.y = b.y! + (Math.random() - 0.5) * 40;
      }
    }
  }

  const edgeLayer = el('g', { class: 'edges' }, layer);
  const linkEls = links.map((l) => {
    const path = el('path', { fill: 'none' }, edgeLayer);
    if (directed) path.setAttribute('marker-end', 'url(#arrow)');
    const label = l.weight !== undefined ? el('text', { class: 'weight', 'text-anchor': 'middle', dy: '-0.4em' }, edgeLayer) : null;
    if (label) label.textContent = l.weight!;
    return { path, label };
  });
  const nodeLayer = el('g', {}, layer);
  const nodeEls = nodes.map((n) => drawNode(nodeLayer, n.id));

  const sim = forceSimulation<SimNode>(nodes)
    .force('link', forceLink<SimNode, SimLink>(links).distance(110))
    .force('charge', forceManyBody().strength(-450).distanceMax(500))
    // Weak pull to the middle keeps disconnected parts (and lone nodes) from drifting away.
    .force('x', forceX(0).strength(0.07))
    .force('y', forceY(0).strength(0.07))
    .force('collide', forceCollide(NODE_R * 1.6));
  // Mostly unchanged graph: settle gently instead of re-running the whole layout.
  if (known === nodes.length) sim.alpha(0.08);
  else if (known > 0) sim.alpha(0.5);

  const bounds = (): Bounds => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      x0 = Math.min(x0, n.x!);
      y0 = Math.min(y0, n.y!);
      x1 = Math.max(x1, n.x!);
      y1 = Math.max(y1, n.y!);
    }
    // Room for self-loops and weight labels above the top nodes.
    const r = NODE_R + 4;
    return { x: x0 - r, y: y0 - r * 2.2, width: x1 - x0 + r * 2, height: y1 - y0 + r * 3.2 };
  };

  sim.on('tick', () => {
    links.forEach((l, i) => {
      const { path, label } = linkEls[i];
      const s = l.source;
      const t = l.target;
      const sx = s.x!, sy = s.y!, tx = t.x!, ty = t.y!;
      if (s === t) {
        // self-loop: a small circle above the node
        const r = NODE_R * 0.9;
        path.setAttribute('d', `M${sx - 8},${sy - NODE_R + 2} a${r},${r} 0 1,1 16,0`);
        label?.setAttribute('x', String(sx));
        label?.setAttribute('y', String(sy - NODE_R * 2.6));
        return;
      }
      const dx = tx - sx, dy = ty - sy;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const end = directed ? NODE_R + 2 : NODE_R;
      path.setAttribute('d', `M${sx + ux * NODE_R},${sy + uy * NODE_R} L${tx - ux * end},${ty - uy * end}`);
      label?.setAttribute('x', String((sx + tx) / 2));
      label?.setAttribute('y', String((sy + ty) / 2));
    });
    nodes.forEach((n, i) => nodeEls[i].setAttribute('transform', `translate(${n.x},${n.y})`));
    onTick(bounds());
  });
  sim.tick(); // place everything before the first paint
  sim.on('tick')!.call(sim);

  nodeEls.forEach((g, i) => {
    const n = nodes[i];
    select<SVGGElement, unknown>(g).call(
      drag<SVGGElement, unknown>()
        .on('start', (event) => {
          onNodeDrag();
          if (!event.active) sim.alphaTarget(0.3).restart();
          n.fx = n.x;
          n.fy = n.y;
          g.classList.add('active');
        })
        .on('drag', (event) => {
          // event.x/y are in the layer's coordinates, zoom included (works for touch too)
          n.fx = event.x;
          n.fy = event.y;
        })
        .on('end', (event) => {
          if (!event.active) sim.alphaTarget(0);
          n.fx = null;
          n.fy = null;
          g.classList.remove('active');
        }),
    );
  });

  return {
    stop: () => sim.stop(),
    positions: () => new Map(nodes.map((n) => [n.id, { x: n.x!, y: n.y! }])),
  };
}
