import { CHANGE_LABEL, CHANGE_PROPERTY, DEPLOY_LABEL, DEPLOY_PROPERTY } from './jira.js';
import { repoPath, scoreChange } from './rules.js';

const PAGE_ROWS = 30;

function projectKey(project) {
  const key = typeof project === 'string' ? project.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(key)) throw new Error('Enter a valid Jira project key.');
  return key;
}

function timestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString() : null;
}

function excerpt(value, max = 160) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function sourceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? `${url.origin}${url.pathname}`.slice(0, 350) : null;
  } catch {
    return null;
  }
}

function snapshot(issue) {
  const raw = issue.properties?.[CHANGE_PROPERTY];
  if (raw?.schema !== 1) return null;
  const paths = Array.isArray(raw.paths) ? raw.paths.slice(0, 200).map(repoPath).filter(Boolean) : null;
  return {
    mergedAt: timestamp(raw.mergedAt),
    paths: paths ? [...new Set(paths)] : null,
    pathsComplete: raw.pathsComplete === true && paths?.length === raw.paths?.length,
    lines: Number.isSafeInteger(raw.lines) && raw.lines >= 0 ? raw.lines : null,
    issueKeys: Array.isArray(raw.issueKeys) && raw.issueKeys.every(key => /^[A-Z][A-Z0-9_]*-\d+$/.test(key)) ? raw.issueKeys.slice(0, 100) : null,
    author: excerpt(raw.author, 80),
    source: sourceUrl(raw.source)
  };
}

function issueRow(issue, rules) {
  const fields = issue.fields ?? {};
  const change = snapshot(issue);
  return {
    key: issue.key, href: '/browse/' + issue.key, summary: excerpt(fields.summary, 240),
    status: fields.status?.name ?? 'Unknown',
    done: fields.status?.statusCategory?.key === 'done',
    type: fields.issuetype?.name ?? 'Other',
    priority: fields.priority?.name ?? null,
    assignee: fields.assignee?.displayName ?? null,
    mergeTime: change?.mergedAt ?? null,
    source: change?.source ?? null,
    risk: scoreChange(change, rules)
  };
}

function deployment(issue, environment) {
  const receipt = issue.properties?.[DEPLOY_PROPERTY];
  const deployedAt = timestamp(receipt?.deployedAt);
  if (receipt?.schema !== 1 || receipt.environment !== environment || receipt.state !== 'successful' || !deployedAt) return null;
  return {
    key: issue.key, href: '/browse/' + issue.key, deployedAt, environment,
    source: sourceUrl(receipt.source), type: 'jira-deployment-receipt',
    release: excerpt(receipt.release) || null, demo: receipt.demo === true
  };
}

function versionRows(versions) {
  return versions.filter(version => !version.archived).map(({ id, name, released, releaseDate }) => ({
    id: String(id), name, released: Boolean(released), releaseDate: releaseDate ?? null
  }));
}

function blockers(issues, rows) {
  const found = new Map();
  for (const [index, issue] of issues.entries()) {
    const row = rows[index];
    if (row.done) continue;
    const explicit = issue.fields?.labels?.includes('release-blocker');
    const previous = found.get(row.key)?.reasons ?? [];
    found.set(row.key, { key: row.key, href: row.href, summary: row.summary, assignee: row.assignee, reasons: [explicit ? 'Tagged release-blocker' : 'Unfinished release issue', ...previous] });
    for (const link of issue.fields?.issuelinks ?? []) {
      const dependency = link.inwardIssue;
      if (!dependency?.key || link.type?.inward?.toLowerCase() !== 'is blocked by' || dependency.fields?.status?.statusCategory?.key === 'done') continue;
      const target = found.get(dependency.key) ?? {
        key: dependency.key, href: '/browse/' + dependency.key, summary: excerpt(dependency.fields?.summary),
        assignee: null, reasons: []
      };
      const knownStatus = dependency.fields?.status?.statusCategory?.key;
      target.reasons.push(knownStatus ? `Blocks ${row.key}` : `Linked blocker for ${row.key}; status unavailable`);
      found.set(target.key, target);
    }
  }
  return [...found.values()].sort((a, b) => b.reasons.length - a.reasons.length || a.key.localeCompare(b.key));
}

function rankedRisk(rows) {
  return rows.filter(row => row.risk.score > 0)
    .sort((a, b) => b.risk.score - a.risk.score || a.key.localeCompare(b.key));
}

function bounded(rows) {
  return { items: rows.slice(0, PAGE_ROWS), total: rows.length, omitted: Math.max(0, rows.length - PAGE_ROWS) };
}

export function createRadar(jira, loadRules) {
  async function versions(project) {
    return versionRows(await jira.versions(projectKey(project)));
  }

  async function release(project, versionInput) {
    const key = projectKey(project);
    const version = typeof versionInput === 'string' ? versionInput.trim() : '';
    if (!version || version.length > 255) throw new Error('Enter a Jira version name or ID.');
    const available = await versions(key);
    const matches = available.filter(item => item.name.toLowerCase() === version.toLowerCase());
    const selected = available.find(item => item.id === version) ?? (matches.length === 1 ? matches[0] : null);
    if (!selected || !/^\d+$/.test(selected.id)) throw new Error('Version could not be uniquely resolved. Choose a version ID from the project.');
    const [scan, rules] = await Promise.all([
      jira.search(`project = "${key}" AND fixVersion = ${selected.id} AND (labels IS EMPTY OR labels NOT IN ("${DEPLOY_LABEL}")) ORDER BY key ASC`),
      loadRules()
    ]);
    const rows = scan.issues.map(issue => issueRow(issue, rules));
    const pending = blockers(scan.issues, rows);
    const risky = rankedRisk(rows);
    const completed = rows.filter(row => row.done);
    return {
      project: key, version: selected, source: 'Jira fixVersion and change evidence', partial: scan.partial,
      issues: bounded(rows), risky: bounded(risky), blockers: bounded(pending), completed: bounded(completed),
      coverage: { scanned: rows.length, done: completed.length, incompleteRiskEvidence: rows.filter(row => row.risk.unknown.length).length }
    };
  }

  async function changes({ project, environment }) {
    const key = projectKey(project);
    const env = typeof environment === 'string' ? environment.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(env)) throw new Error('Enter an environment slug such as production or staging.');
    const receipts = await jira.search(`project = "${key}" AND labels = "${DEPLOY_LABEL}" AND labels = "cr-env-${env}" ORDER BY created DESC`);
    const now = new Date().toISOString();
    const baseline = receipts.issues.map(issue => deployment(issue, env)).filter(item => item && item.deployedAt <= now)
      .sort((a, b) => b.deployedAt.localeCompare(a.deployedAt) || a.key.localeCompare(b.key))[0] ?? null;
    const info = { project: key, environment: env, baseline, baselinePartial: receipts.partial };
    if (!baseline) return { ...info, status: 'no-baseline', changes: bounded([]), unknownMergeTime: bounded([]), partial: receipts.partial };
    const [scan, rules] = await Promise.all([
      jira.search(`project = "${key}" AND labels = "${CHANGE_LABEL}" ORDER BY updated DESC`), loadRules()
    ]);
    const rows = scan.issues.map(issue => issueRow(issue, rules));
    const since = rows.filter(row => row.mergeTime > baseline.deployedAt && row.mergeTime <= now)
      .sort((a, b) => b.mergeTime.localeCompare(a.mergeTime) || a.key.localeCompare(b.key));
    return {
      ...info, status: 'recorded-baseline', partial: scan.partial || receipts.partial,
      changes: bounded(since), unknownMergeTime: bounded(rows.filter(row => !row.mergeTime || row.mergeTime > now))
    };
  }

  async function contacts({ project, path }) {
    const key = projectKey(project);
    const target = repoPath(path);
    if (!target || /[*?]/.test(target)) throw new Error('Enter a repository-relative file or directory.');
    const scan = await jira.search(`project = "${key}" AND labels = "${CHANGE_LABEL}" ORDER BY updated DESC`);
    const actors = new Map();
    for (const issue of scan.issues) {
      const change = snapshot(issue);
      if (!change?.paths?.some(file => file === target || file.startsWith(target + '/'))) continue;
      const assignee = issue.fields?.assignee;
      const name = change.author || assignee?.displayName;
      if (!name) continue;
      const role = change.author ? 'Recorded change author' : 'Jira assignee';
      const id = change.author ? `author:${name}` : `assignee:${assignee.accountId ?? name}`;
      const actor = actors.get(id) ?? { name, role, latestMerge: null, matches: 0, evidence: [] };
      actor.matches++;
      if (change.mergedAt && (!actor.latestMerge || change.mergedAt > actor.latestMerge)) actor.latestMerge = change.mergedAt;
      if (actor.evidence.length < 5) actor.evidence.push({ key: issue.key, href: '/browse/' + issue.key });
      actors.set(id, actor);
    }
    const ranked = [...actors.values()].sort((a, b) => (b.latestMerge ?? '').localeCompare(a.latestMerge ?? '') || b.matches - a.matches || a.name.localeCompare(b.name));
    return { project: key, path: target, partial: scan.partial, contacts: bounded(ranked), coverage: 'Recorded paths only. Suggested contacts come from change authors or Jira assignees.' };
  }

  const getRelease = ({ project, version }) => release(project, version);

  return {
    versions, changes, contacts, release: getRelease,
    async issues(args) {
      const { project, version, source, partial, issues, coverage } = await getRelease(args);
      return { project, version, source, partial, issues, coverage };
    },
    async risk(args) {
      const { project, version, source, partial, risky, coverage } = await getRelease(args);
      return { project, version, source, partial, risky, coverage };
    },
    async blockers(args) {
      const { project, version, source, partial, blockers, coverage } = await getRelease(args);
      return { project, version, source, partial, blockers, coverage };
    },
    async notes(args) {
      const { project, version, partial, completed, blockers, risky, coverage } = await getRelease(args);
      const done = completed.items;
      const sections = [...new Set(done.map(row => row.type))].sort().map(type => ({
        type, entries: done.filter(row => row.type === type).map(({ key, href, summary }) => ({ key, href, summary }))
      }));
      return { project, version, partial, draft: true, sections, omitted: completed.omitted, blockers, risky, coverage };
    }
  };
}
