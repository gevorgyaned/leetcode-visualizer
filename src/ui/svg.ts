export const SVG_NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.appendChild(node);
  return node;
}

export const NODE_R = 20;

/** Draws a node circle with its label centred inside. */
export function drawNode(parent: Element, val: string): SVGGElement {
  const g = el('g', { class: 'node' }, parent);
  el('circle', { r: NODE_R }, g);
  const text = el('text', { 'text-anchor': 'middle', dy: '0.35em' }, g);
  text.textContent = val.length > 5 ? val.slice(0, 4) + '…' : val;
  if (val.length > 3) text.setAttribute('class', 'small');
  const title = el('title', {}, g);
  title.textContent = val;
  return g;
}
