import { parseGraph } from '../core/graph';
import { parseTree } from '../core/tree';
import { ParseError } from '../core/types';
import { renderGraph } from './renderGraph';
import { renderTree } from './renderTree';

/** What to draw and how to read it. */
export interface AppState {
  kind: 'tree' | 'graph';
  input: string;
  directed: boolean;
  format: 'auto' | 'edges' | 'adjacency';
}

export type DrawResult =
  | { ok: true; empty: boolean; summary: string }
  | { ok: false; error: Error };

export interface Drawer {
  draw(state: AppState): DrawResult;
  destroy(): void;
}

/**
 * Draws app state into an SVG. On a parse error, the last good drawing of the same kind stays,
 * faded (class `stale`); a drawing of the other kind is cleared.
 */
export function createDrawer(svg: SVGSVGElement): Drawer {
  let stopSim = () => {};
  let drawnKind: AppState['kind'] | null = null;

  const stop = () => {
    stopSim();
    stopSim = () => {};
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
          renderTree(svg, root);
          empty = root === null;
        } else {
          const g = parseGraph(state.input, state.directed, state.format === 'auto' ? undefined : state.format);
          stop();
          stopSim = renderGraph(svg, g, state.directed);
          empty = g.nodes.length === 0;
          if (!empty) {
            const what = g.format === 'edges' ? 'an edge list' : 'an adjacency list';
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
          svg.replaceChildren();
          drawnKind = null;
        }
        return { ok: false, error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    destroy: stop,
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
