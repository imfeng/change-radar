import { CHANGE_LABEL, CHANGE_PROPERTY, DEPLOY_LABEL, DEPLOY_PROPERTY } from './jira.js';
import { repoPath, scoreChange } from './rules.js';

const PAGE_ROWS = 30;

function projectKey(project, context) {
  const explicit = typeof project === 'string' && project.trim() !== '' ? project : null;
  const candidate = explicit ?? (typeof context?.jira?.projectKey === 'string' ? context.jira.projectKey : '');
  const key = candidate.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(key)) throw new Error('Enter a valid Jira project key.');
  return key;
}

function timestamp(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|[+-]00:00)$/.exec(value.trim());
  if (!match) return null;
  const ms = match[2] ? `.${match[2].slice(0, 3).padEnd(3, '0')}` : '.000';
  const canonical = `${match[1]}${ms}Z`;
  const parsed = Date.parse(canonical);
  if (!Number.isFinite(parsed)) return null;
  const iso = new Date(parsed).toISOString();
  return iso === canonical ? iso : null;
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
    author: change?.author || null,
    mergeTime: change?.mergedAt ?? null,
    lines: change?.lines ?? null,
    paths: change?.paths ?? null,
    pathsComplete: change?.pathsComplete ?? false,
    demo: issue.properties?.[CHANGE_PROPERTY]?.demo === true,
    source: change?.source ?? null,
    risk: scoreChange(change, rules)
  };
}

function receiptRow(issue, expectedEnvironment = null) {
  const receipt = issue.properties?.[DEPLOY_PROPERTY];
  const deployedAt = timestamp(receipt?.deployedAt);
  const env = typeof receipt?.environment === 'string' ? receipt.environment.trim().toLowerCase() : '';
  const state = typeof receipt?.state === 'string' ? receipt.state.trim().toLowerCase() : '';
  if (receipt?.schema !== 1 || !/^[a-z0-9][a-z0-9-]{0,29}$/.test(env) || !state || !deployedAt) return null;
  if (expectedEnvironment && env !== expectedEnvironment) return null;
  return {
    key: issue.key, href: '/browse/' + issue.key, deployedAt, environment: env, state,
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
    found.set(row.key, {
      key: row.key, href: row.href, summary: row.summary, status: row.status,
      assignee: row.assignee,
      reasons: [explicit ? 'Tagged release-blocker' : 'Unfinished release issue', ...previous]
    });
    for (const link of issue.fields?.issuelinks ?? []) {
      const dependency = link.inwardIssue;
      if (!dependency?.key || link.type?.inward?.toLowerCase() !== 'is blocked by' || dependency.fields?.status?.statusCategory?.key === 'done') continue;
      const target = found.get(dependency.key) ?? {
        key: dependency.key, href: '/browse/' + dependency.key, summary: excerpt(dependency.fields?.summary),
        status: dependency.fields?.status?.name ?? 'Unknown',
        assignee: dependency.fields?.assignee?.displayName ?? null, reasons: []
      };
      const knownStatus = dependency.fields?.status?.statusCategory?.key;
      const reason = knownStatus ? `Blocks ${row.key}` : `Linked blocker for ${row.key}; status unavailable`;
      if (!target.reasons.includes(reason)) target.reasons.push(reason);
      found.set(dependency.key, target);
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

function formatNotesMarkdown({ project, version, partial, sections, omitted, blockers: pending, risky }) {
  const lines = [
    `## Release Notes Draft — ${project} · ${version.name}`,
    ''
  ];
  if (partial) {
    lines.push('> Warning: Partial Jira scan (page limit reached). Verify remaining issues in Jira before publishing.', '');
  }
  if (sections.length === 0) {
    lines.push('_No completed issues in this fix version yet._', '');
  } else {
    for (const section of sections) {
      lines.push(`### ${section.type}`);
      for (const entry of section.entries) {
        lines.push(`- **${entry.key}** — ${entry.summary}`);
      }
      lines.push('');
    }
    if (omitted > 0) {
      lines.push(`_Plus ${omitted} additional completed issue(s) omitted by display limit._`, '');
    }
  }
  if (pending.total > 0) {
    lines.push(`### Open Release Blockers (${pending.total} — Hold Before Shipping)`);
    for (const item of pending.items) {
      lines.push(`- **${item.key}** — ${item.summary} _(${item.reasons.join('; ')})_`);
    }
    lines.push('');
  }
  if (risky.total > 0) {
    lines.push(`### Flagged Change Risks (${risky.total})`);
    for (const item of risky.items) {
      const details = item.risk.signals.map(signal => signal.detail).join(' | ');
      lines.push(`- **${item.key}** (Score ${item.risk.score}) — ${details}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

export function createRadar(jira, loadRules) {
  async function versions(project, context) {
    return versionRows(await jira.versions(projectKey(project, context)));
  }

  async function release(project, versionInput, context) {
    const key = projectKey(project, context);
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

  async function environments(projectInput, context) {
    const input = typeof projectInput === 'object' && projectInput !== null ? projectInput : { project: projectInput, context };
    const key = projectKey(input.project, input.context);
    const receipts = await jira.search(`project = "${key}" AND labels = "${DEPLOY_LABEL}" ORDER BY created DESC`);
    const now = new Date().toISOString();
    const parsed = receipts.issues
      .map(issue => receiptRow(issue))
      .filter(item => item && item.deployedAt <= now)
      .sort((a, b) => b.deployedAt.localeCompare(a.deployedAt) || a.key.localeCompare(b.key));

    const names = new Set(['production', 'staging']);
    for (const item of parsed) names.add(item.environment);

    const hasSuccess = parsed.some(item => item.state === 'successful');
    let rows = [];
    let scanPartial = false;
    if (hasSuccess) {
      const [scan, rules] = await Promise.all([
        jira.search(`project = "${key}" AND labels = "${CHANGE_LABEL}" ORDER BY updated DESC`),
        loadRules()
      ]);
      rows = scan.issues.map(issue => issueRow(issue, rules));
      scanPartial = scan.partial;
    }

    const rankEnv = env => (env === 'production' ? 0 : env === 'staging' ? 1 : 2);
    const items = [...names]
      .sort((a, b) => rankEnv(a) - rankEnv(b) || a.localeCompare(b))
      .map(env => {
        const envReceipts = parsed.filter(item => item.environment === env);
        const baseline = envReceipts.find(item => item.state === 'successful') ?? null;
        const ignoredFailed = envReceipts.filter(
          item => item.state !== 'successful' && (!baseline || item.deployedAt > baseline.deployedAt)
        );
        const since = baseline
          ? rows.filter(row => Boolean(row.mergeTime) && row.mergeTime > baseline.deployedAt && row.mergeTime <= now)
          : [];
        return {
          environment: env,
          status: baseline ? 'recorded-baseline' : 'no-baseline',
          baseline,
          latestFailed: ignoredFailed[0] ?? null,
          ignoredFailedCount: ignoredFailed.length,
          changesSinceCount: baseline ? since.length : null,
          highRiskCount: baseline ? since.filter(row => row.risk.score >= 5).length : null,
          maxRiskScore: baseline ? since.reduce((max, row) => Math.max(max, row.risk.score), 0) : null
        };
      });

    return { project: key, partial: receipts.partial || scanPartial, environments: items };
  }

  async function changes(args = {}) {
    const { project, environment, context } = args ?? {};
    const key = projectKey(project, context);
    const env = typeof environment === 'string' ? environment.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(env)) throw new Error('Enter an environment slug such as production or staging.');
    const receipts = await jira.search(`project = "${key}" AND labels = "${DEPLOY_LABEL}" AND labels = "cr-env-${env}" ORDER BY created DESC`);
    const now = new Date().toISOString();
    const validReceipts = receipts.issues
      .map(issue => receiptRow(issue, env))
      .filter(item => item && item.deployedAt <= now)
      .sort((a, b) => b.deployedAt.localeCompare(a.deployedAt) || a.key.localeCompare(b.key));
    const baseline = validReceipts.find(item => item.state === 'successful') ?? null;
    const ignoredFailed = validReceipts.filter(
      item => item.state !== 'successful' && (!baseline || item.deployedAt > baseline.deployedAt)
    );
    const info = {
      project: key, environment: env, baseline, baselinePartial: receipts.partial,
      ignoredFailedDeployments: bounded(ignoredFailed)
    };
    if (!baseline) {
      return { ...info, status: 'no-baseline', changes: bounded([]), unknownMergeTime: bounded([]), partial: receipts.partial };
    }
    const [scan, rules] = await Promise.all([
      jira.search(`project = "${key}" AND labels = "${CHANGE_LABEL}" ORDER BY updated DESC`), loadRules()
    ]);
    const rows = scan.issues.map(issue => issueRow(issue, rules));
    const since = rows
      .filter(row => Boolean(row.mergeTime) && row.mergeTime > baseline.deployedAt && row.mergeTime <= now)
      .sort((a, b) => b.mergeTime.localeCompare(a.mergeTime) || a.key.localeCompare(b.key));
    return {
      ...info, status: 'recorded-baseline', partial: scan.partial || receipts.partial,
      changes: bounded(since), unknownMergeTime: bounded(rows.filter(row => !row.mergeTime || row.mergeTime > now))
    };
  }

  async function contacts(args = {}) {
    const { project, path, context } = args ?? {};
    const key = projectKey(project, context);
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

  const getRelease = (args = {}) => {
    const { project, version, context } = args ?? {};
    return release(project, version, context);
  };

  return {
    versions, environments, changes, contacts, release: getRelease,
    async issues(args = {}) {
      const { project, version, source, partial, issues, coverage } = await getRelease(args);
      return { project, version, source, partial, issues, coverage };
    },
    async risk(args = {}) {
      const { project, version, source, partial, risky, coverage } = await getRelease(args);
      return { project, version, source, partial, risky, coverage };
    },
    async blockers(args = {}) {
      const { project, version, source, partial, blockers, coverage } = await getRelease(args);
      return { project, version, source, partial, blockers, coverage };
    },
    async notes(args = {}) {
      const { project, version, partial, completed, blockers, risky, coverage } = await getRelease(args);
      const done = completed.items;
      const sections = [...new Set(done.map(row => row.type))].sort().map(type => ({
        type, entries: done.filter(row => row.type === type).map(({ key, href, summary }) => ({ key, href, summary }))
      }));
      const markdown = formatNotesMarkdown({ project, version, partial, sections, omitted: completed.omitted, blockers, risky });
      return { project, version, partial, draft: true, sections, markdown, omitted: completed.omitted, blockers, risky, coverage };
    }
  };
}
