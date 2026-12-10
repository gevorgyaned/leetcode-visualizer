// Local server that plays leetcode.com for the browser checks: fixture pages under /problems/…,
// a fake /graphql, and /content.js from the Chrome build (for checks that inject it themselves).
const http = require('http');
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..');
const fixture = (name) => path.join(repo, 'tests/fixtures', name);
const PAGES = {
  '/problems/path-sum/': fixture('problems/flexlayout.html'),
  '/problems/clone-graph/': fixture('problems/flexlayout.html'),
  '/problems/leetcode-like/': fixture('problems/leetcode-like.html'),
  '/problems/empty/': fixture('problems/empty.html'),
  '/problemset/': fixture('problemset.html'),
};
const QUESTIONS = {
  'clone-graph': {
    metaData: JSON.stringify({ name: 'cloneGraph', params: [{ name: 'node', type: 'Node' }], return: { type: 'Node' } }),
    exampleTestcaseList: ['[[2,4],[1,3],[2,4],[1,3]]'],
    topicTags: [{ slug: 'graph' }],
  },
  'path-sum': {
    metaData: JSON.stringify({ name: 'hasPathSum', params: [{ name: 'root', type: 'TreeNode' }, { name: 'targetSum', type: 'integer' }], return: { type: 'boolean' } }),
    exampleTestcaseList: ['[5,4,8,11,null,13,4,7,2,null,null,null,1]\n22', '[1,2,3]\n5'],
    topicTags: [{ slug: 'tree' }, { slug: 'binary-tree' }],
  },
};

const graphqlSlugs = [];
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/graphql') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const slug = JSON.parse(body).variables?.titleSlug;
      graphqlSlugs.push(slug);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: { question: QUESTIONS[slug] ?? null } }));
    });
    return;
  }
  if (req.url === '/content.js') {
    res.setHeader('content-type', 'text/javascript');
    return res.end(fs.readFileSync(path.join(repo, 'dist-extension/chrome/content.js')));
  }
  const file = PAGES[req.url];
  if (!file) return res.writeHead(404).end();
  res.setHeader('content-type', 'text/html');
  res.end(fs.readFileSync(file));
});

module.exports = { repo, fixture, PAGES, QUESTIONS, server, graphqlSlugs };
