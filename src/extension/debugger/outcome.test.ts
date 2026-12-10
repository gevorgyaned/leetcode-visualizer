import { describe, expect, it } from 'vitest';
import type { Param } from '../../core/problem';
import { outcomeText } from './outcome';
import type { Recording } from './recording';

const rec = (outcome: Recording['outcome'], stopped: Recording['stopped'] = null): Recording => ({ steps: [], frames: [], snaps: [], outcome, stopped });
const head: Param[] = [{ name: 'head', type: 'ListNode', kind: null }, { name: 'val', type: 'integer', kind: null }];
const nums: Param[] = [{ name: 'nums', type: 'integer[]', kind: null }];

describe('outcomeText', () => {
  it('shows an empty list returned as None as []', () => {
    expect(outcomeText(rec({ kind: 'return', json: null, mutated: [7, 7, 7] }), 'ListNode', head, null)).toBe('Returned []');
  });

  it('shows the changed argument only for problems that return nothing', () => {
    expect(outcomeText(rec({ kind: 'return', json: null, mutated: [1, 2, 3] }), 'void', nums, null)).toBe('nums became [1,2,3]');
  });

  it('adds the expected output', () => {
    expect(outcomeText(rec({ kind: 'return', json: 3 }), 'integer', nums, '4')).toBe('Returned 3 · Expected 4');
  });

  it('shows exceptions with their line, and the stop reasons', () => {
    expect(outcomeText(rec({ kind: 'exception', type: 'IndexError', message: 'list index out of range', line: 4 }), 'integer', nums, null)).toBe(
      'IndexError: list index out of range (line 4)',
    );
    expect(outcomeText(rec({ kind: 'exception', type: 'Stopped', message: '', line: 3 }, 'steps'), 'integer', nums, null)).toBe('Stopped after 10,000 steps.');
    expect(outcomeText(rec({ kind: 'exception', type: 'Stopped', message: '', line: 3 }, 'time'), 'integer', nums, null)).toBe('Stopped after 5 seconds.');
  });
});
