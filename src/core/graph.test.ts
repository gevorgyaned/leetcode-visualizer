import { describe, expect, it } from 'vitest';
import { parseGraph } from './graph';
import { ParseError } from './types';

describe('parseGraph', () => {
  it('detects an edge list', () => {
    const g = parseGraph('[[0,1],[1,2]]', false);
    expect(g.format).toBe('edges');
    expect(g.nodes).toEqual(['0', '1', '2']);
    expect(g.edges).toEqual([
      { from: '0', to: '1' },
      { from: '1', to: '2' },
    ]);
  });

  it('reads edge weights', () => {
    const g = parseGraph('[[0,1,5]]', true);
    expect(g.edges).toEqual([{ from: '0', to: '1', weight: '5' }]);
  });

  it('detects an adjacency list and merges undirected pairs', () => {
    const g = parseGraph('[[1,2],[0],[0]]', false);
    expect(g.format).toBe('adjacency');
    expect(g.nodes).toEqual(['0', '1', '2']);
    expect(g.edges).toHaveLength(2);
  });

  it('keeps every adjacency entry when directed', () => {
    expect(parseGraph('[[1,2],[0],[0]]', true).edges).toHaveLength(4);
  });

  it('includes nodes with no neighbours in adjacency lists', () => {
    const g = parseGraph('[[],[0]]', false, 'adjacency');
    expect(g.nodes).toEqual(['0', '1']);
    expect(g.edges).toEqual([{ from: '1', to: '0' }]);
  });

  it('detects a symmetric adjacency list whose rows all have two entries', () => {
    const g = parseGraph('[[1,3],[0,2],[1,3],[0,2]]', false);
    expect(g.format).toBe('adjacency');
    expect(g.edges).toHaveLength(4);
  });

  it('still reads an asymmetric two-column list as edges', () => {
    expect(parseGraph('[[0,1],[1,2],[2,0]]', false).format).toBe('edges');
  });

  it('reads 1-indexed adjacency lists (Clone Graph)', () => {
    const g = parseGraph('[[2,4],[1,3],[2,4],[1,3]]', false);
    expect(g.format).toBe('adjacency');
    expect(g.nodes).toEqual(['1', '2', '3', '4']);
    expect(g.edges).toHaveLength(4);
  });

  it('honours a forced format', () => {
    const g = parseGraph('[[1,2],[0,2],[0,1]]', false, 'adjacency');
    expect(g.format).toBe('adjacency');
    expect(g.edges).toHaveLength(3);
  });

  it('keeps self-loops and drops duplicate undirected edges', () => {
    expect(parseGraph('[[0,0],[0,1],[0,1]]', false).edges).toHaveLength(2);
    expect(parseGraph('[[0,0],[0,1],[0,1]]', true).edges).toHaveLength(3);
  });

  it('handles empty input', () => {
    expect(parseGraph('[]', false).nodes).toEqual([]);
    expect(parseGraph('', false).nodes).toEqual([]);
  });

  it('rejects a flat array', () => {
    expect(() => parseGraph('[1,2]', false)).toThrow(ParseError);
  });

  it('rejects malformed edges when edges format is forced', () => {
    expect(() => parseGraph('[[0]]', false, 'edges')).toThrow(ParseError);
  });

  it('detects an adjacency matrix and ignores the diagonal', () => {
    const g = parseGraph('[[1,1,0],[1,1,0],[0,0,1]]', false);
    expect(g.format).toBe('matrix');
    expect(g.nodes).toEqual(['0', '1', '2']);
    expect(g.edges).toEqual([{ from: '0', to: '1' }]);
  });

  it('reads a 2x2 list of 0s and 1s as edges (Course Schedule: [[1,0],[0,1]] is a cycle)', () => {
    const g = parseGraph('[[1,0],[0,1]]', true);
    expect(g.format).toBe('edges');
    expect(g.edges).toHaveLength(2);
  });

  it('keeps both directions of a matrix when directed', () => {
    expect(parseGraph('[[0,1],[1,0]]', true, 'matrix').edges).toHaveLength(2);
  });

  it('rejects a ragged matrix when the format is forced', () => {
    expect(() => parseGraph('[[0,1],[1]]', false, 'matrix')).toThrow(ParseError);
  });

  it('still reads non-square 0/1 rows as an edge list', () => {
    expect(parseGraph('[[0,1],[1,0],[0,1]]', false).format).toBe('edges');
  });
});
