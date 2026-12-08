import { describe, expect, it } from 'vitest';
import { decodeState, encodeState, type AppState } from './urlState';

describe('url state', () => {
  it('round-trips state', () => {
    const s: AppState = { kind: 'graph', input: '[[0,1],\n[1,"#&x"]]', directed: true, format: 'adjacency' };
    expect(decodeState(encodeState(s))).toEqual(s);
  });

  it('round-trips through a leading #', () => {
    const s: AppState = { kind: 'tree', input: '[1,2,3]', directed: false, format: 'auto' };
    expect(decodeState('#' + encodeState(s))).toEqual(s);
  });

  it('returns null for an empty hash', () => {
    expect(decodeState('')).toBeNull();
    expect(decodeState('#')).toBeNull();
  });

  it('falls back to defaults for unknown values', () => {
    expect(decodeState('kind=weird&input=[1]')).toEqual({ kind: 'tree', input: '[1]', directed: false, format: 'auto' });
  });
});
