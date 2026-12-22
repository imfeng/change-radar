import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRadar } from '../src/radar.js';
import { DEFAULT_RULES, repoPath, scoreChange, validateRules } from '../src/rules.js';
import { CHANGE_PROPERTY, DEPLOY_PROPERTY, jiraClient } from '../src/jira.js';
import { RULES_KEY, createHandlers } from '../src/index.js';
import { CURRENT, DEMO_CHANGES, DEMO_DEPLOYMENTS, PRIOR, seed } from '../scripts/seed.mjs';
import { validate as validateManifest } from '../node_modules/@forge/cli/node_modules/@forge/manifest/out/index.js';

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

function receipt(key, environment, state, deployedAt, release = null) {
  return issue(key, { receipt: { schema: 1, environment, state, deployedAt, ...(release ? { release } : {}), source: 'https://ci.example.org/run/7?secret=discard' } });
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
  return { radar: createRadar(jira, async () => rules), jira, searches };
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

test('empty deployment view keeps the title and guides users to release review and sample data', async () => {
  const jsx = await readFile(new URL('../src/frontend/project.jsx', import.meta.url), 'utf8');
  const emptyState = jsx.match(/<SectionMessage appearance="information" title=\{`No successful deployment receipt for "\$\{data\.environment\}"`\}>\s*([\s\S]*?)<\/SectionMessage>/);
  assert.ok(emptyState, 'Expected the no-successful-deployment message');
  const messages = Array.from(emptyState[1].matchAll(/<Text>\s*([\s\S]*?)\s*<\/Text>/g), match => match[1].replace(/\s+/g, ' '));
  assert.deepEqual(messages, [
    'Open Release Readiness and choose a Jira version to see blockers. Release Notes Draft groups completed work separately.',
    'To compare rollouts, record deployments and code changes in Jira. For sample data, follow the README in a disposable project.'
  ]);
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

test('RFC 3339 microsecond/nanosecond and +00:00 CI timestamps normalize cleanly while impossible dates are rejected', async () => {
  const { radar } = mockRadar({
    deploys: [
      receipt('RADAR-1', 'production', 'successful', '2026-01-02T10:00:00.123456+00:00', '2.7.0')
    ],
    issues: [
      issue('RADAR-2', { change: { schema: 1, mergedAt: '2026-01-02T11:30:00.987654321Z', author: 'Sam Rivera', paths: ['db/migrations/001.sql'], pathsComplete: true, lines: 45, issueKeys: ['RADAR-2'] } }),
      issue('RADAR-3', { change: { schema: 1, mergedAt: '2026-02-31T10:00:00Z' } }),
      issue('RADAR-4', { change: { schema: 1, mergedAt: '2026-01-02T12:00:00+08:00' } })
    ]
  });
  const prod = await radar.changes({ project, environment: 'production' });
  assert.equal(prod.baseline.deployedAt, '2026-01-02T10:00:00.123Z');
  assert.deepEqual(prod.changes.items.map(item => item.key), ['RADAR-2']);
  assert.equal(prod.changes.items[0].mergeTime, '2026-01-02T11:30:00.987Z');
  assert.equal(prod.changes.items[0].author, 'Sam Rivera');
  assert.equal(prod.changes.items[0].lines, 45);
  assert.deepEqual(prod.changes.items[0].paths, ['db/migrations/001.sql']);
  assert.equal(prod.changes.items[0].pathsComplete, true);
  assert.deepEqual(prod.unknownMergeTime.items.map(item => item.key), ['RADAR-3', 'RADAR-4']);
});

test('later failed deployments are surfaced explicitly without advancing the cutoff; environment comparison summarizes drift', async () => {
  const { radar } = mockRadar({
    deploys: [
      receipt('RADAR-1', 'production', 'successful', '2026-01-02T10:00:00Z', '2.7.0'),
      receipt('RADAR-2', 'production', 'failed', '2026-01-03T13:00:00Z', '2.8.0'),
      receipt('RADAR-3', 'staging', 'successful', '2026-01-03T10:00:00Z', '2.8.0'),
      receipt('RADAR-4', 'canary', 'rolled_back', '2026-01-03T11:00:00Z', '2.8.0-rc1')
    ],
    issues: [
      issue('RADAR-9', { change: { schema: 1, mergedAt: '2026-01-03T12:00:00Z', paths: ['db/migrations/0280.sql'], pathsComplete: true, lines: 725, issueKeys: ['RADAR-9'], author: 'Sam Rivera' } }),
      issue('RADAR-6', { change: { schema: 1, mergedAt: '2026-01-02T18:00:00Z', paths: ['checkout/retry.ts', 'checkout/retry.test.ts'], pathsComplete: true, lines: 138, issueKeys: ['RADAR-6'], author: 'Morgan Chen' } })
    ]
  });

  const prod = await radar.changes({ project, environment: 'production' });
  assert.equal(prod.baseline.key, 'RADAR-1');
  assert.equal(prod.ignoredFailedDeployments.total, 1);
  assert.equal(prod.ignoredFailedDeployments.items[0].key, 'RADAR-2');
  assert.equal(prod.ignoredFailedDeployments.items[0].state, 'failed');

  const matrix = await radar.environments(project);
  assert.deepEqual(matrix.environments.map(item => item.environment), ['production', 'staging', 'canary']);
  const [prodEnv, stageEnv, canaryEnv] = matrix.environments;
  assert.equal(prodEnv.changesSinceCount, 2);
  assert.equal(prodEnv.ignoredFailedCount, 1);
  assert.equal(prodEnv.maxRiskScore, 7);
  assert.equal(stageEnv.changesSinceCount, 1);
  assert.equal(stageEnv.ignoredFailedCount, 0);
  assert.equal(canaryEnv.status, 'no-baseline');
  assert.equal(canaryEnv.latestFailed.key, 'RADAR-4');
});

test('release notes draft renders copy-ready Markdown separating completed work from blockers and risks', async () => {
  const migration = issue('RADAR-2', {
    labels: ['release-blocker'],
    change: { schema: 1, paths: ['db/migrations/0280.sql'], pathsComplete: true, lines: 725, issueKeys: ['RADAR-2'], author: 'Sam Rivera' }
  });
  const checkout = issue('RADAR-3', {
    status: done,
    change: { schema: 1, paths: ['checkout/retry.ts', 'checkout/retry.test.ts'], pathsComplete: true, lines: 138, issueKeys: ['RADAR-3'], author: 'Morgan Chen' }
  });
  const { radar } = mockRadar({ issues: [migration, checkout] });
  const notes = await radar.notes({ project, version });
  assert.match(notes.markdown, /## Release Notes Draft — RADAR · 2026\.12/);
  assert.match(notes.markdown, /### Task\n- \*\*RADAR-3\*\* — Work for RADAR-3/);
  assert.match(notes.markdown, /### Open Release Blockers \(1 — Hold Before Shipping\)/);
  assert.match(notes.markdown, /### Flagged Change Risks \(1\)/);
  assert.match(notes.markdown, /\*\*RADAR-2\*\* \(Score 7\)/);
});

test('MCP and Rovo actions support payload.context.jira.projectKey fallback and reject malformed explicit inputs', async () => {
  const { radar } = mockRadar({
    deploys: [receipt('RADAR-1', 'production', 'successful', '2026-01-02T10:00:00Z')],
    issues: [issue('RADAR-2', { status: done, change: { schema: 1, mergedAt: newer, paths: ['db/migrations/a.sql'], author: 'Sam Rivera' } })]
  });
  const rovoContext = { jira: { projectKey: 'radar' } };
  const fromContext = await radar.changes({ environment: 'production', context: rovoContext });
  assert.equal(fromContext.project, 'RADAR');
  assert.equal(fromContext.changes.total, 1);

  const contacts = await radar.contacts({ path: 'db/migrations', context: rovoContext });
  assert.equal(contacts.project, 'RADAR');
  assert.equal(contacts.contacts.items[0].name, 'Sam Rivera');

  await assert.rejects(radar.changes(), /project key/);
  await assert.rejects(radar.changes({ project: 'bad"key', environment: 'production', context: rovoContext }), /project key/);
});

test('jiraClient wraps thrown asUser remote-MCP consent exceptions without leaking internal error details', async () => {
  const unconsented = jiraClient(async () => {
    throw new Error('NEEDS_AUTHENTICATION_ERR: token=secret-oauth-value');
  }, route);
  await assert.rejects(
    unconsented.versions('RADAR'),
    /^Error: Jira user authorization is required\. Open Change Radar inside Jira once/
  );
});

test('Forge projectHandler and adminHandler enforce context, admin permissions, saveRules and resetRules', async () => {
  let isAdmin = true;
  const store = new Map();
  const jira = jiraClient(async (path, options) => {
    if (path === '/rest/api/3/mypermissions?permissions=ADMINISTER') {
      return Response.json({ permissions: { ADMINISTER: { havePermission: isAdmin } } });
    }
    if (path.endsWith('/versions')) return Response.json([{ id: '17', name: '2.8.0', released: false }]);
    assert.equal(options.method, 'POST');
    return Response.json({ issues: [], isLast: true });
  }, route);
  const kvsStore = {
    get: async key => store.get(key),
    set: async (key, value) => { store.set(key, value); }
  };
  const { projectHandler, adminHandler } = createHandlers({ jira, kvsStore });

  await assert.rejects(
    projectHandler({ call: { functionKey: 'versions', payload: {} }, context: {} }),
    /inside a Jira project/
  );

  const projectCtx = { extension: { project: { key: 'RADAR' } } };
  const versions = await projectHandler({ call: { functionKey: 'versions', payload: {} }, context: projectCtx });
  assert.equal(versions[0].name, '2.8.0');

  const envs = await projectHandler({ call: { functionKey: 'environments', payload: {} }, context: projectCtx });
  assert.deepEqual(envs.environments.map(e => e.environment), ['production', 'staging']);

  const saved = await adminHandler({
    call: { functionKey: 'saveRules', payload: { patterns: '**/migrations/**', testPatterns: '**/*.test.*', largeDiffLines: '1000' } },
    context: {}
  });
  assert.equal(saved.largeDiffLines, 1000);
  assert.equal(store.get(RULES_KEY).largeDiffLines, 1000);

  const active = await projectHandler({ call: { functionKey: 'activeRules', payload: {} }, context: projectCtx });
  assert.equal(active.largeDiffLines, 1000);

  const reset = await adminHandler({ call: { functionKey: 'resetRules', payload: {} }, context: {} });
  assert.equal(reset.largeDiffLines, DEFAULT_RULES.largeDiffLines);

  isAdmin = false;
  await assert.rejects(
    adminHandler({ call: { functionKey: 'saveRules', payload: DEFAULT_RULES }, context: {} }),
    /Administer Jira permission/
  );
});

test('seed script creates versions, receipts, change properties, transitions and blocking issue link idempotently', async () => {
  assert.equal(DEMO_CHANGES.length, 6);
  assert.equal(DEMO_DEPLOYMENTS.length, 3);
  const calls = [];
  let counter = 0;
  const createdKeys = new Map();
  const mockFactory = () => async (path, method = 'GET', data) => {
    calls.push({ path, method, data });
    if (path.startsWith('/rest/api/3/project/RADAR?expand=issueTypes')) {
      return { id: '10000', issueTypes: [{ id: '1', name: 'Task', subtask: false }, { id: '2', name: 'Bug', subtask: false }, { id: '3', name: 'Story', subtask: false }] };
    }
    if (path === '/rest/api/3/project/RADAR/versions') return [];
    if (path === '/rest/api/3/version' && method === 'POST') {
      return { id: data.name === PRIOR ? '10' : '20', name: data.name };
    }
    if (path === '/rest/api/3/search/jql') return { issues: [], isLast: true };
    if (path === '/rest/api/3/issue' && method === 'POST') {
      const key = `RADAR-${++counter}`;
      const seedLabel = data.fields.labels.find(l => l.startsWith('cr-seed-'));
      createdKeys.set(seedLabel, key);
      return { key };
    }
    if (path.includes('/properties/') && method === 'GET') throw new Error('GET /prop returned HTTP 404.');
    if (path.includes('/properties/') && method === 'PUT') return undefined;
    if (path.endsWith('?fields=status')) return { fields: { status: open } };
    if (path.endsWith('/transitions') && method === 'GET') return { transitions: [{ id: '31', to: done, hasScreen: false }] };
    if (path.endsWith('/transitions') && method === 'POST') return undefined;
    if (path === '/rest/api/3/issueLinkType') {
      return { issueLinkTypes: [{ id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }] };
    }
    if (path.endsWith('?fields=issuelinks')) return { fields: { issuelinks: [] } };
    if (path === '/rest/api/3/issueLink' && method === 'POST') return undefined;
    throw new Error(`Unexpected call: ${method} ${path}`);
  };

  await seed({ site: 'demo.atlassian.net', project: 'RADAR', apply: true }, mockFactory);
  const linkCall = calls.find(c => c.path === '/rest/api/3/issueLink' && c.method === 'POST');
  assert.ok(linkCall, 'Expected a Jira Blocks issue link to be created');
  assert.deepEqual(linkCall.data, {
    type: { name: 'Blocks' },
    inwardIssue: { key: createdKeys.get('cr-seed-migration') },
    outwardIssue: { key: createdKeys.get('cr-seed-rollback') }
  });
  assert.equal(CURRENT, 'Radar Demo 2.8.0');
});

test('manifest.yml passes official @forge/manifest schema and matches SKILL.md tool catalog', async () => {
  const result = await validateManifest(false, 'manifest.yml');
  assert.equal(result.success, true, JSON.stringify(result.errors));
  const typed = result.manifestObject.typedContent;
  const mcpTools = typed.modules['rovo:mcp'][0].tools;
  assert.equal(mcpTools.length, 6);
  const actionKeys = new Set(typed.modules.action.map(a => a.key));
  const skillDoc = await readFile('skills/change-radar/SKILL.md', 'utf8');
  for (const toolKey of mcpTools) {
    assert.ok(actionKeys.has(toolKey), `Missing action definition for MCP tool ${toolKey}`);
    assert.ok(skillDoc.includes(`\`${toolKey}\``), `Missing SKILL.md entry for MCP tool ${toolKey}`);
  }
});

test('the built-in Rovo agent references all six existing manifest actions', async () => {
  const result = await validateManifest(false, 'manifest.yml');
  assert.equal(result.success, true, JSON.stringify(result.errors));
  const modules = result.manifestObject.typedContent.modules;
  const [agent] = modules['rovo:agent'];
  const actionKeys = modules.action.map(action => action.key);
  assert.equal(agent.actions.length, 6);
  assert.deepEqual([...agent.actions].sort(), actionKeys.sort());
});
