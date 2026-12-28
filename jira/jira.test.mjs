// Runs the Jira automation against a small fake Jira. Usage: node --test jira/jira.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { client, findKeys, keysFromEvent, seed, sync } from './jira.mjs';

const backlog = JSON.parse(await readFile(new URL('./backlog.json', import.meta.url), 'utf8'));
const CATEGORY = { 'To Do': 'new', 'In Progress': 'indeterminate', Done: 'done' };

async function fakeJira(t) {
  const issues = new Map(), sprints = [];
  const addIssue = (fields, status = 'To Do') => { const key = `BID-${issues.size + 1}`; issues.set(key, { key, fields, status, comments: [] }); return key; };
  const status = name => ({ name, statusCategory: { key: CATEGORY[name] } });
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw && JSON.parse(raw), path = req.url.split('?')[0];
    const reply = (code, json) => { res.writeHead(code); res.end(json && JSON.stringify(json)); };
    const m = path.match(/^\/rest\/api\/3\/issue\/([^/]+)(?:\/(\w+))?$/), issue = m && issues.get(m[1]);
    if (req.headers.authorization !== `Basic ${Buffer.from('me@x.test:tok').toString('base64')}`) return reply(401);
    if (path === '/rest/api/3/issue') return reply(201, { key: addIssue(body.fields) });
    if (path === '/rest/api/3/search/jql') { // two per page, to exercise paging
      const from = Number(body.nextPageToken ?? 0), all = [...issues.values()];
      return reply(200, { issues: all.slice(from, from + 2), ...(from + 2 < all.length && { nextPageToken: String(from + 2) }) });
    }
    if (path === '/rest/agile/1.0/board') return reply(200, { values: [{ id: 1 }, { id: 2 }] });
    if (path === '/rest/agile/1.0/board/1/sprint') return reply(400, { errorMessages: ['The board does not support sprints'] });
    if (path === '/rest/agile/1.0/board/2/sprint') return reply(200, { values: sprints });
    if (path === '/rest/agile/1.0/sprint') { const s = { id: sprints.length + 1, state: 'future', issues: [], ...body }; sprints.push(s); return reply(201, s); }
    const sp = path.match(/^\/rest\/agile\/1\.0\/sprint\/(\d+)\/issue$/);
    if (sp) { sprints[sp[1] - 1].issues.push(...body.issues); return reply(204); }
    if (!issue) return reply(404, { errorMessages: ['Issue does not exist'] });
    if (m[2] === 'comment') { issue.comments.push(body.body.content[0].content[0].text); return reply(201, {}); }
    if (m[2] === 'transitions' && req.method === 'GET') return reply(200, { transitions: Object.keys(CATEGORY).map(n => ({ id: n, to: status(n) })) });
    if (m[2] === 'transitions') { issue.status = body.transition.id; return reply(204); }
    return reply(200, { fields: { status: status(issue.status) } });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const jira = client({ JIRA_BASE_URL: `http://127.0.0.1:${server.address().port}/`, JIRA_EMAIL: 'me@x.test', JIRA_API_TOKEN: 'tok' });
  return { jira, issues, sprints, addIssue };
}
const push = (...messages) => ({ after: 'abcdef1234', commits: messages.map(message => ({ message })) });
const pull = (title, ref = 'topic') => ({ pull_request: { title, html_url: 'https://gh.test/1', head: { ref, sha: 'abcdef1234' } } });

test('finds only this project\'s keys, once each', () => {
  assert.deepEqual(findKeys('BID', 'bid-12 and BID-12, BID-3', 'feature/BID-7-x', 'ABID-9 BID-0 XY-1', undefined), ['BID-12', 'BID-3', 'BID-7']);
  assert.deepEqual(keysFromEvent('BID', pull('No key', 'BID-4-fix')), ['BID-4']);
  assert.deepEqual(keysFromEvent('BID', push('Merge pull request #1 from me/BID-5-x', 'tidy')), ['BID-5']);
});

test('an item follows its change: PR opened, then pipeline passed', async t => {
  const { jira, issues, addIssue } = await fakeJira(t);
  const key = addIssue({});
  assert.ok(await sync(jira, 'BID', 'pr', pull('BID-1 Add thing'), 'run'));
  assert.equal(issues.get(key).status, 'In Progress');
  await sync(jira, 'BID', 'pr', pull('BID-1 Add thing'), 'run'); // a later push to the same PR adds no second comment
  assert.ok(await sync(jira, 'BID', 'passed', push('BID-1 Add thing'), 'run'));
  assert.equal(issues.get(key).status, 'Done');
  assert.equal(issues.get(key).comments.length, 2);
});

test('a failed pipeline comments but does not move; a reopened PR never moves an item backwards', async t => {
  const { jira, issues, addIssue } = await fakeJira(t);
  addIssue({}, 'In Progress'); addIssue({}, 'Done');
  await sync(jira, 'BID', 'failed', push('BID-1'), 'run');
  assert.equal(issues.get('BID-1').status, 'In Progress');
  assert.match(issues.get('BID-1').comments[0], /FAILED/);
  await sync(jira, 'BID', 'pr', pull('BID-2 again'), 'run');
  assert.equal(issues.get('BID-2').status, 'Done');
});

test('an unknown key is reported without blocking the others', async t => {
  const { jira, issues, addIssue } = await fakeJira(t);
  addIssue({});
  assert.equal(await sync(jira, 'BID', 'passed', push('BID-99 BID-1'), 'run'), false);
  assert.equal(issues.get('BID-1').status, 'Done');
});

test('seed creates the backlog once, and a second run changes nothing', async t => {
  const { jira, issues, sprints } = await fakeJira(t);
  const stories = backlog.epics.flatMap(e => e.stories);
  await seed(jira, 'BID', backlog);
  const snapshot = JSON.stringify([[...issues], sprints]);
  assert.equal(issues.size, backlog.epics.length + stories.length);
  assert.equal([...issues.values()].filter(i => i.status === 'Done').length, stories.filter(s => s.evidence).length);
  assert.deepEqual(sprints.map(s => s.issues.length), backlog.sprints.map(s => stories.filter(x => x.sprint === s.id).length));
  assert.ok([...issues.values()].every(i => i.fields.issuetype.name === 'Epic' || issues.get(i.fields.parent.key).fields.issuetype.name === 'Epic'));
  await seed(jira, 'BID', backlog);
  assert.equal(JSON.stringify([[...issues], sprints]), snapshot);
});

test('backlog is well formed', () => {
  const ids = backlog.epics.flatMap(e => [e.id, ...e.stories.map(s => s.id)]);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of backlog.epics.flatMap(e => e.stories)) {
    assert.ok(!(s.evidence && s.sprint), `${s.id}: finished work must not be placed in a sprint`);
    assert.ok(!s.sprint || backlog.sprints.some(x => x.id === s.sprint), `${s.id}: unknown sprint`);
  }
  for (const s of backlog.sprints) assert.ok(s.name.length <= 30, `${s.name}: Jira allows 30 characters`);
});
