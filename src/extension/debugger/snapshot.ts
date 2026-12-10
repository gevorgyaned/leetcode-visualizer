import type { TreeNode } from '../../core/tree';
import type { TreeSnap } from './recording';

/** Rebuilds a recorded tree snapshot (LeetCode level order) as drawable nodes, keeping the recorded ids. */
export function treeFromSnap(snap: TreeSnap): TreeNode | null {
  const node = (i: number): TreeNode | null =>
    i < snap.vals.length && snap.vals[i] !== null ? { id: snap.ids[i] as number, val: snap.vals[i] as string, left: null, right: null } : null;
  const root = node(0);
  if (!root) return null;
  const queue = [root];
  let i = 1;
  for (let head = 0; head < queue.length && i < snap.vals.length; head++) {
    const parent = queue[head];
    parent.left = node(i++);
    if (parent.left) queue.push(parent.left);
    parent.right = node(i++);
    if (parent.right) queue.push(parent.right);
  }
  return root;
}
