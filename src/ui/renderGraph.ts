import { drag } from 'd3-drag';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force';
import { select } from 'd3-selection';
import type { Graph } from '../core/graph';
import { NODE_R, drawNode, el } from './svg';

interface SimNode extends SimulationNodeDatum {
  id: string;
}
interface SimLink {
  source: SimNode;
  target: SimNode;
  weight?: string;
}

/** Draws a force-directed graph with draggable nodes. Returns a function that stops the simulation. */
export function renderGraph(svg: SVGSVGElement, graph: Graph, directed: boolean): () => void {
  svg.replaceChildren();
  if (graph.nodes.length === 0) return () => {};

  const width = svg.clientWidth || 800;
  const height = svg.clientHeight || 600;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const defs = el('defs', {}, svg);
  const marker = el(
    'marker',
    { id: 'arrow', viewBox: '0 0 10 10', refX: 10, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    defs,
  );
  el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrowhead' }, marker);

  const nodes: SimNode[] = graph.nodes.map((id) => ({ id }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const links: SimLink[] = graph.edges.map((e) => ({ source: byId.get(e.from)!, target: byId.get(e.to)!, weight: e.weight }));

  const edgeLayer = el('g', { class: 'edges' }, svg);
  const linkEls = links.map((l) => {
    const path = el('path', { fill: 'none' }, edgeLayer);
    if (directed) path.setAttribute('marker-end', 'url(#arrow)');
    const label = l.weight !== undefined ? el('text', { class: 'weight', 'text-anchor': 'middle', dy: '-0.4em' }, edgeLayer) : null;
    if (label) label.textContent = l.weight!;
    return { path, label };
  });
  const nodeLayer = el('g', {}, svg);
  const nodeEls = nodes.map((n) => drawNode(nodeLayer, n.id));

  const sim = forceSimulation<SimNode>(nodes)
    .force('link', forceLink<SimNode, SimLink>(links).distance(140))
    .force('charge', forceManyBody().strength(-600))
    .force('center', forceCenter(width / 2, height / 2))
    .force('collide', forceCollide(NODE_R * 1.6));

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
  });

  nodeEls.forEach((g, i) => {
    const n = nodes[i];
    select<SVGGElement, unknown>(g).call(
      drag<SVGGElement, unknown>()
        .on('start', (event) => {
          if (!event.active) sim.alphaTarget(0.3).restart();
          n.fx = n.x;
          n.fy = n.y;
          g.classList.add('active');
        })
        .on('drag', (event) => {
          // event.x/y are in the node layer's coordinates, which match the SVG's (works for touch too)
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

  return () => sim.stop();
}
