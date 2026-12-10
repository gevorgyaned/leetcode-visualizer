import { describe, expect, it } from 'vitest';
import { candidatesFromValues, parseParams, parseSignature } from './problem';

const meta = (params: { name: string; type: string }[]) => JSON.stringify({ name: 'f', params, return: { type: 'void' } });

describe('parseParams', () => {
  it('maps LeetCode types to kinds', () => {
    const p = parseParams(
      meta([
        { name: 'root', type: 'TreeNode' },
        { name: 'targetSum', type: 'integer' },
        { name: 'nums', type: 'integer[]' },
      ]),
      [],
    );
    expect(p.map((x) => x.kind)).toEqual(['tree', null, null]);
  });

  it('treats Node as a graph only on graph problems (it is also used for N-ary trees and lists)', () => {
    expect(parseParams(meta([{ name: 'node', type: 'Node' }]), ['graph', 'depth-first-search'])[0].kind).toBe('graph');
    expect(parseParams(meta([{ name: 'root', type: 'Node' }]), ['tree', 'binary-tree'])[0].kind).toBeNull();
    expect(parseParams(meta([{ name: 'head', type: 'Node' }]), ['linked-list'])[0].kind).toBeNull();
  });

  it('treats integer[][] as a graph only with a graph tag or a graph-like name', () => {
    expect(parseParams(meta([{ name: 'x', type: 'integer[][]' }]), ['graph'])[0].kind).toBe('graph');
    expect(parseParams(meta([{ name: 'edges', type: 'integer[][]' }]), [])[0].kind).toBe('graph');
    expect(parseParams(meta([{ name: 'matrix', type: 'integer[][]' }]), ['array'])[0].kind).toBeNull();
  });

  it('returns [] for invalid metadata', () => {
    expect(parseParams('not json', [])).toEqual([]);
    expect(parseParams('{}', [])).toEqual([]);
  });
});

describe('candidatesFromValues', () => {
  const params = parseParams(meta([{ name: 'root', type: 'TreeNode' }, { name: 'targetSum', type: 'integer' }]), []);

  it('zips values with parameters and keeps only drawable ones', () => {
    expect(candidatesFromValues(['[5,4,8,null]', '22'], params, 'testcase')).toEqual([
      { name: 'root', input: '[5,4,8,null]', source: 'testcase', kind: 'tree' },
    ]);
  });

  it('uses the parameter kind over the shape', () => {
    const g = parseParams(meta([{ name: 'adjList', type: 'Node' }]), ['graph']);
    expect(candidatesFromValues(['[[2,4],[1,3],[2,4],[1,3]]'], g, 'example')[0].kind).toBe('graph');
  });

  it('falls back to heuristics when the counts differ', () => {
    const c = candidatesFromValues(['[[0,1]]'], params, 'testcase');
    expect(c).toEqual([{ input: '[[0,1]]', source: 'testcase', kind: 'graph' }]);
  });
});

describe('parseSignature', () => {
  it('reads the method name and return type', () => {
    const meta = JSON.stringify({ name: 'hasPathSum', params: [{ name: 'root', type: 'TreeNode' }], return: { type: 'boolean' } });
    expect(parseSignature(meta)).toEqual({ method: 'hasPathSum', returnType: 'boolean' });
  });

  it('gives nulls for class-design problems and bad JSON', () => {
    expect(parseSignature(JSON.stringify({ classname: 'LRUCache', methods: [] }))).toEqual({ method: null, returnType: null });
    expect(parseSignature('{')).toEqual({ method: null, returnType: null });
  });
});
