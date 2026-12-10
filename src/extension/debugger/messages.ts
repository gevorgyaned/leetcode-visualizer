// Messages between the content script (debugTab.ts) and the debugger page in its iframe (page.ts).
import type { Param } from '../../core/problem';

export interface DebugCase {
  label: string;
  /** One value per parameter, in order, as LeetCode writes them. */
  values: string[];
}

/** Content script → page: what a run needs. `req` answers the page's request of that number (0: unasked). */
export interface PageContext {
  type: 'context';
  req: number;
  theme: 'light' | 'dark';
  code: string | null;
  codeError: 'no-editor' | 'timeout' | null;
  lang: string | null;
  problemLoaded: boolean;
  method: string | null;
  returnType: string | null;
  params: Param[];
  cases: DebugCase[];
  expected: string | null;
}

/** Page → content script: send a fresh context. */
export interface NeedContext {
  type: 'need-context';
  req: number;
}
