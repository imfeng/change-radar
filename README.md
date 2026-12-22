# Change Radar

Built for **Codegeist 2026**, Change Radar gives release engineers, code reviewers, and AI coding agents a shared, deterministic answer to four release questions: **what merged after the last successful deployment, did a later rollout fail, what is blocking or risky in the next Jira Fix Version, and who should review a changed path?**

Open **Change Radar** inside any Jira Software project for a 4-tab native UI Kit console (**Environment Drift**, **Release Readiness**, **Release Notes Draft**, and **Who to Ask**), configure installation-wide risk rules in **Jira Admin**, and query the exact same read-only backend from **Rovo Studio**, **Claude Code**, **Cursor**, or **Codex CLI** via `rovo:mcp`.

On a Jira site with Rovo enabled, click **Ask Change Radar AI** to open the built-in agent with your project key and selected fix version. Ask about release blockers, changes since the last successful production deployment, or who worked on a path, and the agent will cite Jira evidence from Change Radar's read-only actions.

## Demo and video

[Video walkthrough script](VIDEO.md)

## How it works

- **Environment baselines & failed-rollout isolation:** Jira Fix Versions and enhanced JQL search (`/rest/api/3/search/jql`) define release membership, while structured Jira issue properties (`change-radar.change` and `change-radar.deployment`) record change diffs and deployment receipts. Change Radar anchors each environment (`production`, `staging`, etc.) to the newest `successful` receipt using exact RFC 3339 UTC timestamps (`Z` or `+00:00`, up to nanosecond precision) and explicitly surfaces any newer `failed` or `rolled_back` receipts (`ignoredFailedDeployments`) without advancing the cutoff.
- **Explainable risk scoring vs. explicit unknowns:** Sensitive path globs add **3 points**; a complete diff (`pathsComplete: true`) with zero matching test files adds **2 points**; an explicit zero-link record (`issueKeys: []`) adds **2 points**; and a diff at or above `largeDiffLines` (default **400**) adds **2 points**. Absent metadata never becomes a false penalty—it is reported under `Unknown` (`0 points`).
- **Blockers, release notes & path ownership:** Blockers combine unfinished release issues, `release-blocker` labels, and upstream `Blocks` (`is blocked by`) Jira links. Release notes group completed issues by Jira issue type into copy-ready Markdown while keeping open blockers and flagged risks separate. Path contacts rank recorded change authors ahead of Jira assignees.
- **Zero-egress, read-only user security:** All four UI tabs and all six `rovo:mcp` actions share one `nodejs24.x` Forge backend with **zero external `remotes`** and **zero Jira write scopes** (`read:jira-work` + `storage:app` only). Every Jira call executes as the invoking user via `api.asUser().requestJira(...)`. Risk rules live in strictly consistent Forge KVS (`@forge/kvs`), gated behind Jira's global **Administer Jira** permission.
- **Bounded pagination:** Each JQL scan reads up to 4 pages (200 issues) and returns up to 30 rows per list (`partial: true` flags unvisited pages; `omitted` counts rows beyond 30 within the scanned set).

[Forge Jira authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/) · [Jira issue linking model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/) · [Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs/) · [Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)

## Judge walkthrough

1. Open the submission's Forge installation link, select a Jira Cloud test site you administer, and install **Change Radar**.
2. Create a Jira Software project with standard issue types (`Task`, `Bug`, `Story`), Fix Versions, Labels, and Issue Linking enabled (for example `RADAR`).
3. *(Optional but recommended for full CI receipt & diff demo)* Run the seed command below, then open the project, select **Change Radar** in project navigation, and grant app access if prompted.
4. On **Environment Drift**, inspect the side-by-side **Environment comparison** table (`production` vs. `staging`):
   - `production` shows 3 merges since `Radar Demo 2.7.0` and highlights **1 ignored failed deployment** (`Radar Demo 2.8.0`), proving the failed rollout did not move the cutoff.
   - Click `staging` to view its newer `Radar Demo 2.8.0` baseline and single post-deploy merge.
5. Switch to **Release Readiness** and select **Radar Demo 2.8.0 (Unreleased)**:
   - The invoice migration scores **7** (`db/migrations/...` + `infra/worker.tf`, missing test path, `725` lines >= `400`) and blocks the rollback task via a real Jira `Blocks` link.
   - The invoice contract change flags zero linked Jira issues (`Score 7`); the worker build displays `Unknown` evidence (`No recorded signals`).
   - Click **`Who owns db/migrations?`** on the migration row to jump to **Who to Ask** (`Sam Rivera`, recorded change author), then inspect **Release Notes Draft** for copy-ready Markdown.
6. In **Jira settings → Apps → Manage apps → Change Radar → Configure**, change the large-diff threshold from `400` to `1000` and click **Save risk rules**. Click **Refresh data** in Change Radar to watch the migration's `large-diff` signal disappear (`Score 7` → `Score 5`). Use **Reset to defaults** when finished.
7. Connect Rovo Studio, Claude Code, Cursor, or Codex CLI via [docs/mcp.md](docs/mcp.md) and install [skills/change-radar/SKILL.md](skills/change-radar/SKILL.md). Ask: *"In RADAR, what merged since production last deployed, did any deploy fail, and who should review db/migrations?"* Then ask for release notes and blockers for `Radar Demo 2.8.0`.

### Seed demo data

Requires Node `24.22.1+` (or `22.23.4+`) and a Jira API token with project browse, issue create/edit/link/transition, and version admin permissions:

```bash
export JIRA_EMAIL='your-account@example.org'
export JIRA_CLOUD_ID='your-site-cloud-uuid'   # Required only for scoped tokens
# Export JIRA_API_TOKEN via your shell secret manager
npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR
npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR --apply
```

The first command previews planned writes offline. `--apply` idempotently creates 2 versions, 6 release/change issues, 1 `Blocks` dependency link, and 3 deployment receipts. For real CI pipelines, see [docs/evidence.md](docs/evidence.md). (Jira Software's native [Deployments REST API](https://developer.atlassian.com/cloud/jira/software/rest/api-group-deployments/) retrieves single deployments only by exact `(pipelineId, environmentId, deploymentSequenceNumber)` keys and is restricted to `devops:deploymentInfoProvider` apps, whereas issue receipts support direct environment-cutoff JQL queries.)

## Develop, verify offline & distribute

```bash
node --version          # Node 24.22.1+ (or project-local .tools/node-v24.22.1-darwin-arm64/bin)
npm ci
npm test                # 21 offline unit, resolver, seeder & manifest parity tests
npm run verify          # Offline @forge/manifest schema + @forge/lint (0 errors/0 warnings) + UI & Node bundlers
npx forge --version     # Use npx forge so Foundry's `forge` binary on PATH cannot shadow Atlassian CLI
```

To register, deploy, and generate a judge installation link (requires `FORGE_EMAIL` and `FORGE_API_TOKEN`):

```bash
npx forge register 'Change Radar'
npx forge lint
npx forge deploy -e development
npx forge install --demo-site --product jira -e development   # Or --site YOUR-SITE.atlassian.net
npx forge deploy -e production
```

In the Atlassian Developer Console, open **Change Radar → Distribution → Edit**, select **Sharing**, choose **Jira**, save, and copy the installation link ([Distribute your apps](https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app)).

## Platform references

- [Rovo MCP](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) · [Rovo Action](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) · [Read Jira issues with a Rovo MCP tool](https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/) · [Forge manifest reference](https://developer.atlassian.com/platform/forge/manifest-reference/)
- [Jira project page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/) · [Jira admin page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-admin-page/) · [UI Kit Tabs](https://developer.atlassian.com/platform/forge/ui-kit/components/tabs/) · [UI Kit DynamicTable](https://developer.atlassian.com/platform/forge/ui-kit/components/dynamic-table/) · [UI Kit CodeBlock](https://developer.atlassian.com/platform/forge/ui-kit/components/code-block/)
- [Codegeist 2026 rules](https://codegeist2026.devpost.com/rules) · [Forge changelog](https://developer.atlassian.com/platform/forge/changelog/)

## License

[MIT License](LICENSE) © 2026 Abner Huang.
