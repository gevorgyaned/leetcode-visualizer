import { formatResult } from '../../core/pyinput';
import type { Param } from '../../core/problem';
import type { Recording } from './recording';

export const STOPPED_STEPS = 'Stopped after 10,000 steps.';
export const STOPPED_TIME = 'Stopped after 5 seconds.';

/** The line under a finished run: what it returned (or raised, or why it stopped), and the expected output. */
export function outcomeText(rec: Recording, returnType: string | null, params: Param[], expected: string | null): string {
  if (rec.stopped === 'steps') return STOPPED_STEPS;
  if (rec.stopped === 'time') return STOPPED_TIME;
  const o = rec.outcome;
  if (o.kind === 'exception') return `${o.type}: ${o.message}${o.line ? ` (line ${o.line})` : ''}`;
  // Only "do not return anything" problems (return type void) show the changed first argument; a None
  // returned for a ListNode or TreeNode is a real answer: the empty list or tree.
  let text = `Returned ${formatResult(o.json, returnType ?? '')}`;
  if (returnType === 'void' && o.mutated !== undefined && params[0]) {
    text = `${params[0].name} became ${formatResult(o.mutated, params[0].type)}`;
  }
  if (expected !== null) text += ` · Expected ${expected}`;
  return text;
}
