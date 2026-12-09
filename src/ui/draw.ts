import { parseGraph } from '../core/graph';
import { parseTree } from '../core/tree';
import { ParseError } from '../core/types';
import { createCanvas } from './canvas';
import { renderGraph, type GraphDrawing } from './renderGraph';
import { renderTree } from './renderTree';

/** What to draw and how to read it. */
export interface AppState {
  kind: 'tree' | 'graph';
  input: string;
  directed: boolean;
  format: 'auto' | 'edges' | 'adjacency' | 'matrix';
}

export type DrawResult =
  | { ok: true; empty: boolean; summary: string }
  | { ok: false; error: Error };

export interface Drawer {
  draw(state: AppState): DrawResult;
  /** Frames the drawing again (after the user zoomed or panned). */
  fit(): void;
  /** Called with true when the user zooms, pans or moves a node, false after a fit. */
  onUserMoved(cb: (moved: boolean) => void): void;
  destroy(): void;
}

/**
 * Draws app state into an SVG. On a parse error, the last good drawing of the same kind stays,
 * faded (class `stale`); a drawing of the other kind is cleared.
 */
export function createDrawer(svg: SVGSVGElement): Drawer {
  const canvas = createCanvas(svg);
  let graph: GraphDrawing | null = null;
  let drawnKind: AppState['kind'] | null = null;
  let lastNodes = '';

  const stop = () => {
    graph?.stop();
    graph = null;
  };

  return {
    draw(state) {
      svg.classList.remove('stale');
      try {
        let empty: boolean;
        let summary = '';
        if (state.kind === 'tree') {
          const root = parseTree(state.input);
          stop();
          const bounds = renderTree(canvas.layer, root);
          canvas.setContent(bounds, 'top');
          canvas.fit(drawnKind !== 'tree');
          empty = root === null;
        } else {
          const g = parseGraph(state.input, state.directed, state.format === 'auto' ? undefined : state.format);
          const previous = drawnKind === 'graph' && graph ? graph.positions() : new Map();
          stop();
          // A different set of nodes is a new drawing: frame it, even if the user had zoomed.
          const nodesKey = g.nodes.join('\u0000');
          const refit = drawnKind !== 'graph' || nodesKey !== lastNodes;
          lastNodes = nodesKey;
          if (refit) canvas.fit(true);
          graph = renderGraph(
            canvas.layer,
            g,
            state.directed,
            previous,
            (bounds) => {
              canvas.setContent(bounds);
              canvas.fit();
            },
            () => canvas.hold(),
          );
          empty = g.nodes.length === 0;
          if (!empty) {
            const what = { edges: 'an edge list', adjacency: 'an adjacency list', matrix: 'an adjacency matrix' }[g.format];
            summary = `Reading this as ${what}: ${g.nodes.length} nodes, ${g.edges.length} edges.`;
          }
        }
        svg.classList.toggle('graph-view', state.kind === 'graph');
        drawnKind = state.kind;
        return { ok: true, empty, summary };
      } catch (e) {
        if (drawnKind === state.kind) {
          svg.classList.add('stale');
        } else {
          stop();
          canvas.layer.replaceChildren();
          canvas.setContent(null);
          drawnKind = null;
        }
        return { ok: false, error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    fit: () => canvas.fit(true),
    onUserMoved: (cb) => canvas.onUserMoved(cb),
    destroy() {
      stop();
      canvas.destroy();
    },
  };
}

/** Builds the error message element: a sentence plus, for parse errors, the line with a caret under the problem. */
export function renderError(container: HTMLElement, error: Error, input: string): void {
  container.replaceChildren();
  const msg = document.createElement('p');
  if (error instanceof ParseError) {
    const before = input.slice(0, error.index);
    const line = before.split('\n').length;
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineEnd = input.indexOf('\n', error.index);
    const lineText = input.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    const col = error.index - lineStart;
    msg.textContent = `${error.message} (line ${line}, column ${col + 1}).`;
    const pre = document.createElement('pre');
    pre.textContent = `${lineText}\n${' '.repeat(col)}^`;
    container.append(msg, pre);
  } else {
    console.error(error);
    msg.textContent = `This input couldn't be drawn: ${error.message}`;
    container.append(msg);
  }
}
