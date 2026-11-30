# Change Radar

Change Radar gives release engineers, reviewers, and coding agents a shared answer to two questions: what merged after the last successful deployment, and what needs attention before the next release?

Open it from a Jira project to compare environments, find release blockers, and see why a change was flagged. Use the same data from a Rovo Studio agent or an MCP-compatible coding client to draft notes or find someone who has worked on a path.

## How it works

- Jira fix versions and enhanced issue search define release membership. Changes and deployment receipts are structured properties on visible Jira issues. A receipt records environment, outcome, and timestamp. The app uses the newest successful receipt and compares exact UTC timestamps. A Jira version’s release date does not supply an environment baseline.
- The risk score adds 3 points for a sensitive path and 2 points each for a complete diff with no matching test path, zero recorded Jira issue links, and a diff at or above the configured size. Missing data is shown as unknown. The score directs review and has no deployment side effects.
- The blocker list includes unfinished release issues, explicitly tagged release blockers, and visible upstream blocking links. Draft notes group completed issues by Jira issue type. Path contacts are suggested from recorded authors or Jira assignees.
- Forge UI Kit and six read-only Forge actions use the same backend. Jira requests run as the invoking user via `requestJira`. Forge KVS stores installation-wide rules. Saving settings requires Jira’s global **Administer Jira** permission. Jira records are queried on demand.
- Each query scans up to four Jira result pages and returns up to 30 rows per list. `partial` means the Jira scan had more pages. `omitted` counts rows beyond the response limit within the scanned set.

[Forge Jira authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/) · [Jira enhanced issue search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/) · [Jira project versions](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-project-versions/) · [Jira issue linking model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/) · [Jira permissions](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-permissions/) · [Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs/)

## Judge walkthrough

1. Open the submission’s Forge installation link. Select a Jira test site you administer, then install **Change Radar**.
2. Create a Jira Software project with a standard workflow, version support, and the Labels and Fix versions fields. Use a dedicated demo project such as `RADAR`.
3. Run the seed command below. Open the project, select **Change Radar** in its navigation, and grant app access if prompted. Give Jira a moment to index the new issues.
4. Select **Radar Demo 2.8.0**. The invoice migration should rank high because it touches migration and infrastructure files, lacks a recorded test-file change, and exceeds the default line threshold. The contract change should show a missing Jira link. The worker-build record should show unknown evidence.
5. Compare `production` and `staging`. Production has three recorded merges after its successful receipt. Staging has one. The later failed production receipt is ignored. A new environment with no receipts shows an explicit missing baseline.
6. In **Jira settings → Apps → Manage apps**, select **Configure** for Change Radar and change the threshold from 400 to 1,000. Refresh the project page and check that the migration’s large-diff signal disappears. Restore the setting when finished.
7. Connect a client using [the MCP guide](docs/mcp.md). Ask: “In RADAR, what changed since production deployed, and who should review db/migrations?” Then ask for draft notes or blockers for **Radar Demo 2.8.0**.

Use the installation link supplied with the entry. Source-build and link-generation instructions follow. [Forge distribution guide](https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app)

### Seed demo data

From a checkout of the source, use Node 24.22.1 or later in the Node 24 line. Supply a Jira API token and user with permission to browse the demo project, create and edit issues, transition issues, and administer project versions. For a scoped Jira token, set `JIRA_CLOUD_ID` and grant the Jira permissions for issue reads and writes and version creation. The seed script checks that the Cloud ID belongs to the named site. For example:

```bash
export JIRA_EMAIL='your-account@example.org'
export JIRA_CLOUD_ID='your-site-cloud-uuid'
# Supply JIRA_API_TOKEN through your shell's secret workflow.
npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR
npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR --apply
```

The first command previews planned writes. The second command creates two versions, six release issues, and three simulated deployment receipts as real Jira issues with a demo marker. After Jira indexes a run, re-running reuses seeded issues and versions. Run one seed process per project. If the workflow requires intermediate transitions, the script prints the issue keys to move to Done manually.

For a new project or CI pipeline, see [recording change and deployment evidence](docs/evidence.md). The demo runs on Jira alone. Bitbucket Pipelines or another CI provider can publish the same Jira evidence and attach a source URL. This build does not call Bitbucket directly. The documented provider-facing Jira deployment API retrieves an individual deployment by exact pipeline, environment, and sequence identifiers. [Jira deployment API](https://developer.atlassian.com/cloud/jira/software/rest/api-group-deployments/) · [Forge Bitbucket authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestbitbucket/) · [Jira API tokens](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/) · [Find your Cloud ID](https://support.atlassian.com/jira/kb/retrieve-my-atlassian-sites-cloud-id/)

## Develop and distribute

```bash
node --version
npm ci
npm test
npx forge --version
```

The local build used Node 24.22.1 from a checksum-verified Node.js tarball unpacked into this project's ignored `.tools/` directory. The global Node installation was not modified. Use the project-local Atlassian CLI through `npx forge`; a bare `forge` may resolve to Foundry. [Forge CLI requirements](https://developer.atlassian.com/platform/forge/getting-started/)

Set `FORGE_EMAIL` and `FORGE_API_TOKEN` in your shell, then run the following. The first command replaces the placeholder app ID in the checked-in manifest. Skip registration on subsequent runs for the same app.

```bash
npx forge register 'Change Radar'
npx forge lint
npx forge deploy -e development
npx forge site provision   # If you need a demo site
npx forge install --demo-site --product jira -e development
```

If you already have a Jira development site, use `npx forge install --site YOUR-SITE.atlassian.net --product jira -e development` instead. See [STATUS.md](STATUS.md) for the known CLI schema mismatch involving the newly documented `app.rovo` field and current verification status.

After you verify the development installation, deploy with `npx forge deploy -e production`. In the app’s Atlassian Developer Console, open **Distribution**, enable **Sharing**, complete the form, and copy the installation link. Test a clean installation before publishing the link. [Register reference](https://developer.atlassian.com/platform/forge/cli-reference/register/) · [Deploy reference](https://developer.atlassian.com/platform/forge/cli-reference/deploy/) · [Distribute your app](https://developer.atlassian.com/platform/forge/distribute-your-apps/)

## Platform references

- [Rovo MCP](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) · [Action handler and payload](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) · [App metadata](https://developer.atlassian.com/platform/forge/manifest-reference/#rovo-metadata) · [Rovo MCP with Jira](https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/)
- [Modern Forge UI Kit](https://developer.atlassian.com/platform/forge/ui-kit/) · [Forge resolver](https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/) · [Jira project page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/) · [Jira admin page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-admin-page/)
- [Jira issues](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) · [Jira issue properties](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-properties/) · [Jira projects](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-projects/) · [Codegeist rules](https://codegeist2026.devpost.com/rules)
