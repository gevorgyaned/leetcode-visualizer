// The recording runner.py produces: every step of one run of the user's solution.

/** Limits from the design: 10 000 recorded steps or 5 seconds of run time, whichever comes first. */
export const MAX_STEPS = 10_000;
export const MAX_SECONDS = 5;

/** A value as shown in the debugger. */
export type PyValue =
  /** `repr()`, capped at 200 characters. */
  | { kind: 'repr'; text: string }
  /** A `TreeNode`: node `node` (an id in `snaps[snap].ids`) of tree snapshot `snap`. */
  | { kind: 'tree'; snap: number; node: number }
  /** A `ListNode` chain: up to 50 values, `more` when it goes on (or loops). */
  | { kind: 'list'; items: string[]; more: boolean };

/** A function call: its name and the arguments it was called with (without `self`). */
export interface Frame {
  fn: string;
  args: Record<string, PyValue>;
}

export interface Step {
  line: number;
  event: 'call' | 'line' | 'return' | 'exception';
  /** Number of the solution's frames on the stack. */
  depth: number;
  /** Up to the 30 innermost frames, outermost first: `[index into Recording.frames, current line]`. */
  stack: [number, number][];
  /** Variables of the innermost frame. */
  locals: Record<string, PyValue>;
}

/** A tree at one moment, in LeetCode's level order; `ids[i]` is the node id of `vals[i]`. */
export interface TreeSnap {
  vals: (string | null)[];
  ids: (number | null)[];
  root: number;
}

export type Outcome =
  | { kind: 'return'; json: unknown; mutated?: unknown }
  | { kind: 'exception'; type: string; message: string; line: number | null };

export interface Recording {
  steps: Step[];
  frames: Frame[];
  snaps: TreeSnap[];
  outcome: Outcome;
  stopped: null | 'steps' | 'time';
}

/** Messages to and from the worker. `id` lets the page drop answers to runs it no longer wants. */
export type WorkerIn = { type: 'run'; id: number; code: string; method: string; args: unknown[] };
export type WorkerOut =
  | { type: 'loaded' }
  /** Sent when the worker begins a run (runs queue behind each other): the page's watchdog starts here. */
  | { type: 'started'; id: number }
  | { type: 'done'; id: number; recording: string }
  | { type: 'failed'; id: number; error: string };
