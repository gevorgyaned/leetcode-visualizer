# Runs a LeetCode Python 3 solution once under sys.settrace and records every step.
# Loaded into Pyodide by the debugger's worker (and by runner.test.ts under Node).
# Entry point: run(code, method, args_json, max_steps, max_seconds) -> JSON text of a Recording
# (see recording.ts for the format).

import collections
import json
import reprlib
import sys
import time
import traceback

SOLUTION = "<solution>"
MAX_STACK = 30
MAX_TREE = 300
MAX_LIST_ITEMS = 50
MAX_REPR = 200

PRELUDE = """
from typing import *
import collections, heapq, math, bisect, functools, itertools, string, re
from collections import *
from heapq import *
from functools import *
from itertools import *
from bisect import *
from math import *

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next
"""


class Stopped(BaseException):
    """Raised by the tracer at the step or time limit. A BaseException, so `except Exception` in the
    user's code doesn't swallow it."""


_repr = reprlib.Repr()
_repr.maxstring = MAX_REPR
_repr.maxother = MAX_REPR
_repr.maxlist = _repr.maxtuple = _repr.maxdeque = _repr.maxarray = 40
_repr.maxdict = _repr.maxset = _repr.maxfrozenset = 20
_repr.maxlevel = 3


def _short_repr(v):
    try:
        text = _repr.repr(v)
    except Exception:
        text = "<unrepresentable %s>" % type(v).__name__
    return text if len(text) <= MAX_REPR else text[:MAX_REPR] + "…"


# LeetCode's node classes may also be redefined by the user, so recognise them by shape.
def _is_tree(v):
    return hasattr(v, "val") and hasattr(v, "left") and hasattr(v, "right") and not isinstance(v, type)


def _is_list(v):
    return hasattr(v, "val") and hasattr(v, "next") and not isinstance(v, type)


def _build_tree(TreeNode, vals):
    if not vals or vals[0] is None:
        return None
    root = TreeNode(vals[0])
    queue = [root]
    i, head = 1, 0
    while i < len(vals) and head < len(queue):
        node = queue[head]
        head += 1
        if i < len(vals) and vals[i] is not None:
            node.left = TreeNode(vals[i])
            queue.append(node.left)
        i += 1
        if i < len(vals) and vals[i] is not None:
            node.right = TreeNode(vals[i])
            queue.append(node.right)
        i += 1
    return root


def _build_list(ListNode, vals):
    head = None
    for v in reversed(vals or []):
        head = ListNode(v, head)
    return head


def _tree_level_order(root, limit=None):
    """LeetCode level order: (nodes, vals) with None for missing children, trailing Nones trimmed.
    Returns None past `limit` nodes. A node seen twice (a cycle) is not followed again."""
    if root is None:
        return [], []
    nodes, out, seen, queue, head = [], [], set(), [root], 0
    while head < len(queue):
        node = queue[head]
        head += 1
        out.append(node)
        if node is None:
            continue
        if id(node) in seen:
            out[-1] = None
            continue
        seen.add(id(node))
        nodes.append(node)
        if limit is not None and len(nodes) > limit:
            return None
        queue.append(getattr(node, "left", None))
        queue.append(getattr(node, "right", None))
    while out and out[-1] is None:
        out.pop()
    return nodes, out


def _to_json(v, depth=0):
    """A returned value as plain JSON, in LeetCode's notation."""
    if depth > 50:
        return _short_repr(v)
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        return v if v == v and v not in (float("inf"), float("-inf")) else repr(v)
    if _is_tree(v):
        _, order = _tree_level_order(v)
        return [None if n is None else _to_json(n.val, depth + 1) for n in order]
    if _is_list(v):
        out, seen = [], set()
        while v is not None and id(v) not in seen and len(out) < 10000:
            seen.add(id(v))
            out.append(_to_json(v.val, depth + 1))
            v = v.next
        return out
    if isinstance(v, (list, tuple, collections.deque)):
        return [_to_json(x, depth + 1) for x in v]
    if isinstance(v, (set, frozenset)):
        try:
            return [_to_json(x, depth + 1) for x in sorted(v)]
        except TypeError:
            return [_to_json(x, depth + 1) for x in v]
    if isinstance(v, dict):
        return {str(k): _to_json(x, depth + 1) for k, x in v.items()}
    return _short_repr(v)


class _Recorder:
    def __init__(self, roots, max_steps, max_seconds):
        self.roots = roots  # the top-level TreeNode arguments
        self.max_steps = max_steps
        self.deadline = time.monotonic() + max_seconds
        self.steps, self.frames, self.snaps = [], [], []
        self.stack = []  # [(frame, index into self.frames)]
        self.unwinding = set()  # ids of frames an exception is passing through
        self.stopped = None
        self.node_ids = {}  # id(obj) -> small id
        self.keep = []  # keeps numbered objects alive, so id() values aren't reused
        self.last_snap = {}  # root small id -> index of its latest snapshot
        self.walks = None  # per-step cache: root small id -> (snap index, set of node small ids) or None

    # ---- values ----

    def nid(self, obj):
        k = id(obj)
        if k not in self.node_ids:
            self.node_ids[k] = len(self.node_ids)
            self.keep.append(obj)
        return self.node_ids[k]

    def walk(self, root):
        """Snapshot of the tree under `root` for this step: (snap index, node id set), or None if too big."""
        key = self.nid(root)
        if key in self.walks:
            return self.walks[key]
        res = _tree_level_order(root, MAX_TREE)
        if res is None:
            self.walks[key] = None
            return None
        _, order = res
        vals = [None if n is None else str(n.val) for n in order]
        ids = [None if n is None else self.nid(n) for n in order]
        last = self.last_snap.get(key)
        if last is not None and self.snaps[last]["vals"] == vals and self.snaps[last]["ids"] == ids:
            snap = last
        else:
            snap = len(self.snaps)
            self.snaps.append({"vals": vals, "ids": ids, "root": key})
            self.last_snap[key] = snap
        found = (snap, set(i for i in ids if i is not None))
        self.walks[key] = found
        return found

    def value(self, v):
        try:
            if _is_tree(v):
                me = self.nid(v)
                for root in self.roots:
                    w = self.walk(root)
                    if w is not None and me in w[1]:
                        return {"kind": "tree", "snap": w[0], "node": me}
                w = self.walk(v)
                if w is not None:
                    return {"kind": "tree", "snap": w[0], "node": me}
            elif _is_list(v):
                items, seen, node = [], set(), v
                while node is not None and id(node) not in seen and len(items) < MAX_LIST_ITEMS:
                    seen.add(id(node))
                    items.append(_short_repr(node.val))
                    node = node.next
                return {"kind": "list", "items": items, "more": node is not None}
        except Exception:
            pass
        return {"kind": "repr", "text": _short_repr(v)}

    def variables(self, names_values):
        return {k: self.value(v) for k, v in names_values if k != "self"}

    # ---- tracing ----

    def trace(self, frame, event, arg):
        if frame.f_code.co_filename != SOLUTION:
            return None
        self.on_event(frame, event)
        return self.trace_local

    def trace_local(self, frame, event, arg):
        self.on_event(frame, event)
        return self.trace_local

    def on_event(self, frame, event):
        if event not in ("call", "line", "return", "exception"):
            return
        self.walks = {}
        if event == "call":
            code = frame.f_code
            nargs = code.co_argcount + code.co_kwonlyargcount
            f_locals = frame.f_locals
            names = [n for n in code.co_varnames[:nargs] if n in f_locals]
            self.frames.append({"fn": code.co_name, "args": self.variables((n, f_locals[n]) for n in names)})
            self.stack.append((frame, len(self.frames) - 1))
        elif event == "line":
            self.unwinding.discard(id(frame))
        elif event == "exception":
            self.unwinding.add(id(frame))

        # A return while an exception passes through is the unwinding, not a real return: skip it.
        if not (event == "return" and id(frame) in self.unwinding):
            stack = self.stack[-MAX_STACK:]
            self.steps.append(
                {
                    "line": frame.f_lineno,
                    "event": event,
                    "depth": len(self.stack),
                    "stack": [[i, f.f_lineno] for f, i in stack],
                    "locals": self.variables(list(frame.f_locals.items())),
                }
            )

        if event == "return":
            self.unwinding.discard(id(frame))
            if self.stack and self.stack[-1][0] is frame:
                self.stack.pop()

        if len(self.steps) >= self.max_steps:
            self.stopped = "steps"
            raise Stopped()
        if time.monotonic() > self.deadline:
            self.stopped = "time"
            raise Stopped()


def _error_line(exc):
    if isinstance(exc, SyntaxError) and exc.filename == SOLUTION:
        return exc.lineno
    line = None
    for fs in traceback.extract_tb(exc.__traceback__):
        if fs.filename == SOLUTION:
            line = fs.lineno
    return line


def _exception(exc):
    # A SyntaxError's str() repeats the file and line; its msg is the sentence alone.
    message = exc.msg if isinstance(exc, SyntaxError) and exc.msg else str(exc)
    return {"kind": "exception", "type": type(exc).__name__, "message": message, "line": _error_line(exc)}


def run(code, method, args_json, max_steps, max_seconds):
    ns = {"__name__": "__solution__"}
    exec(compile(PRELUDE, "<prelude>", "exec"), ns)
    TreeNode, ListNode = ns["TreeNode"], ns["ListNode"]

    args, roots = [], []
    for a in json.loads(args_json):
        value = json.loads(a["text"])
        t = a["type"]
        if t == "tree":
            value = _build_tree(TreeNode, value)
            roots.append(value)
        elif t == "tree[]":
            value = [_build_tree(TreeNode, v) for v in value]
            roots.extend(value)
        elif t == "list":
            value = _build_list(ListNode, value)
        elif t == "list[]":
            value = [_build_list(ListNode, v) for v in value]
        args.append(value)

    rec = _Recorder([r for r in roots if r is not None], int(max_steps), float(max_seconds))
    outcome = None
    try:
        exec(compile(code, SOLUTION, "exec"), ns)
        if not isinstance(ns.get("Solution"), type):
            raise NameError("No class Solution found in your code")
        fn = getattr(ns["Solution"](), method)
    except BaseException as e:
        outcome = _exception(e)

    if outcome is None:
        sys.settrace(rec.trace)
        try:
            result = fn(*args)
        except Stopped as e:
            outcome = {"kind": "exception", "type": "Stopped", "message": "", "line": rec.steps[-1]["line"] if rec.steps else None}
        except BaseException as e:
            outcome = _exception(e)
        else:
            outcome = {"kind": "return", "json": _to_json(result)}
            if result is None and args:
                outcome["mutated"] = _to_json(args[0])
        finally:
            sys.settrace(None)

    return json.dumps(
        {"steps": rec.steps, "frames": rec.frames, "snaps": rec.snaps, "outcome": outcome, "stopped": rec.stopped},
        separators=(",", ":"),
    )
