import { describe, expect, it } from 'vitest';
import type { Param } from './problem';
import { UnsupportedError, argType, buildArgs, formatResult } from './pyinput';
import { ParseError } from './types';

const p = (name: string, type: string): Param => ({ name, type, kind: null });

describe('argType', () => {
  it('maps LeetCode types', () => {
    expect(argType('TreeNode')).toBe('tree');
    expect(argType('ListNode')).toBe('list');
    expect(argType('TreeNode[]')).toBe('tree[]');
    expect(argType('list<TreeNode>')).toBe('tree[]');
    expect(argType('ListNode[]')).toBe('list[]');
    expect(argType('list<ListNode>')).toBe('list[]');
    for (const t of ['integer', 'long', 'double', 'boolean', 'string', 'character', 'integer[]', 'character[][]', 'list<string>']) {
      expect(argType(t)).toBe('scalar');
    }
    expect(argType('list<list<integer>>')).toBe('scalar');
  });

  it('rejects types it cannot build', () => {
    expect(argType('Node')).toBeNull();
    expect(argType('Node[]')).toBeNull();
    expect(argType('NestedInteger')).toBeNull();
  });
});

describe('buildArgs', () => {
  it('builds a tree and an integer', () => {
    expect(buildArgs(['[3,9,20,null,null,15,7]', '22'], [p('root', 'TreeNode'), p('targetSum', 'integer')])).toEqual([
      { type: 'tree', value: [3, 9, 20, null, null, 15, 7], text: '[3,9,20,null,null,15,7]' },
      { type: 'scalar', value: 22, text: '22' },
    ]);
  });

  it('builds a list of linked lists', () => {
    expect(buildArgs(['[[1,4,5],[1,3,4]]'], [p('lists', 'ListNode[]')])).toEqual([
      { type: 'list[]', value: [[1, 4, 5], [1, 3, 4]], text: '[[1,4,5],[1,3,4]]' },
    ]);
  });

  it('keeps strings and booleans', () => {
    const args = buildArgs(['"abc"', 'true'], [p('s', 'string'), p('flag', 'boolean')]);
    expect(args.map((a) => a.value)).toEqual(['abc', true]);
  });

  it('keeps the exact text of numbers too big for JavaScript', () => {
    expect(buildArgs(['9007199254740993'], [p('n', 'long')])[0].text).toBe('9007199254740993');
  });

  it('trims surrounding whitespace', () => {
    expect(buildArgs(['  [1,2]\n'], [p('nums', 'integer[]')])[0]).toEqual({ type: 'scalar', value: [1, 2], text: '[1,2]' });
  });

  it('refuses unsupported types', () => {
    expect(() => buildArgs(['[[2,4],[1,3]]'], [p('node', 'Node')])).toThrow(UnsupportedError);
  });

  it('reports bad input as a ParseError', () => {
    expect(() => buildArgs(['[1,'], [p('nums', 'integer[]')])).toThrow(ParseError);
  });

  it('reports a count mismatch as a ParseError', () => {
    expect(() => buildArgs(['[1]'], [p('a', 'integer[]'), p('b', 'integer')])).toThrow(ParseError);
  });
});

describe('formatResult', () => {
  it('formats like LeetCode', () => {
    expect(formatResult(2, 'double')).toBe('2.00000');
    expect(formatResult(0.5, 'double')).toBe('0.50000');
    expect(formatResult([1, 2, null, 3, null, null], 'TreeNode')).toBe('[1,2,null,3]');
    expect(formatResult([1, 2, 3], 'ListNode')).toBe('[1,2,3]');
    expect(formatResult(null, 'TreeNode')).toBe('[]');
    expect(formatResult(true, 'boolean')).toBe('true');
    expect(formatResult([[1, 2], [3]], 'list<list<integer>>')).toBe('[[1,2],[3]]');
    expect(formatResult('ab', 'string')).toBe('"ab"');
    expect(formatResult([1.5, 2], 'double[]')).toBe('[1.50000,2.00000]');
  });
});
