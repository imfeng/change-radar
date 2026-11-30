# Change Radar

- **Category** — Apps for Software Teams
- **Bonus** — Best app with Atlassian MCP

## Inspiration

During release review, “Did this merge after production shipped?” and “Who can explain the migration?” are different questions from “What is in the Jira fix version?” We built Change Radar so a reviewer can answer all three without reconstructing the release across separate windows.

## What it does

Change Radar shows the latest successful deployment receipt by environment, the recorded merges since that receipt, and the Jira issues and blockers for a chosen fix version. It explains risk scores with observable signals such as a migration path, a large diff, a complete diff without test-file changes, or a change source that reports zero Jira links. Coding agents can query the same view to find a contact or draft release notes with issue references.

## How we built it

We built a Forge UI Kit project page and a Jira admin page. The project page and MCP tools share a Forge backend that reads Jira Cloud as the current user. It joins fix versions, issue status and dependency links with structured Jira change evidence and deployment receipts. An install-specific Forge KVS record stores risk rules. The demo seeder creates Jira versions and issues so each result can be traced back to a Jira record.

## Challenges

Release dates and environment deployment timestamps answer different questions. We chose an explicit deployment receipt per environment and ignored failed runs when calculating the baseline. We also separated absent data from negative signals. Missing diff metadata leaves a coverage gap. A complete path list with no test-file match produces a review signal.

## Accomplishments

One release review works in Jira and through six MCP actions. A Jira admin can adjust sensitive path globs, test path globs, and the large-diff threshold. The same change evidence can produce a different result when viewed from staging and production. The outputs include Jira references and surface partial scans.

## What's next

Add a native CI connector for automatic ingestion and show how records change as a candidate moves through staging into production. Gather reviewer feedback on which signals help prioritize review and which create noise.

## How it meets the technology requirement

Change Radar is a Forge app integrating Jira Cloud through a Jira project page, a Jira admin page, Forge functions, and authenticated Jira Cloud REST calls. The Jira data drives the analysis. The seeder is a separate tool for reproducing the example on a test site. [Codegeist requirements](https://codegeist2026.devpost.com/rules) · [Forge Jira modules](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/) · [Forge Jira authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/)

## Best app with Atlassian MCP

The Forge manifest declares `rovo:mcp` and connects it to six read-only Forge actions. Rovo Studio agents and third-party MCP clients can request project/environment deltas, release issues, risk explanations, suggested contacts, blockers, or draft notes. The repo includes an MIT-licensed skill and client setup guide for adopting the tools in a coding workflow. [Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) · [Client setup](docs/mcp.md) · [Change Radar skill](skills/change-radar/SKILL.md)

## Submission links

- Forge install link — add after a clean installation has been verified.
- Public YouTube demo — add after recording with the deployed build.
