import { describe, expect, it } from 'vitest';
import { extractCandidates, extractExampleCandidates, guessKind, mergeCandidates } from './candidates';

describe('extractCandidates', () => {
  it('finds a labelled tree in example text', () => {
    const c = extractCandidates('Input: root = [3,9,20,null,null,15,7]\nOutput: 3', 'example');
    expect(c).toEqual([{ name: 'root', input: '[3,9,20,null,null,15,7]', source: 'example', kind: 'tree' }]);
  });

  it('finds a labelled graph among other parameters', () => {
    const c = extractCandidates('n = 3, edges = [[0,1],[1,2]]', 'example');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ name: 'edges', input: '[[0,1],[1,2]]', kind: 'graph' });
  });

  it('reads a test-case editor in strict mode', () => {
    const c = extractCandidates('[1,2]\n[[0,1]]\n5', 'testcase', { strict: true });
    expect(c.map((x) => x.input)).toEqual(['[1,2]', '[[0,1]]']);
  });

  it('ignores code in strict mode', () => {
    expect(extractCandidates('dp = [0]*n\nreturn dp[n]', 'testcase', { strict: true })).toEqual([]);
  });

  it('uses the given name when the text has no label', () => {
    expect(extractCandidates('[1,2]', 'testcase', { strict: true, name: 'root' })[0].name).toBe('root');
  });

  it('is not fooled by brackets inside strings', () => {
    expect(extractCandidates('x = ["a]b",["c"]]', 'example')[0].input).toBe('["a]b",["c"]]');
  });

  it('skips unbalanced or invalid literals', () => {
    expect(extractCandidates('[1,2', 'example')).toEqual([]);
    expect(extractCandidates('nums[i]', 'example')).toEqual([]);
  });
});

describe('guessKind', () => {
  it('uses the name first, then the shape', () => {
    expect(guessKind('nums', '[1,2]')).toBe('tree');
    expect(guessKind(undefined, '[[1],[0]]')).toBe('graph');
    expect(guessKind('root', '[[1]]')).toBe('tree');
    expect(guessKind('prerequisites', '[]')).toBe('graph');
  });
});

describe('mergeCandidates', () => {
  it('dedupes ignoring whitespace, keeping the first', () => {
    const a = extractCandidates('[1, 2]', 'selection');
    const b = extractCandidates('root = [1,2]', 'example');
    expect(mergeCandidates([a, b])).toEqual(a);
  });
});

describe('extractExampleCandidates', () => {
  it('reads only Input: lines, so solution code is ignored', () => {
    const text = 'dp = [0] * (n + 1)\ngraph = [[] for _ in range(n)]\nInput: root = [1,2,3]\nOutput: [1,3]';
    expect(extractExampleCandidates(text).map((c) => c.input)).toEqual(['[1,2,3]']);
  });

  it('handles several parameters on the Input line', () => {
    const c = extractExampleCandidates('Input: n = 3, edges = [[0,1],[1,2]], start = [0]');
    expect(c.map((x) => x.name)).toEqual(['edges', 'start']);
  });
});
