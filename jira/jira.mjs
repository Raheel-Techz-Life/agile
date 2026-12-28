// Connects BidShield's repository to a Jira Cloud project. No dependencies; needs Node 22+.
//
//   node jira/jira.mjs seed [--dry-run]     create the epics, stories and sprints in backlog.json (safe to re-run)
//   node jira/jira.mjs check-pr             fail unless the pull request names a work item, e.g. BID-12
//   node jira/jira.mjs sync <pr|passed|failed>   update the work items named by the current GitHub event
//
// Environment: JIRA_BASE_URL (https://you.atlassian.net), JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT_KEY (default BID).
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const SEED_LABEL = 'bidshield-seed';

/** Work item keys of this project found in the texts, in order, without repeats. */
export function findKeys(projectKey, ...texts) {
  const re = new RegExp(`(?<![A-Z0-9])${projectKey}-[1-9]\\d*(?!\\d)`, 'gi');
  return [...new Set(texts.flatMap(t => (t ?? '').match(re) ?? []).map(k => k.toUpperCase()))];
}

/** Keys the GitHub event refers to: PR title and branch, or the messages of the pushed commits. */
export function keysFromEvent(projectKey, event) {
  if (event.pull_request) return findKeys(projectKey, event.pull_request.title, event.pull_request.head.ref);
  return findKeys(projectKey, ...(event.commits ?? []).map(c => c.message));
}

const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content) => ({ type: 'doc', version: 1, content });

export function client(env = process.env) {
  const missing = ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'].filter(k => !env[k]);
  if (missing.length) throw new Error(`Missing ${missing.join(', ')}. See docs/DEVOPS.md.`);
  const auth = Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
  return async (method, path, body) => {
    const r = await fetch(env.JIRA_BASE_URL.replace(/\/+$/, '') + path, {
      method, signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Basic ${auth}`, accept: 'application/json', ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body)
    });
    const text = await r.text();
    if (!r.ok) throw Object.assign(new Error(`Jira ${method} ${path} -> ${r.status}: ${text.slice(0, 400)}`), { status: r.status });
    return text ? JSON.parse(text) : null;
  };
}

/** Moves an item forward to a status category ('indeterminate' = in progress, 'done'). Never moves it backwards. */
export async function moveTo(jira, key, category) {
  const rank = { new: 0, undefined: 0, indeterminate: 1, done: 2 };
  const { fields } = await jira('GET', `/rest/api/3/issue/${key}?fields=status`);
  if (rank[fields.status.statusCategory.key] >= rank[category]) return false;
  const { transitions } = await jira('GET', `/rest/api/3/issue/${key}/transitions`);
  const options = transitions.filter(t => t.to.statusCategory.key === category);
  const pick = options.find(t => /^(in progress|done)$/i.test(t.to.name)) ?? options[0];
  if (!pick) throw new Error(`${key} has no transition to "${category}" from "${fields.status.name}".`);
  await jira('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: pick.id } });
  return true;
}

export async function sync(jira, projectKey, outcome, event, runUrl) {
  const keys = keysFromEvent(projectKey, event);
  if (!keys.length) { console.log('No work item keys in this event; nothing to update.'); return true; }
  const sha = (event.after ?? event.pull_request?.head.sha ?? '').slice(0, 7);
  const pr = event.pull_request;
  const message = {
    pr: () => `Pull request opened: ${pr.title} ${pr.html_url}`,
    passed: () => `Commit ${sha} is on main and the pipeline passed. ${runUrl}`,
    failed: () => `Commit ${sha} is on main but the pipeline FAILED. ${runUrl}`
  }[outcome];
  if (!message) throw new Error(`Unknown outcome "${outcome}".`);
  let ok = true;
  for (const key of keys) {
    try {
      const moved = outcome === 'failed' ? false : await moveTo(jira, key, outcome === 'pr' ? 'indeterminate' : 'done');
      if (outcome === 'pr' && !moved) { console.log(`${key}: already in progress or done`); continue; } // runs on every PR update; comment once
      await jira('POST', `/rest/api/3/issue/${key}/comment`, { body: doc(paragraph(message())) });
      console.log(`${key}: commented${moved ? ' and moved' : ''}`);
    } catch (e) { ok = false; console.error(`${key}: ${e.message}`); } // one bad key must not hide the others
  }
  return ok;
}

export async function seed(jira, projectKey, backlog) {
  // What an earlier run already created, found by label so a re-run never duplicates.
  const existing = new Map();
  let nextPageToken;
  do {
    const page = await jira('POST', '/rest/api/3/search/jql', {
      jql: `project = "${projectKey}" AND labels = "${SEED_LABEL}"`, fields: ['labels'], maxResults: 100, ...(nextPageToken && { nextPageToken })
    });
    for (const i of page.issues) existing.set(i.fields.labels.find(l => l.startsWith('seed-')), i.key);
    nextPageToken = page.nextPageToken;
  } while (nextPageToken);

  const ensure = async (item, type, parent) => {
    const label = `seed-${item.id}`;
    if (existing.has(label)) { console.log(`= ${existing.get(label)}  ${item.summary}`); return existing.get(label); }
    const bullets = item.acceptance?.length && [paragraph('Acceptance criteria:'),
      { type: 'bulletList', content: item.acceptance.map(a => ({ type: 'listItem', content: [paragraph(a)] })) }];
    const { key } = await jira('POST', '/rest/api/3/issue', { fields: {
      project: { key: projectKey }, issuetype: { name: type }, summary: item.summary,
      description: doc(paragraph(item.description), ...(bullets || [])), labels: [SEED_LABEL, label], ...(parent && { parent: { key: parent } })
    } });
    console.log(`+ ${key}  ${item.summary}`);
    return key;
  };

  const bySprint = new Map();
  for (const epic of backlog.epics) {
    const epicKey = await ensure(epic, 'Epic');
    for (const story of epic.stories) {
      const key = await ensure(story, story.type ?? 'Story', epicKey);
      if (story.evidence) {
        // Work finished before Jira existed: recorded as done with its evidence, and kept out of sprints so reports stay honest.
        if (await moveTo(jira, key, 'done')) await jira('POST', `/rest/api/3/issue/${key}/comment`, { body: doc(paragraph(`Completed before this project was set up in Jira. Evidence: ${story.evidence}`)) });
      } else if (story.sprint) bySprint.set(story.sprint, [...(bySprint.get(story.sprint) ?? []), key]);
    }
  }

  const { values: boards } = await jira('GET', `/rest/agile/1.0/board?projectKeyOrId=${projectKey}`);
  let board, sprints;
  for (const b of boards) {
    try { sprints = (await jira('GET', `/rest/agile/1.0/board/${b.id}/sprint?maxResults=50`)).values; board = b; break; }
    catch (e) { if (e.status !== 400) throw e; } // 400: a Kanban board, which has no sprints
  }
  if (!board) throw new Error(`Work items were created, but ${projectKey} has no Scrum board. Enable sprints in the project's features and run seed again.`);
  for (const s of backlog.sprints) {
    const found = sprints.find(x => x.name === s.name);
    if (found && found.state !== 'future') { console.log(`= ${s.name} is ${found.state}; left alone`); continue; }
    const sprint = found ?? await jira('POST', '/rest/agile/1.0/sprint', { name: s.name, goal: s.goal, originBoardId: board.id });
    const issues = bySprint.get(s.id) ?? [];
    if (!found && issues.length) await jira('POST', `/rest/agile/1.0/sprint/${sprint.id}/issue`, { issues });
    console.log(`${found ? '=' : '+'} ${s.name}${found ? '' : `: ${issues.join(', ')}`}`);
  }
}

async function main([command, arg]) {
  const projectKey = (process.env.JIRA_PROJECT_KEY || 'BID').toUpperCase();
  const event = async () => JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (command === 'check-pr') {
    const keys = keysFromEvent(projectKey, await event());
    if (!keys.length) throw new Error(`Put a Jira key in the pull request title or branch name, e.g. "${projectKey}-12 Add bid history export".`);
    console.log(`Work items: ${keys.join(', ')}`);
  } else if (command === 'sync') {
    const { GITHUB_SERVER_URL: s, GITHUB_REPOSITORY: r, GITHUB_RUN_ID: id } = process.env;
    if (!await sync(client(), projectKey, arg, await event(), `${s}/${r}/actions/runs/${id}`)) process.exitCode = 1;
  } else if (command === 'seed') {
    const backlog = JSON.parse(await readFile(new URL('./backlog.json', import.meta.url), 'utf8'));
    if (arg === '--dry-run') {
      for (const e of backlog.epics) { console.log(`Epic   ${e.summary}`); for (const s of e.stories) console.log(`  ${s.evidence ? 'done    ' : s.sprint ?? 'backlog '} ${s.summary}`); }
    } else await seed(client(), projectKey, backlog);
  } else throw new Error('Usage: node jira/jira.mjs seed [--dry-run] | check-pr | sync <pr|passed|failed>');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
