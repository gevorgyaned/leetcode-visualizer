export interface AppState {
  kind: 'tree' | 'graph';
  input: string;
  directed: boolean;
  format: 'auto' | 'edges' | 'adjacency';
}

export function encodeState(s: AppState): string {
  const p = new URLSearchParams({ kind: s.kind, input: s.input });
  if (s.kind === 'graph') {
    if (s.directed) p.set('directed', '1');
    if (s.format !== 'auto') p.set('format', s.format);
  }
  return p.toString();
}

export function decodeState(hash: string): AppState | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  const p = new URLSearchParams(raw);
  const format = p.get('format');
  return {
    kind: p.get('kind') === 'graph' ? 'graph' : 'tree',
    input: p.get('input') ?? '',
    directed: p.get('directed') === '1',
    format: format === 'edges' || format === 'adjacency' ? format : 'auto',
  };
}
