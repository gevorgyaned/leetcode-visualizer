import { parseParams, type Param } from '../core/problem';

export interface Problem {
  params: Param[];
  /** One string per example test case, one argument per line. */
  examples: string[];
}

const QUERY = `query lcvQuestion($titleSlug: String!) {
  question(titleSlug: $titleSlug) { metaData exampleTestcaseList topicTags { slug } }
}`;

const cache = new Map<string, Promise<Problem | null>>();

export function slugFromPath(path: string): string | null {
  return /\/problems\/([^/]+)/.exec(path)?.[1] ?? null;
}

function csrfToken(): string {
  return /(?:^|;\s*)csrftoken=([^;]+)/.exec(document.cookie)?.[1] ?? '';
}

/** Fetches a problem's parameter types and examples from LeetCode's GraphQL API. Null on any failure. */
export function fetchProblem(slug: string): Promise<Problem | null> {
  let p = cache.get(slug);
  if (!p) {
    p = fetch('/graphql', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrftoken': csrfToken() },
      body: JSON.stringify({ query: QUERY, variables: { titleSlug: slug } }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const q = json?.data?.question;
        if (!q) return null;
        const tags = Array.isArray(q.topicTags) ? q.topicTags.map((t: { slug?: string }) => t?.slug ?? '') : [];
        return {
          params: parseParams(String(q.metaData ?? ''), tags),
          examples: Array.isArray(q.exampleTestcaseList) ? q.exampleTestcaseList.map(String) : [],
        };
      })
      .catch(() => null);
    cache.set(slug, p);
    // Don't cache failures forever: allow a retry on the next navigation.
    p.then((v) => v === null && cache.delete(slug));
  }
  return p;
}
