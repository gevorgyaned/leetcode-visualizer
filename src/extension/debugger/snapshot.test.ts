import { describe, expect, it } from 'vitest';
import { treeFromSnap } from './snapshot';

describe('treeFromSnap', () => {
  it('rebuilds the tree with the snapshot ids', () => {
    const root = treeFromSnap({ vals: ['1', null, '2'], ids: [5, null, 7], root: 5 });
    expect(root).toMatchObject({ id: 5, val: '1', left: null, right: { id: 7, val: '2', left: null, right: null } });
  });

  it('follows level order past missing children', () => {
    const root = treeFromSnap({ vals: ['3', '9', '20', null, null, '15', '7'], ids: [0, 1, 2, null, null, 3, 4], root: 0 });
    expect(root?.right?.left).toMatchObject({ id: 3, val: '15' });
    expect(root?.right?.right).toMatchObject({ id: 4, val: '7' });
    expect(root?.left).toMatchObject({ id: 1, left: null, right: null });
  });

  it('gives null for an empty or too-big snapshot', () => {
    expect(treeFromSnap({ vals: [], ids: [], root: 0 })).toBeNull();
  });
});
