## Project name

Change Radar

## Elevator pitch

Counting from a failed rollout can hide changes. In Jira, Change Radar shows release teams what changed since the last successful rollout, what blocks a retry and who to ask.

## About the project

### Inspiration

A release engineer has to decide whether to try a failed update again. In our demo, **zero recorded code changes came after the failure, but three recorded changes came after the last success**. Start at the wrong point and you miss an update to existing invoices.

The team still needs to answer one question. **Can we undo the rollout in time** if it fails while those invoices are being updated?

### What it does

Change Radar shows **the last successful rollout in each environment** side by side in Jira. Version 2.8.0 worked in staging, where the team tests a release. It failed in production, where customers use it.

In the Environment Drift tab, **production still counts from 2.7.0**. Three recorded changes have merged into the code since then. Staging counts from 2.8.0 and shows one.

Open Release Readiness for 2.8.0. In the video, **RADAR-5 blocks RADAR-8**. The first task is to verify the invoice update, called a backfill. It carries the release-blocker label. The second is to check how long it takes to roll back in staging.

Select “Who owns db/migrations?” and **the same Jira issue appears beside the recorded author**. We’d hold the retry and ask that person to help verify rollback while an invoice batch is running.

Release Notes Draft **keeps finished work separate from open blockers**. The checkout fix is complete. The invoice check is still open.

### How we built it

We built the Jira project and settings pages with Forge UI Kit. **Jira’s Fix versions field tells us which tasks belong to a release.** The app reads Jira with the current user’s permissions.

For deployment history, **a pipeline or our sample script adds records to Jira issues** using labels and issue properties. Each rollout record gives the environment, outcome and time. A code change record can include when it merged, which files changed, the line count and the author.

### Challenges

We needed to **keep the failure visible without restarting the count**. We use the latest success we can see for each environment. If we can’t find one, we show that the time window is unknown. We flag searches that reach the page limit with more results to read.

### Accomplishments

A reviewer can **account for all seven points** on the invoice change. Under the default rules, sensitive files add three, a complete file list with no matching test files adds two, and 725 changed lines clear the 400-line threshold for two more.

The worker build has no file list. That check stays unknown and adds no points. **All 20 offline tests passed**, including cases for missing records and failed rollouts.

### What we learned

A list of changed files **can’t tell us whether tests ran**. Showing which files matched and what data is missing gives the reviewer a better question to ask. Which tests covered the invoice update?

### Best app with Atlassian MCP

Through Forge’s rovo:mcp module, **six read-only tools use the same release logic as the Jira page**. MCP lets an AI agent call those tools. It can look up the last successful production rollout, then find who worked on a folder in the results.

A release engineer can **check the agent’s answer against Jira** using the rollout and change issue keys. Our [open-source agent skill](https://github.com/imfeng/change-radar/blob/main/skills/change-radar/SKILL.md) tells the agent to cite those records and flag incomplete results.

### What's next

We’d like to let build pipelines **send signed rollout records directly to Forge** and add a timeline showing how each fix changes the review.

## Built with

Atlassian Forge, Jira Cloud, Rovo, Atlassian MCP, Forge UI Kit, Forge KVS, Jira REST API, JQL, JavaScript, Node.js, React

## Try it out

https://github.com/imfeng/change-radar

## What date did you start this project?

2026-12-01

## New or Existing before October 27, 2026

New

## Testing instructions for the judges

1. Install Change Radar. As a site admin, open the installation link and choose a Jira Cloud test site. Create a software project with key RADAR. In Space settings, open Features and enable Releases. Check that tasks have Fix versions and Labels. Use a space admin account that can manage versions, create and edit issues, link them and move them to Done. Open Change Radar in project navigation and grant access if prompted.

2. Try your own tasks without a script or an AI agent. In Releases, select Create version, name it Retry and leave it unreleased. Create two tasks, Checkout fix and Verify rollback. Set Fix versions to Retry on both. Move Checkout fix to Done. Leave Verify rollback open and give it the release-blocker label. If linking is enabled, create a third open task outside Retry. Link it so Verify rollback is blocked by that task.

3. Select Refresh data in Change Radar. In Release Readiness, choose Retry. Look for Verify rollback, its label and any linked blocker. In Release Notes Draft, find Checkout fix under completed work and Verify rollback under open blockers. On a fresh project, Environment Drift should show no successful deployment receipt. A Jira version alone gives no deployment history.

4. Change one thing. Move Verify rollback to Done in Jira. Once Jira indexes the change, refresh Change Radar. Check that Verify rollback moves from open blockers to completed work in the draft. Reopen it and refresh before the optional agent check.

5. Optional video example. Use a disposable project with standard Description, Labels and Fix versions fields, no extra required fields and Jira issue linking enabled with the standard Blocks type. Download the repository under Try it out. With Node.js 24.22.1, run this from the repository root, replacing YOUR-SITE with your test site name.

npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR

This previews the sample without writing to Jira. To create the issues, versions and simulated deployment records, set JIRA_EMAIL and JIRA_API_TOKEN privately in your local environment. For scoped credentials, also set JIRA_CLOUD_ID. Repeat the command with --apply. If prompted, move the indicated issues to Done manually.

6. Once Jira indexes the sample, refresh Change Radar. In Environment Drift, expect production at 2.7.0 with one later failure and three merges. Select Inspect for staging to see 2.8.0 and one merge. In Release Readiness, choose Radar Demo 2.8.0. Find the 725-line invoice backfill, its score of 7 under the default rules and the rollback task it blocks. Select Who owns db/migrations? and match the author’s Jira issue to the backfill. Issue numbers may differ from the video.

7. Optional MCP check. With Rovo enabled and permission to create agents, open Ask Rovo. Open the agent selector, choose Create agent and skip to manual setup. Under Tools, choose Add tools, Connected apps, Change Radar. Add the six tools, name the test agent and publish it on the test site.

8. Select the agent. For your own tasks, ask “What blocks version Retry in RADAR? Cite the Jira keys.” Compare those keys with Release Readiness. With the sample, ask “What merged since production last succeeded in RADAR, and who worked on db/migrations? Cite the deployment and change issue keys.” Compare the keys with Environment Drift and Who to Ask.

## App ID

5d739949-562b-4563-a4bc-9fe291469724

## Explain how your project meets the main technology requirement

Change Radar runs on Atlassian Forge. Its Jira project page and six read-only Atlassian MCP tools call the same release logic. Forge resolvers query Jira Cloud as the current user. Jira admins can set sensitive file patterns, test file patterns and the size threshold on the settings page. Forge KVS stores the rules for the installation. The rovo:mcp module exposes deployment history, release issues, risks, blockers, reviewer lookup and draft notes.

## Category

Apps for Software Teams

## Please explain why you chose the above track

The engineer deciding whether to retry a release needs to know what could go wrong for customers. In the demo, the team could start updating invoices again before checking whether it can roll back in time. Change Radar points to the open check and a person who can help.

## Bonus

Best app with Atlassian MCP

## Experience building with Forge

Forge let us reuse the same release logic in Jira and in MCP tools. The Forge CLI version we used rejected the new app.rovo metadata in the manifest. We left that block commented out. A validation message naming the first compatible CLI version would have helped.

## Which AI tools have you leveraged

Claude Code coordinated the work, recorded the live demo and handled submission steps. OpenAI Codex helped write and review the code and copy, deployed the app, seeded demo data and edited the video. Cursor assisted with development. Grok Bot filled in the Devpost form. We used macOS text-to-speech for narration.

## Installation link

{{INSTALL_LINK}}

## Video demo link

{{YOUTUBE_LINK}}
