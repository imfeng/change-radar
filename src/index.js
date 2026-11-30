import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { makeResolver } from '@forge/resolver';
import { jiraClient } from './jira.js';
import { createRadar } from './radar.js';
import { DEFAULT_RULES, validateRules } from './rules.js';

export const RULES_KEY = 'risk-rules-v1';

function contextProject(context) {
  const key = context?.extension?.project?.key;
  if (!key) throw new Error('Open Change Radar inside a Jira project.');
  return key;
}

export function createHandlers({ jira, kvsStore }) {
  const loadRules = async () => (await kvsStore.get(RULES_KEY)) ?? DEFAULT_RULES;
  const radar = createRadar(jira, loadRules);

  async function requireJiraAdmin() {
    if (!(await jira.isAdmin())) throw new Error('Administer Jira permission is required to manage risk rules.');
  }

  return {
    changesSinceLastDeploy: radar.changes,
    issuesInRelease: radar.issues,
    riskyChanges: radar.risk,
    releaseNotesDraft: radar.notes,
    whoToAsk: radar.contacts,
    blockersForRelease: radar.blockers,
    projectHandler: makeResolver({
      versions: ({ context }) => radar.versions(contextProject(context)),
      environments: ({ context }) => radar.environments(contextProject(context)),
      activeRules: () => loadRules(),
      release: ({ context, payload = {} }) => radar.release({ project: contextProject(context), version: payload?.version }),
      changes: ({ context, payload = {} }) => radar.changes({ project: contextProject(context), environment: payload?.environment }),
      notes: ({ context, payload = {} }) => radar.notes({ project: contextProject(context), version: payload?.version }),
      contacts: ({ context, payload = {} }) => radar.contacts({ project: contextProject(context), path: payload?.path })
    }),
    adminHandler: makeResolver({
      async rules() {
        await requireJiraAdmin();
        return loadRules();
      },
      async saveRules({ payload }) {
        await requireJiraAdmin();
        const rules = validateRules(payload);
        await kvsStore.set(RULES_KEY, rules);
        return rules;
      },
      async resetRules() {
        await requireJiraAdmin();
        await kvsStore.set(RULES_KEY, DEFAULT_RULES);
        return DEFAULT_RULES;
      }
    })
  };
}

const defaultJira = jiraClient((path, options) => api.asUser().requestJira(path, options), route);
const handlers = createHandlers({ jira: defaultJira, kvsStore: kvs });

export const changesSinceLastDeploy = handlers.changesSinceLastDeploy;
export const issuesInRelease = handlers.issuesInRelease;
export const riskyChanges = handlers.riskyChanges;
export const releaseNotesDraft = handlers.releaseNotesDraft;
export const whoToAsk = handlers.whoToAsk;
export const blockersForRelease = handlers.blockersForRelease;
export const projectHandler = handlers.projectHandler;
export const adminHandler = handlers.adminHandler;
