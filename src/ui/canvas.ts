import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { el } from './svg';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Canvas {
  /** The zoomed group renderers draw into, in world coordinates. */
  layer: SVGGElement;
  /** Sets what "fit" frames. `align: 'top'` keeps a drawing that fits at the top (trees), else centred. */
  setContent(bounds: Bounds | null, align?: 'top' | 'center'): void;
  /** Frames the content, unless the user has zoomed or panned since the last fit (or `force`). */
  fit(force?: boolean): void;
  /** Stops auto-fitting until the next forced fit, as if the user had zoomed (e.g. they moved a node). */
  hold(): void;
  /** Called with true once the user zooms or pans, false after a fit. */
  onUserMoved(cb: (moved: boolean) => void): void;
  destroy(): void;
}

const PAD = 24;
const MIN_SCALE = 0.05;
const MAX_SCALE = 4;

/**
 * An SVG that keeps its drawing in view: it frames the content when drawn and when the SVG is
 * resized, never scaling small drawings up. Wheel zooms, dragging the background pans,
 * double-click frames the content again.
 */
export function createCanvas(svg: SVGSVGElement): Canvas {
  const title = svg.querySelector('title');
  svg.replaceChildren(...(title ? [title] : []));
  svg.removeAttribute('viewBox');
  const defs = el('defs', {}, svg);
  const marker = el(
    'marker',
    { id: 'arrow', viewBox: '0 0 10 10', refX: 10, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    defs,
  );
  el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrowhead' }, marker);
  const layer = el('g', { class: 'viewport' }, svg);

  let content: Bounds | null = null;
  let align: 'top' | 'center' = 'center';
  let userMoved = false;
  let fitting = false;
  let listener: (moved: boolean) => void = () => {};

  const setMoved = (moved: boolean) => {
    if (moved === userMoved) return;
    userMoved = moved;
    listener(moved);
  };

  const behavior: ZoomBehavior<SVGSVGElement, unknown> = zoom<SVGSVGElement, unknown>()
    .scaleExtent([MIN_SCALE, MAX_SCALE])
    .on('zoom', (event) => {
      layer.setAttribute('transform', event.transform.toString());
      if (!fitting && event.sourceEvent) setMoved(true);
    });
  const sel = select(svg);
  sel.call(behavior).on('dblclick.zoom', null);
  svg.addEventListener('dblclick', () => canvas.fit(true));

  const canvas: Canvas = {
    layer,
    setContent(bounds, a = 'center') {
      content = bounds;
      align = a;
    },
    fit(force = false) {
      if (force) setMoved(false);
      if (userMoved || !content) return;
      const w = svg.clientWidth;
      const h = svg.clientHeight;
      if (!w || !h) return; // hidden; the resize observer fits once it has a size
      const c = content;
      const scale = Math.max(MIN_SCALE, Math.min(1, (w - PAD * 2) / c.width, (h - PAD * 2) / c.height));
      const tx = w / 2 - (c.x + c.width / 2) * scale;
      const fitsTall = c.height * scale <= h - PAD * 2;
      const ty = align === 'top' && fitsTall ? PAD + 8 - c.y * scale : h / 2 - (c.y + c.height / 2) * scale;
      fitting = true;
      sel.call(behavior.transform, zoomIdentity.translate(tx, ty).scale(scale));
      fitting = false;
    },
    hold: () => setMoved(true),
    onUserMoved(cb) {
      listener = cb;
    },
    destroy() {
      ro.disconnect();
      sel.on('.zoom', null);
    },
  };

  const ro = new ResizeObserver(() => canvas.fit());
  ro.observe(svg);
  return canvas;
}
