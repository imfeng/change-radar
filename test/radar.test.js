import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadar } from '../src/radar.js';
import { DEFAULT_RULES, repoPath, scoreChange, validateRules } from '../src/rules.js';
import { CHANGE_PROPERTY, DEPLOY_PROPERTY, jiraClient } from '../src/jira.js';

const project = 'RADAR';
const version = '2026.12';
const route = (strings, ...values) => strings.reduce((output, part, index) => output + part + (values[index] ?? ''), '');
const done = { name: 'Done', statusCategory: { key: 'done' } };
const open = { name: 'To Do', statusCategory: { key: 'new' } };
const newer = '2026-01-03T12:00:00.000Z';
const older = '2026-01-01T12:00:00.000Z';

function issue(key, { change, receipt, status = open, labels = [], links = [], assignee = null } = {}) {
  return {
    id: key, key, fields: { summary: 'Work for ' + key, status, issuetype: { name: 'Task' }, assignee, labels, issuelinks: links },
    properties: { [CHANGE_PROPERTY]: change, [DEPLOY_PROPERTY]: receipt }
  };
}

function receipt(key, environment, state, deployedAt) {
  return issue(key, { receipt: { schema: 1, environment, state, deployedAt, source: 'https://ci.example.org/run/7?secret=discard' } });
}

function mockRadar({ issues = [], deploys = [], partial = false, versions = [{ name: version, id: '17' }], rules = DEFAULT_RULES } = {}) {
  const searches = [];
  const jira = jiraClient(async (path, options) => {
    if (path.endsWith('/versions')) return Response.json(versions);
    assert.equal(path, '/rest/api/3/search/jql');
    const request = JSON.parse(options.body);
    assert.equal(options.method, 'POST');
    assert.deepEqual(request.properties, [CHANGE_PROPERTY, DEPLOY_PROPERTY]);
    searches.push(request.jql);
    const isDeploy = request.jql.includes('AND labels = "change-radar-deploy"');
    return Response.json({
      issues: isDeploy ? deploys : issues,
      nextPageToken: partial ? 'partial-token' : undefined,
      isLast: !partial
    });
  }, route);
  return { radar: createRadar(jira, async () => rules), searches };
}

test('risk scores combine path, no-test, no-link and size evidence', () => {
  const risk = scoreChange({ paths: ['db/migrations/new.sql'], pathsComplete: true, issueKeys: [], lines: 400 }, DEFAULT_RULES);
  assert.equal(risk.score, 9);
  assert.deepEqual(risk.signals.map(signal => signal.code), ['risk-path', 'no-test-files', 'no-linked-issue', 'large-diff']);
  assert.deepEqual(risk.unknown, []);
  assert.equal(scoreChange({ paths: ['src/util.spec.ts'], pathsComplete: true, issueKeys: ['RADAR-1'], lines: 399 }, DEFAULT_RULES).score, 0);
});

test('missing evidence never becomes a negative test/link finding', () => {
  assert.equal(scoreChange(null, DEFAULT_RULES).unknown.length, 3);
  const risk = scoreChange({ paths: ['src/example.ts'], pathsComplete: false, lines: 0 }, DEFAULT_RULES);
  assert.equal(risk.score, 0);
  assert.deepEqual(risk.unknown, ['Complete changed-file list', 'Linked issues']);
});

test('admin rule validation normalizes lines and rejects unsafe or malformed limits', () => {
  const rules = validateRules({ patterns: ' **/checkout/** \n\n**/checkout/**', testPatterns: '*.test.*', largeDiffLines: '100' });
  assert.deepEqual(rules, { patterns: ['**/checkout/**'], testPatterns: ['*.test.*'], largeDiffLines: 100 });
  assert.throws(() => validateRules({ ...rules, largeDiffLines: '2.5' }), /threshold/);
  assert.throws(() => validateRules({ ...rules, patterns: ['../infra/*'] }), /relative glob/);
  assert.equal(repoPath('../../private/key'), null);
  assert.equal(repoPath('db/migrations/'), 'db/migrations');
});

test('deployment picks latest success per environment, uses exact UTC cutoff, exposes unknowns', async () => {
  const { radar } = mockRadar({
    deploys: [
      receipt('RADAR-1', 'production', 'successful', '2026-01-02T10:00:00Z'),
      receipt('RADAR-2', 'production', 'failed', newer),
      receipt('RADAR-3', 'staging', 'successful', '2026-01-03T10:00:00Z'),
      receipt('RADAR-4', 'production', 'successful', '2026-01-02T09:00:00Z')
    ],
    issues: [
      issue('RADAR-9', { change: { schema: 1, mergedAt: newer } }),
      issue('RADAR-8', { change: { schema: 1, mergedAt: older } }),
      issue('RADAR-7', { change: { schema: 1, mergedAt: '2026-01-02T10:00:00Z' } }),
      issue('RADAR-6', { change: { schema: 1, mergedAt: '2026-01-03T09:00:00Z' } }),
      issue('RADAR-5')
    ]
  });
  const prod = await radar.changes({ project, environment: ' Production ' });
  assert.equal(prod.baseline.key, 'RADAR-1');
  assert.equal(prod.baseline.source, 'https://ci.example.org/run/7');
  assert.deepEqual(prod.changes.items.map(item => item.key), ['RADAR-9', 'RADAR-6']);
  assert.equal(prod.unknownMergeTime.items[0].key, 'RADAR-5');
  const staging = await radar.changes({ project, environment: 'staging' });
  assert.deepEqual(staging.changes.items.map(item => item.key), ['RADAR-9']);
});

test('empty deployment baseline avoids guessing and does not fetch the change index', async () => {
  const { radar, searches } = mockRadar({ deploys: [receipt('RADAR-1', 'production', 'failed', newer)] });
  const result = await radar.changes({ project, environment: 'production' });
  assert.equal(result.status, 'no-baseline');
  assert.equal(result.baseline, null);
  assert.equal(searches.length, 1);
});

test('release joins Jira version, configurable risks, unfinished work, linked blockers and draft notes', async () => {
  const flagged = issue('RADAR-2', {
    labels: ['release-blocker'], change: { schema: 1, paths: ['app/critical.js'], pathsComplete: true, issueKeys: [], lines: 111 }
  });
  const blocked = issue('RADAR-1', {
    links: [
      { type: { inward: 'is blocked by' }, inwardIssue: flagged },
      { type: { inward: 'is blocked by' }, inwardIssue: issue('OPS-3') },
      { type: { inward: 'is blocked by' }, inwardIssue: issue('OPS-4', { status: done }) },
      { type: { outward: 'blocks' }, outwardIssue: issue('OPS-5') }
    ]
  });
  const completed = issue('RADAR-3', { status: done });
  const { radar, searches } = mockRadar({ issues: [blocked, flagged, completed], rules: { ...DEFAULT_RULES, patterns: ['app/**'], largeDiffLines: 100 } });
  const args = { project: 'radar', version: '2026.12' };
  const issues = await radar.issues(args);
  assert.equal(issues.issues.total, 3);
  assert.deepEqual(issues.coverage, { scanned: 3, done: 1, incompleteRiskEvidence: 2 });
  assert.match(searches[0], /project = "RADAR" AND fixVersion = 17/);

  const risk = await radar.risk(args);
  assert.equal(risk.risky.items[0].key, 'RADAR-2');
  assert.equal(risk.risky.items[0].risk.score, 9);

  const blockers = await radar.blockers(args);
  assert.deepEqual(blockers.blockers.items.map(item => item.key), ['RADAR-2', 'OPS-3', 'RADAR-1']);
  assert.deepEqual(blockers.blockers.items[0].reasons, ['Tagged release-blocker', 'Blocks RADAR-1']);

  const notes = await radar.notes(args);
  assert.equal(notes.draft, true);
  assert.deepEqual(notes.sections[0].entries.map(item => item.key), ['RADAR-3']);
});

test('draft includes done issues beyond the general output limit', async () => {
  const issues = Array.from({ length: 31 }, (_, index) => issue(`RADAR-${index + 1}`));
  issues.push(issue('RADAR-32', { status: done }));
  const { radar } = mockRadar({ issues });
  const notes = await radar.notes({ project, version });
  assert.equal(notes.sections[0].entries[0].key, 'RADAR-32');
  assert.equal(notes.omitted, 0);
});

test('path ownership uses component boundaries and ranks recent authors ahead of older assignees', async () => {
  const { radar } = mockRadar({ issues: [
    issue('RADAR-1', { change: { schema: 1, paths: ['db/migrations/a.sql'], mergedAt: older }, assignee: { displayName: 'Avery' } }),
    issue('RADAR-2', { change: { schema: 1, paths: ['db/migrations-legacy/a.sql'], mergedAt: newer, author: 'Wrong project path' } }),
    issue('RADAR-3', { change: { schema: 1, paths: ['db/migrations/b.sql'], mergedAt: newer, author: 'Morgan' } })
  ] });
  const { contacts } = await radar.contacts({ project, path: 'db/migrations' });
  assert.deepEqual(contacts.items.map(({ name, role }) => [name, role]), [['Morgan', 'Recorded change author'], ['Avery', 'Jira assignee']]);
  assert.equal(contacts.items[0].evidence[0].key, 'RADAR-3');
});

test('ambiguous versions and malformed project/environment/path fail before JQL', async () => {
  const { radar, searches } = mockRadar({ versions: [{ name: 'v1', id: '17' }, { name: 'V1', id: '22' }] });
  await assert.rejects(radar.issues({ project, version: 'v1' }), /uniquely/);
  await assert.rejects(radar.issues({ project: 'a" OR 1=1', version: '17' }), /project key/);
  await assert.rejects(radar.changes({ project, environment: 'prod" OR' }), /environment slug/);
  await assert.rejects(radar.contacts({ project, path: '*' }), /repository-relative/);
  assert.equal(searches.length, 0);
  assert.equal((await radar.issues({ project, version: '17' })).version.id, '17');
});

test('Jira pagination follows tokens, deduplicates and reports a partial scan', async () => {
  const tokens = [];
  const jira = jiraClient(async (_path, options) => {
    tokens.push(JSON.parse(options.body).nextPageToken);
    return Response.json({ issues: [issue('RADAR-1')], isLast: false, nextPageToken: String(tokens.length) });
  }, route);
  const result = await jira.search('project = RADAR');
  assert.deepEqual(tokens, [undefined, '1', '2', '3']);
  assert.equal(result.partial, true);
  assert.equal(result.issues.length, 1);
});

test('Jira failures propagate without leaking response data; admin permission is explicit', async () => {
  const rateLimited = jiraClient(async () => Response.json({ secret: 'private' }, { status: 429 }), route);
  await assert.rejects(rateLimited.versions(project), /^Error: Jira returned HTTP 429\. Jira rate-limited/);
  const denied = jiraClient(async () => Response.json({ permissions: { ADMINISTER: { havePermission: false } } }), route);
  const allowed = jiraClient(async path => {
    assert.equal(path, '/rest/api/3/mypermissions?permissions=ADMINISTER');
    return Response.json({ permissions: { ADMINISTER: { havePermission: true } } });
  }, route);
  assert.equal(await denied.isAdmin(), false);
  assert.equal(await allowed.isAdmin(), true);
});
