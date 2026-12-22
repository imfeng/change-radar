# Change Radar

**Know what's blocking your release before you try again.** In 2012, Knight Capital missed one server in an update. One attempt to fix it [made the problem worse](https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf). **About 45 minutes of trading errors cost the company more than [$460 million](https://www.sec.gov/newsroom/press-releases/2013-222).** Change Radar gives release teams the facts in Jira before they try again: every recorded merge since the last release that worked, the open tasks that still block them and who wrote the risky change.

In Jira, **Hold for review** points to RADAR-5, an open task to verify the invoice update. Three cards show the last successful production release (2.7.0), three recorded merges since then and who to ask. Sam Rivera wrote the invoice change.

Select **Ask Change Radar AI**. In our demo, Rovo recommends waiting and links to four open tasks. Only RADAR-5 carries the release-blocker label. It blocks RADAR-8, the rollback check in staging.

Expand Evidence to see why the counts differ. Version 2.8.0 worked in staging and failed in production. Staging shows one merge since its last success. Production still shows three. The release engineer decides whether to retry.

## Demo and video

[Video walkthrough script](VIDEO.md)

- [How it works](docs/gallery/01-how-it-works.png)
- [AI in action](docs/gallery/02-ai-in-action.png)
- [Key screen](docs/gallery/03-key-screen.png)

## How it works

- **Environment baselines & failed-rollout isolation:** Jira Fix Versions and enhanced JQL search (`/rest/api/3/search/jql`) define release membership, while structured Jira issue properties (`change-radar.change` and `change-radar.deployment`) record change diffs and deployment receipts. Change Radar anchors each environment (`production`, `staging`, etc.) to the newest `successful` receipt using exact RFC 3339 UTC timestamps (`Z` or `+00:00`, up to nanosecond precision) and explicitly surfaces any newer `failed` or `rolled_back` receipts (`ignoredFailedDeployments`) without advancing the cutoff.
- **Explainable risk scoring vs. explicit unknowns:** Sensitive path globs add **3 points**; a complete diff (`pathsComplete: true`) with zero matching test files adds **2 points**; an explicit zero-link record (`issueKeys: []`) adds **2 points**; and a diff at or above `largeDiffLines` (default **400**) adds **2 points**. Absent metadata never becomes a false penalty—it is reported under `Unknown` (`0 points`).
- **Blockers, release notes & path ownership:** Blockers combine unfinished release issues, `release-blocker` labels, and upstream `Blocks` (`is blocked by`) Jira links. Release notes group completed issues by Jira issue type into copy-ready Markdown while keeping open blockers and flagged risks separate. Path contacts rank recorded change authors ahead of Jira assignees.
- **Zero-egress, read-only user security:** All four UI tabs and all six `rovo:mcp` actions share one `nodejs24.x` Forge backend with **zero external `remotes`** and **zero Jira write scopes** (`read:jira-work` + `storage:app` only). Every Jira call executes as the invoking user via `api.asUser().requestJira(...)`. Risk rules live in strictly consistent Forge KVS (`@forge/kvs`), gated behind Jira's global **Administer Jira** permission.
- **Bounded pagination:** Each JQL scan reads up to 4 pages (200 issues) and returns up to 30 rows per list (`partial: true` flags unvisited pages; `omitted` counts rows beyond 30 within the scanned set).

[Forge Jira authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/) · [Jira issue linking model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/) · [Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs/) · [Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)

## Judge walkthrough

1. As site admin, install Change Radar on a Jira Cloud test site. Create a disposable software project with key RADAR. In Space settings, open Features and enable Releases. Use an account that can manage versions and create, edit, link and close issues.

2. For a quick test, create an unreleased version called Retry. Create two tasks with Fix versions set to Retry. Move “Checkout fix” to Done. Leave “Verify rollback” open with the label release-blocker. Skip to step 5.

3. For the video sample instead, enable issue linking with the Blocks type. Use standard fields with no extra required fields. Download the repository under Try it out. With Node.js 24, preview the sample from the repository root, replacing YOUR-SITE.

npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR

4. The preview writes nothing. To create sample issues, versions and simulated rollouts, set JIRA_EMAIL and JIRA_API_TOKEN privately in your environment. For scoped tokens, set JIRA_CLOUD_ID too. Repeat the command with --apply. Move any indicated issues to Done.

5. After Jira indexes the issues, open Change Radar in project navigation. Grant access if prompted. Look for “Hold for review” with the invoice check in the sample or “Verify rollback” in Retry.

6. Check the three cards. In the sample, “Last success” shows Radar Demo 2.7.0 with 2.8.0 marked failed. “Changes since then” shows 3 recorded merges. “Who to ask” shows Sam Rivera. Retry alone has no rollout history.

7. With Rovo Chat enabled, click Ask Change Radar AI. Send the question if it stays in the composer. Check the cited Jira keys against Evidence. Wording and issue numbers may vary.

8. Expand Evidence. In Environment Drift, compare production’s three recorded merges with staging’s one. With only Retry, expect no successful deployment record.

9. In Release Readiness, check the Fix version. For Radar Demo 2.8.0, find the 725-line invoice change, Score 7 and the rollback task it blocks. For Retry, find Verify rollback.

10. For the sample, click “Who owns db/migrations?” on the invoice change. In Who to Ask, check that the Jira key beside Sam Rivera links to the invoice task.

11. In Release Notes Draft, find the completed checkout fix and the separate Open Release Blockers section. For Retry, move Verify rollback to Done in Jira. After indexing, click Refresh data to see it under completed work. Reopen it and refresh before the optional MCP test.

12. Optional MCP test for agent creators. In Ask Rovo, choose Create agent from the agent selector, then “skip to manual step”. Under Tools, select Add tools, Connected apps, then Change Radar. Add all six tools, name the agent and select Publish on the test site.

13. Ask your agent “What blocks Radar Demo 2.8.0 in RADAR? Cite the Jira keys.” For the quick test, substitute Retry. Compare the answer with Release Readiness.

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
