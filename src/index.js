import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { makeResolver } from '@forge/resolver';
import { jiraClient } from './jira.js';
import { createRadar } from './radar.js';
import { DEFAULT_RULES, validateRules } from './rules.js';

const RULES_KEY = 'risk-rules-v1';
const jira = jiraClient((path, options) => api.asUser().requestJira(path, options), route);
const loadRules = async () => (await kvs.get(RULES_KEY)) ?? DEFAULT_RULES;
const radar = createRadar(jira, loadRules);

export const changesSinceLastDeploy = radar.changes;
export const issuesInRelease = radar.issues;
export const riskyChanges = radar.risk;
export const releaseNotesDraft = radar.notes;
export const whoToAsk = radar.contacts;
export const blockersForRelease = radar.blockers;

function contextProject(context) {
  const key = context.extension?.project?.key;
  if (!key) throw new Error('Open Change Radar inside a Jira project.');
  return key;
}

export const projectHandler = makeResolver({
  versions: ({ context }) => radar.versions(contextProject(context)),
  release: ({ context, payload }) => radar.release({ project: contextProject(context), version: payload.version }),
  changes: ({ context, payload }) => radar.changes({ project: contextProject(context), environment: payload.environment })
});

async function requireJiraAdmin() {
  if (!(await jira.isAdmin())) throw new Error('Administer Jira permission is required to manage risk rules.');
}

export const adminHandler = makeResolver({
  async rules() {
    await requireJiraAdmin();
    return loadRules();
  },
  async saveRules({ payload }) {
    await requireJiraAdmin();
    const rules = validateRules(payload);
    await kvs.set(RULES_KEY, rules);
    return rules;
  }
});
