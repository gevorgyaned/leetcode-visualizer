import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RunArg } from '../../core/pyinput';
import type { PyValue, Recording, Step } from './recording';
import RUNNER from './runner.py?raw';

let runPy: (code: string, method: string, args: string, maxSteps: number, maxSeconds: number) => string;

beforeAll(async () => {
  const py = await loadPyodide();
  py.runPython(RUNNER);
  runPy = py.globals.get('run');
}, 60_000);

const arg = (type: RunArg['type'], text: string) => ({ type, value: JSON.parse(text), text });
const run = (code: string, method: string, args: ReturnType<typeof arg>[], maxSteps = 10_000, maxSeconds = 5): Recording =>
  JSON.parse(runPy(code, method, JSON.stringify(args), maxSteps, maxSeconds));

const TREE = '[3,9,20,null,null,15,7]';
const MAX_DEPTH = `class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
`;
const INVERT = `class Solution:
    def invertTree(self, root):
        if root:
            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)
        return root
`;

/** The value of `name` in the innermost frame's arguments at `step`. */
const argOf = (rec: Recording, step: Step, name: string): PyValue | undefined => {
  const [frame] = step.stack[step.stack.length - 1];
  return rec.frames[frame].args[name];
};
const treeVal = (rec: Recording, v: PyValue | undefined): string | null => {
  if (v?.kind !== 'tree') return null;
  const s = rec.snaps[v.snap];
  return s.vals[s.ids.indexOf(v.node)];
};

describe('runner', () => {
  it('records lines of a recursive tree solution', () => {
    const rec = run(MAX_DEPTH, 'maxDepth', [arg('tree', TREE)]);
    expect(rec.outcome).toEqual({ kind: 'return', json: 3 });
    expect(rec.stopped).toBeNull();
    expect(rec.steps.length).toBeGreaterThan(20);
    expect(rec.steps.some((s) => s.stack.length === 3 && s.depth === 3)).toBe(true);
    expect(rec.steps.every((s) => s.line === s.stack[s.stack.length - 1][1])).toBe(true);
  });

  it('the whole input tree is drawn with the current node', () => {
    const rec = run(MAX_DEPTH, 'maxDepth', [arg('tree', TREE)]);
    const step = rec.steps.find((s) => s.event === 'call' && treeVal(rec, argOf(rec, s, 'root')) === '20');
    expect(step).toBeDefined();
    const v = argOf(rec, step!, 'root') as Extract<PyValue, { kind: 'tree' }>;
    expect(rec.snaps[v.snap].vals).toEqual(['3', '9', '20', null, null, '15', '7']);
    expect(step!.locals.root).toEqual(v);
  });

  it('snapshots are shared until the tree changes', () => {
    expect(run(MAX_DEPTH, 'maxDepth', [arg('tree', TREE)]).snaps.length).toBe(1);
    const inv = run(INVERT, 'invertTree', [arg('tree', TREE)]);
    expect(inv.snaps.length).toBeGreaterThan(1);
    expect(inv.snaps[inv.snaps.length - 1].vals).toEqual(['3', '20', '9', '7', '15']);
    expect(inv.outcome).toEqual({ kind: 'return', json: [3, 20, 9, 7, 15] });
  });

  it('list values are shown as items', () => {
    const code = `class Solution:
    def reverseList(self, head):
        prev = None
        while head:
            head.next, prev, head = prev, head, head.next
        return prev
`;
    const rec = run(code, 'reverseList', [arg('list', '[1,2,3]')]);
    expect(rec.outcome).toEqual({ kind: 'return', json: [3, 2, 1] });
    expect(rec.steps.some((s) => s.locals.head?.kind === 'list')).toBe(true);
    const first = rec.steps[0].locals.head as Extract<PyValue, { kind: 'list' }>;
    expect(first).toEqual({ kind: 'list', items: ['1', '2', '3'], more: false });
  });

  it('syntax error is reported with its line', () => {
    const rec = run('class Solution:\n    def f(self):\n        return (', 'f', []);
    expect(rec.outcome).toMatchObject({ kind: 'exception', type: 'SyntaxError', line: 3 });
    expect((rec.outcome as { message: string }).message).toBe("'(' was never closed");
    expect(rec.steps).toEqual([]);
  });

  it('missing class Solution is reported readably', () => {
    const rec = run('def maxDepth(root):\n    return 0\n', 'maxDepth', [arg('tree', TREE)]);
    expect(rec.outcome).toEqual({ kind: 'exception', type: 'NameError', message: 'No class Solution found in your code', line: null });
  });

  it('missing method is reported', () => {
    const rec = run(MAX_DEPTH, 'minDepth', [arg('tree', TREE)]);
    expect(rec.outcome).toMatchObject({ kind: 'exception', type: 'AttributeError' });
  });

  it('a runtime error ends on its line', () => {
    const code = 'class Solution:\n    def f(self, nums):\n        x = 1\n        return nums[5]\n';
    const rec = run(code, 'f', [arg('scalar', '[1,2]')]);
    expect(rec.outcome).toMatchObject({ kind: 'exception', type: 'IndexError', line: 4 });
    expect(rec.steps[rec.steps.length - 1]).toMatchObject({ event: 'exception', line: 4 });
  });

  it('recursion error ends the run as an exception', () => {
    const code = 'class Solution:\n    def f(self, n):\n        return self.f(n)\n';
    const t = Date.now();
    const rec = run(code, 'f', [arg('scalar', '1')]);
    expect(Date.now() - t).toBeLessThan(10_000);
    expect(rec.outcome.kind).toBe('exception');
    expect(['RecursionError', 'Stopped']).toContain((rec.outcome as { type: string }).type);
    expect(rec.steps.every((s) => s.stack.length <= 30)).toBe(true);
  });

  it('infinite loop stops at the step limit', () => {
    const code = 'class Solution:\n    def f(self):\n        while True:\n            x = 1\n';
    const rec = run(code, 'f', []);
    expect(rec.stopped).toBe('steps');
    expect(rec.steps.length).toBe(10_000);
    expect(rec.outcome).toMatchObject({ kind: 'exception', type: 'Stopped' });
  });

  it('time limit stops a slow run', () => {
    const code = 'class Solution:\n    def f(self):\n        while True:\n            x = 1\n';
    const rec = run(code, 'f', [], 1_000_000_000, 0.5);
    expect(rec.stopped).toBe('time');
  });

  it("a user's except clause doesn't swallow the stop", () => {
    const code = 'class Solution:\n    def f(self):\n        while True:\n            try:\n                x = 1\n            except Exception:\n                pass\n';
    expect(run(code, 'f', [], 500).stopped).toBe('steps');
  });

  it('large locals are capped', () => {
    const code = 'class Solution:\n    def f(self):\n        a = list(range(10000))\n        s = "x" * 5000\n        return len(a)\n';
    const rec = run(code, 'f', []);
    const texts = rec.steps.flatMap((s) => Object.values(s.locals)).flatMap((v) => (v.kind === 'repr' ? [v.text] : []));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((t) => t.length <= 201)).toBe(true);
  });

  it('None return reports the mutated argument', () => {
    const code = 'class Solution:\n    def sortIt(self, nums):\n        nums.sort()\n';
    const rec = run(code, 'sortIt', [arg('scalar', '[3,1,2]')]);
    expect(rec.outcome).toEqual({ kind: 'return', json: null, mutated: [1, 2, 3] });
  });

  it('prelude names are available', () => {
    const code = `class Solution:
    def f(self, nums: List[int]) -> Optional[int]:
        q = deque(nums)
        h = []
        heappush(h, q.popleft())
        @cache
        def g(x):
            return x
        return g(h[0]) + floor(0.5) + len(Counter(nums)) + bisect_left(nums, 2)
`;
    const rec = run(code, 'f', [arg('scalar', '[1,2]')]);
    expect(rec.outcome).toEqual({ kind: 'return', json: 1 + 0 + 2 + 1 });
  });

  it('big integers stay exact', () => {
    const code = 'class Solution:\n    def f(self, n):\n        return n + 1\n';
    // 2^53 + 1, then + 1: JSON numbers above 2^53 can't be told apart in JavaScript, so compare the text.
    const raw = runPy(code, 'f', JSON.stringify([arg('scalar', '9007199254740993')]), 10_000, 5);
    expect(raw).toContain('9007199254740994');
  });

  it('each run starts from a fresh namespace', () => {
    run('X = 1\nclass Solution:\n    def f(self):\n        return X\n', 'f', []);
    const rec = run('class Solution:\n    def f(self):\n        return X\n', 'f', []);
    expect(rec.outcome).toMatchObject({ kind: 'exception', type: 'NameError' });
  });
});
