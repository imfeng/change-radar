import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { CHANGE_LABEL, CHANGE_PROPERTY, DEPLOY_LABEL, DEPLOY_PROPERTY } from '../src/jira.js';

export const TAG = 'change-radar-demo';
export const VERSION_MARKER = 'Change Radar demo seed epoch ';
export const CURRENT = 'Radar Demo 2.8.0';
export const PRIOR = 'Radar Demo 2.7.0';
const HOUR = 3_600_000;

export const DEMO_CHANGES = [
  { id: 'recommendations', title: 'Improve account recommendation copy', detail: 'Clarifies why a payment method was suggested. The diff updated an integration test.', type: 'Story', version: PRIOR, done: true,
    change: { hours: 72, paths: ['web/src/recommendations.ts', 'web/src/recommendations.test.ts'], lines: 55, linked: true, author: 'Avery Park' } },
  { id: 'migration', title: 'Verify invoice backfill before enabling the new worker', detail: 'The backfill migration merged. A release owner still needs to check lock time and rollback.', type: 'Task', version: CURRENT, blocker: true,
    change: { hours: 20, paths: ['db/migrations/0280_invoice_backfill.sql', 'infra/worker.tf'], lines: 725, linked: true, author: 'Sam Rivera' } },
  { id: 'checkout', title: 'Keep checkout idempotent on a gateway timeout', detail: 'Retries now reuse the payment key. A regression test covers the timeout.', type: 'Bug', version: CURRENT, done: true,
    change: { hours: 16, paths: ['checkout/retry.ts', 'checkout/retry.test.ts'], lines: 138, linked: true, author: 'Morgan Chen' } },
  { id: 'contract', title: 'Review compatibility of the new invoice event', detail: 'The contract change arrived without a linked Jira key in the recorded change source. This issue holds the evidence for triage.', type: 'Task', version: CURRENT,
    change: { hours: 2, paths: ['contracts/invoice-created.json'], lines: 67, linked: false, author: 'Sam Rivera' } },
  { id: 'rollback', title: 'Verify rollback timeout in staging', detail: 'Run the rollback with a batch in progress before the production rollout.', type: 'Task', version: CURRENT, blockedBy: 'migration' },
  { id: 'unknown', title: 'Review evidence from the worker build', detail: 'The merge timestamp and diff were unavailable when this change was recorded.', type: 'Task', version: CURRENT,
    change: { author: 'Avery Park' } }
];

export const DEMO_DEPLOYMENTS = [
  { id: 'prod', environment: 'production', state: 'successful', release: PRIOR, hours: 36 },
  { id: 'stage', environment: 'staging', state: 'successful', release: CURRENT, hours: 6 },
  { id: 'failed', environment: 'production', state: 'failed', release: CURRENT, hours: 1 }
];

function cli(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: { site: { type: 'string' }, project: { type: 'string' }, apply: { type: 'boolean' }, help: { type: 'boolean' } }
  });
  const project = values.project?.toUpperCase();
  if (values.help || !values.site || !project) {
    console.log('Usage: npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR [--apply]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  if (!/^[a-z\d][a-z\d-]*\.atlassian\.net$/i.test(values.site) || !/^[A-Z][A-Z\d_]{0,39}$/.test(project)) {
    throw new Error('Provide an atlassian.net hostname and valid Jira project key.');
  }
  return { site: values.site.toLowerCase(), project, apply: values.apply };
}

function jiraRequest(site) {
  const { JIRA_EMAIL: email, JIRA_API_TOKEN: token, JIRA_CLOUD_ID: cloudId } = process.env;
  if (!email || !token) throw new Error('Set JIRA_EMAIL and JIRA_API_TOKEN in your local environment.');
  if (cloudId && !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(cloudId)) throw new Error('JIRA_CLOUD_ID must be a UUID.');
  const basic = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');

  return async (path, method = 'GET', data) => {
    let origin = `https://${site}`;
    if (cloudId) {
      if (path === '/_edge/tenant_info') {
        const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error('Could not verify the Jira site Cloud ID.');
        return response.json();
      }
      origin = `https://api.atlassian.com/ex/jira/${cloudId}`;
    }
    const response = await fetch(origin + path, {
      method, headers: { Authorization: basic, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      const issues = await response.json().catch(() => ({}));
      const details = [...(issues.errorMessages ?? []), ...Object.values(issues.errors ?? {})].join(' ').slice(0, 350);
      throw new Error(`${method} ${path.split('?')[0]} returned HTTP ${response.status}. ${details}`.trim());
    }
    if (response.status === 204 || !response.headers.get('content-type')?.includes('application/json')) return undefined;
    const body = await response.text();
    return body ? JSON.parse(body) : undefined;
  };
}

function adf(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

export async function seed(config, requestFactory = jiraRequest) {
  const { site, project } = config;
  console.log(`${config.apply ? 'Seeding' : 'Preview for'} ${project} on ${site}: 2 versions, ${DEMO_CHANGES.length} change/release issues, 1 blocking link and ${DEMO_DEPLOYMENTS.length} deployment receipts.`);
  if (!config.apply) {
    console.log('Add --apply to write to Jira.');
    return;
  }
  const request = requestFactory(site);
  if (process.env.JIRA_CLOUD_ID) {
    const { cloudId } = await request('/_edge/tenant_info');
    if (cloudId?.toLowerCase() !== process.env.JIRA_CLOUD_ID.toLowerCase()) throw new Error('The provided Jira Cloud ID does not match the site.');
  }

  const { id: projectId, issueTypes } = await request(`/rest/api/3/project/${project}?expand=issueTypes`);
  const standard = issueTypes?.filter(type => !type.subtask && (type.hierarchyLevel ?? 0) <= 0);
  const defaultType = standard?.find(type => type.name === 'Task') ?? standard?.[0];
  if (!defaultType) throw new Error('The demo project needs a standard Jira issue type.');

  const versions = await request(`/rest/api/3/project/${project}/versions`);
  const existingPrior = versions.find(version => version.name === PRIOR);
  const existingCurrent = versions.find(version => version.name === CURRENT);
  const seededVersions = [existingPrior, existingCurrent].filter(Boolean);
  const descriptions = seededVersions.map(version => version.description ?? '');
  if (descriptions.some(description => !description.startsWith(VERSION_MARKER)) || new Set(descriptions).size > 1) {
    throw new Error('A demo version name is already in use. Choose a clean demo project.');
  }
  const epoch = seededVersions.length ? Date.parse(descriptions[0].slice(VERSION_MARKER.length)) : Date.now();
  if (!Number.isFinite(epoch)) throw new Error('The existing demo version has an invalid timestamp.');
  const ago = hours => new Date(epoch - HOUR * hours).toISOString();
  const description = VERSION_MARKER + ago(0);
  const createVersion = (name, released, releaseDate) => request('/rest/api/3/version', 'POST', {
    projectId: Number(projectId), name, released, description, ...(releaseDate ? { releaseDate } : {})
  });
  const prior = existingPrior ?? await createVersion(PRIOR, true, ago(36).slice(0, 10));
  const current = existingCurrent ?? await createVersion(CURRENT, false);
  const versionIds = { [PRIOR]: prior.id, [CURRENT]: current.id };

  const existing = new Map();
  let nextPageToken;
  do {
    const result = await request('/rest/api/3/search/jql', 'POST', {
      jql: `project = "${project}" AND labels = "${TAG}"`, fields: ['labels'], maxResults: 50, nextPageToken
    });
    for (const issue of result.issues) {
      for (const label of issue.fields.labels) {
        if (!label.startsWith('cr-seed-')) continue;
        if (existing.has(label) && existing.get(label) !== issue.key) throw new Error(`Duplicate demo marker ${label} in Jira.`);
        existing.set(label, issue.key);
      }
    }
    nextPageToken = result.isLast ? undefined : result.nextPageToken;
  } while (nextPageToken);

  async function upsertIssue(item) {
    const marker = 'cr-seed-' + item.id;
    if (existing.has(marker)) return existing.get(marker);
    const type = standard.find(candidate => candidate.name === item.type) ?? defaultType;
    const issue = await request('/rest/api/3/issue', 'POST', {
      fields: {
        project: { id: projectId }, issuetype: { id: type.id },
        summary: item.title, description: adf(item.detail),
        labels: [TAG, marker, ...item.labels],
        ...(item.version ? { fixVersions: [{ id: versionIds[item.version] }] } : {})
      },
      ...(item.property ? { properties: [item.property] } : {})
    });
    console.log(`Created ${issue.key}: ${item.title}`);
    return issue.key;
  }

  for (const item of DEMO_DEPLOYMENTS) {
    const title = `Deployment receipt · ${item.environment} · ${item.release} · ${item.state}`;
    await upsertIssue({
      ...item, title, detail: 'Simulated CI deployment receipt for the Change Radar demo.', labels: [DEPLOY_LABEL, 'cr-env-' + item.environment],
      property: { key: DEPLOY_PROPERTY, value: { schema: 1, demo: true, environment: item.environment, state: item.state, release: item.release, deployedAt: ago(item.hours) } }
    });
  }

  const issueKeysById = new Map();
  for (const item of DEMO_CHANGES) {
    const key = await upsertIssue({
      ...item, labels: [...(item.change ? [CHANGE_LABEL] : []), ...(item.blocker ? ['release-blocker'] : [])]
    });
    issueKeysById.set(item.id, key);
    if (item.change) {
      const { hours, paths, lines, linked, author } = item.change;
      const value = { schema: 1, author, demo: true };
      if (paths) Object.assign(value, { mergedAt: ago(hours), paths, pathsComplete: true, lines, issueKeys: linked ? [key] : [] });
      const propertyPath = `/rest/api/3/issue/${key}/properties/${CHANGE_PROPERTY}`;
      await request(propertyPath).catch(async error => {
        if (!error.message.includes('HTTP 404.')) throw error;
        await request(propertyPath, 'PUT', value);
      });
    }
    if (item.done) {
      const currentStatus = await request(`/rest/api/3/issue/${key}?fields=status`);
      if (currentStatus.fields.status?.statusCategory?.key === 'done') continue;
      const { transitions } = await request(`/rest/api/3/issue/${key}/transitions`);
      const done = transitions.find(item => item.to?.statusCategory?.key === 'done' && !item.hasScreen);
      if (done) await request(`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: done.id } });
      else console.warn(`Move ${key} to Done manually for the release-notes demo.`);
    }
  }

  const linkTypes = await request('/rest/api/3/issueLinkType').catch(() => null);
  const blocksType = linkTypes?.issueLinkTypes?.find(
    type => type.inward?.toLowerCase() === 'is blocked by'
  );
  for (const item of DEMO_CHANGES) {
    if (!item.blockedBy || !blocksType) continue;
    const dependentKey = issueKeysById.get(item.id);
    const blockerKey = issueKeysById.get(item.blockedBy);
    if (!dependentKey || !blockerKey) continue;
    const detail = await request(`/rest/api/3/issue/${dependentKey}?fields=issuelinks`);
    const alreadyLinked = (detail?.fields?.issuelinks ?? []).some(
      link => link.type?.inward?.toLowerCase() === 'is blocked by' && link.inwardIssue?.key === blockerKey
    );
    if (!alreadyLinked) {
      await request('/rest/api/3/issueLink', 'POST', {
        type: { name: blocksType.name },
        inwardIssue: { key: blockerKey },
        outwardIssue: { key: dependentKey }
      });
      console.log(`Linked ${blockerKey} blocks ${dependentKey}`);
    }
  }

  console.log(`Seeded ${project}. Select "${CURRENT}" in Change Radar after Jira indexes the issues.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    const config = cli();
    if (config) await seed(config);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
