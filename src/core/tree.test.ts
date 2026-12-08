import { describe, expect, it } from 'vitest';
import { parseTree, layoutTree } from './tree';
import { ParseError } from './types';

describe('parseTree', () => {
  it('builds a tree from level order', () => {
    const root = parseTree('[1,2,3,null,4]')!;
    expect(root.val).toBe('1');
    expect(root.left!.val).toBe('2');
    expect(root.right!.val).toBe('3');
    expect(root.left!.left).toBeNull();
    expect(root.left!.right!.val).toBe('4');
  });

  it('returns null for empty input', () => {
    expect(parseTree('[]')).toBeNull();
    expect(parseTree('  ')).toBeNull();
    expect(parseTree('[null,1]')).toBeNull();
  });

  it('ignores trailing nulls', () => {
    const root = parseTree('[1,null,2,null,null]')!;
    expect(root.left).toBeNull();
    expect(root.right!.val).toBe('2');
    expect(root.right!.left).toBeNull();
    expect(root.right!.right).toBeNull();
  });

  it('tolerates whitespace and newlines', () => {
    const root = parseTree('[1,\n 2 ]')!;
    expect(root.left!.val).toBe('2');
  });

  it('accepts string values', () => {
    expect(parseTree('["a","b"]')!.left!.val).toBe('b');
  });

  it('reports the error position', () => {
    try {
      parseTree('[1,2,');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ParseError);
      expect((e as ParseError).index).toBe(5);
    }
  });

  it('turns bad string escapes into a ParseError', () => {
    expect(() => parseTree('["a\\q"]')).toThrow(ParseError);
    expect(() => parseTree('["a\tb"]')).toThrow(ParseError);
  });

  it('rejects non-array input', () => {
    expect(() => parseTree('5')).toThrow(ParseError);
    expect(() => parseTree('[1,[2]]')).toThrow(ParseError);
  });
});

describe('layoutTree', () => {
  it('places children below and on either side', () => {
    const { nodes, edges } = layoutTree(parseTree('[1,2,3]'));
    const byVal = Object.fromEntries(nodes.map((n) => [n.val, n]));
    expect(byVal['2'].x).toBeLessThan(byVal['1'].x);
    expect(byVal['1'].x).toBeLessThan(byVal['3'].x);
    expect(byVal['2'].y).toBe(byVal['3'].y);
    expect(byVal['2'].y).toBeGreaterThan(byVal['1'].y);
    expect(edges).toHaveLength(2);
  });

  it('lays out a 10^4-node skewed tree without overflowing the stack', () => {
    const vals = ['1'];
    for (let i = 2; i <= 10000; i++) vals.push('null', String(i));
    const { nodes, height } = layoutTree(parseTree(`[${vals.join(',')}]`));
    expect(nodes).toHaveLength(10000);
    expect(height).toBe(10000);
  });

  it('handles an empty tree', () => {
    expect(layoutTree(null)).toEqual({ nodes: [], edges: [], width: 0, height: 0 });
  });
});
