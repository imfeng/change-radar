## Project name

Change Radar

## Elevator pitch

Know what's blocking your release before you try again. Change Radar uses Jira to show what merged since the last successful rollout, what’s still open and who to ask.

## About the project

**Know what's blocking your release before you try again.**

Your release failed. Would you hit retry? In 2012, Knight Capital missed one server in an update. One attempt to fix it [made the problem worse](https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf). **About 45 minutes of trading errors cost the company more than [$460 million](https://www.sec.gov/newsroom/press-releases/2013-222).** Change Radar gives release teams the facts in Jira before they try again:

- **See what changed.** Every recorded merge since the last release that worked.
- **See what still blocks you.** Ask the AI and follow its links to the open Jira tasks.
- **Know who to ask.** The person who wrote the risky change.

### Inspiration

The production rollout failed. Should we try again? In our demo, Jira shows no recorded merges after the failure. Count from **the last successful rollout** and you find three. One changes existing invoices. Could we roll it back while a batch is running?

### What it does

In Jira, **Hold for review** points to RADAR-5, an open task to verify the invoice update. Three cards show the last successful production release (2.7.0), three recorded merges since then and who to ask. Sam Rivera wrote the invoice change.

Select **Ask Change Radar AI**. In our demo, Rovo recommends waiting and links to four open tasks. Only RADAR-5 carries the release-blocker label. It blocks RADAR-8, the rollback check in staging.

Expand Evidence to see why the counts differ. Version 2.8.0 worked in staging and failed in production. Staging shows one merge since its last success. Production still shows three. The release engineer decides whether to retry.

### How we built it

We built the project and settings pages with Forge UI Kit. Change Radar reads Jira with your permissions. The Fix versions field tells us which issues belong to a release.

A build pipeline or our sample script records rollouts and code changes on Jira issues using labels and issue properties. The app can then compare rollout times with merge times and link changed files to their authors.

### Challenges

A failed rollout belongs in the history, but it shouldn’t restart the count. We count from the latest success recorded for each environment. We flag partial searches, unknown merge times and missing deployment history.

### Accomplishments

**All 21 offline tests passed.** Under the default rules, the invoice change scores 7. It touches sensitive files (+3), lists no matching test files in a complete file list (+2) and changes 725 lines, above the 400-line threshold (+2).

### What we learned

A file list can’t tell us whether tests ran. We’d ask which tests covered the invoice update. When a build has no file list, we mark that check unknown and add no points.

### Best app with Atlassian MCP

Our Rovo agent uses **six read-only tools**. Other agents can use the same tools through Atlassian MCP. The tools and the Jira page use the same release rules. Our [open-source agent skill](https://github.com/imfeng/change-radar/blob/main/skills/change-radar/SKILL.md) tells agents to cite Jira records and flag incomplete results.

### What's next

We’d like to accept signed rollout records from build pipelines and show how each fix changes the review over time.

## Built with

Atlassian Forge, Jira Cloud, Rovo, Atlassian MCP, Forge UI Kit, Forge KVS, Jira REST API, JQL, JavaScript, Node.js, React

## Try it out

https://github.com/imfeng/change-radar

## What date did you start this project?

2026-12-01

## New or Existing before October 27, 2026

New

## Testing instructions for the judges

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

## App ID

5d739949-562b-4563-a4bc-9fe291469724

## Explain how your project meets the main technology requirement

Change Radar runs on Atlassian Forge. Its Jira project page, Rovo agent (rovo:agent) and six Atlassian MCP tools (rovo:mcp) share the same release logic. Forge resolvers read Jira as the current user. The tools cover deployment history, release issues, risks, blockers, reviewers and draft notes. Admins configure file patterns and the size threshold in Jira. Forge KVS stores those rules.

## Category

Apps for Software Teams

## Please explain why you chose the above track

Release engineers have to decide whether to retry a failed rollout. In our demo, they can see who changed the invoice code and which rollback check is still open before trying again.

## Bonus

Best app with Atlassian MCP

## Experience building with Forge

We reused the same release logic in Jira and MCP. Our Forge CLI rejected app.rovo in the manifest, so we left that block commented out. It would help if the error named the first compatible CLI version.

## Which AI tools have you leveraged

Claude Code coordinated the work, made the gallery images, recorded the live demo and handled submission steps. OpenAI Codex helped write and review the code and copy, deployed the app, seeded demo data and edited the video. Cursor assisted with development. Grok Bot filled in the Devpost form. We used ElevenLabs text-to-speech for narration.
