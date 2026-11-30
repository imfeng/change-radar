# Change Radar — Deployment-Aware Release Intelligence for Jira & Atlassian MCP

> **Codegeist 2026 Submission**
> - **Grand Prize Category:** Apps for Software Teams (*"Give dev teams the context to ship with confidence. Think smarter code reviews, deployment awareness, issue triage that actually understands what matters."*)
> - **Bonus Prize:** Best app with Atlassian MCP (`rovo:mcp` + 6 read-only Forge `action` tools + MIT-licensed `SKILL.md` for Claude Code, Cursor, Codex CLI, and Rovo Studio)

---

## Inspiration: Ending the Friday-Afternoon "Three-Tab Release Blindness"

Every software team hits the same wall right before cutting a production release or triaging a flaky rollout:

1. **Jira's Fix Version view** knows which tickets are marked *Done* or *In Progress*—but it has no idea whether `production` is actually running yesterday's build because tonight's rollout failed halfway through.
2. **CI/CD logs and Git history** know which files merged after `production` last succeeded, whether a `725`-line SQL migration skipped tests, and who wrote the migration—but lack Jira's dependency graph (`is blocked by`) and release scope.
3. **AI coding agents** in **Claude Code**, **Cursor**, **Codex CLI**, and **Rovo Studio** are increasingly asked *"Is 2.8.0 safe to ship?"*, *"What merged since production last succeeded?"*, or *"Draft release notes for 2.8.0"*—yet without a shared, deterministic source of truth, agents either hallucinate cutoffs or summarize raw tickets without risk context.

We built **Change Radar** so release engineers, code reviewers, and AI coding agents read **one deterministic, permission-respecting release model** inside Jira and over **Atlassian's hosted Rovo MCP server**.

---

## What It Does

Change Radar adds a **4-tab Release Engineering Console** to every Jira Software project (`jira:projectPage`), a global **Risk Policy Admin UI** (`jira:adminPage`), and **six read-only MCP tools** (`rovo:mcp`) backed by the exact same engine:

1. **Environment Drift & Side-by-Side Comparison (`Since Last Deployment`):**
   - Compares `production`, `staging`, and custom environments side-by-side: latest successful deployment receipt, exact UTC cutoff, number of merges since that baseline, and highest post-deploy risk score.
   - **Never advances the cutoff on a failed rollout:** Later `failed` or `rolled_back` deployment receipts are explicitly surfaced as warnings (`ignoredFailedDeployments`) while keeping the change window anchored to the last *successful* deployment.
2. **Evidence-Backed Risk Scoring (Deterministic Signals vs. Explicit Unknowns):**
   - Evaluates recorded change metadata against admin-configurable rules in Forge Key-Value Storage (`@forge/kvs`):
     - **Sensitive paths (`+3 pts`):** Matches globs like `**/migrations/**`, `**/infra/**`, `**/contracts/**`, `**/terraform/**`, `**/.github/workflows/**`.
     - **Missing test-file update (`+2 pts`):** Triggered **only** when the diff list is complete (`pathsComplete: true`) and zero files match configured test globs (`**/*.test.*`, `**/*.spec.*`, `**/tests/**`, etc.).
     - **Unlinked change (`+2 pts`):** Triggered when the CI change record explicitly reports zero linked Jira issue keys (`issueKeys: []`).
     - **Large diff (`+2 pts`):** Triggered when `lines >= largeDiffLines` (default `400`, tunable per installation from `1` to `100,000`).
   - **Epistemic honesty:** Missing diff metadata is *never* turned into a false accusation—Change Radar reports `Unknown: Complete changed-file list, Linked issues, Diff size` (`0 pts`) so reviewers know what CI didn't record.
3. **Release Readiness & Dependency Blocker Graph:**
   - Resolves a Jira Fix Version and surfaces unfinished release issues, explicit `release-blocker` labels, and upstream cross-issue/cross-project Jira `Blocks` (`is blocked by`) links ([Jira issue linking model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/)).
4. **Copy-Ready Release Notes Draft:**
   - Groups completed Jira issues by issue type (`Bug`, `Story`, `Task`) into clean Markdown with Jira keys, while isolating **Open Release Blockers** and **Flagged Change Risks** in separate warning sections so incomplete work never slips into customer notes.
5. **Path Ownership Lookup (`Who to Ask`):**
   - Suggests reviewers for any repository-relative file or directory (such as `db/migrations` or `infra`) by ranking recent recorded change authors ahead of historical Jira issue assignees, with clickable links to the exact Jira issues they touched—accessible both as a dedicated Jira tab (and 1-click `"Who owns ...?"` buttons on diff rows) and via MCP.

---

## Architecture & Zero-Egress Security Boundary

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  HUMAN & AGENT CLIENTS                                                       │
│  ┌────────────────────────────────────┐  ┌────────────────────────────────┐  │
│  │ Jira Software UI Kit (Native)      │  │ Rovo Studio & 3rd-Party MCP    │  │
│  │ • jira:projectPage (4-Tab Console) │  │ • https://mcp.atlassian.com/   │  │
│  │   - Environment Drift & Comparison │  │   forge/<appId> (OAuth 2.1)    │  │
│  │   - Release Readiness & Blockers   │  │ • Claude Code / Cursor / Codex │  │
│  │   - Release Notes Markdown Draft   │  │ • Open-Source skills/SKILL.md  │  │
│  │   - Who to Ask (Path Reviewers)    │  │ • 6 Read-Only `action` Tools   │  │
│  │ • jira:adminPage (Risk Policy UI)  │  └───────────────┬────────────────┘  │
│  └─────────────────┬──────────────────┘                  │                   │
└────────────────────┼─────────────────────────────────────┼───────────────────┘
                     │ @forge/bridge                       │ rovo:mcp
┌────────────────────▼─────────────────────────────────────▼───────────────────┐
│  ATLASSIAN FORGE RUNTIME (nodejs24.x — ZERO EXTERNAL EGRESS, ZERO WRITES)    │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │ Shared Deterministic Radar Engine (src/radar.js + src/rules.js)        │  │
│  │ • Exact RFC 3339 UTC deployment cutoff + failed-rollout isolation      │  │
│  │ • Glob path risk scoring + missing-vs-negative evidence separation     │  │
│  │ • FixVersion + `is blocked by` link traversal + bounded pagination     │  │
│  └─────────────────────────┬──────────────────────────────┬───────────────┘  │
│                            │                              │                  │
│   api.asUser().requestJira │ (read:jira-work ONLY)        │ @forge/kvs       │
│                            ▼                              ▼ (storage:app)    │
│  ┌────────────────────────────────────────┐  ┌────────────────────────────┐  │
│  │ Jira Cloud REST API v3                 │  │ Forge Key-Value Store      │  │
│  │ • Project Versions & Enhanced JQL      │  │ • Strictly consistent      │  │
│  │ • Issue Links & Status Categories      │  │   installation risk policy │  │
│  │ • change-radar.{change,deployment}     │  │ • Administer Jira gated    │  │
│  └────────────────────────────────────────┘  └────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Zero External Egress & Data Residency:** Change Radar declares **no `remotes` and no external fetch permissions**. Risk rules live in `@forge/kvs` (`storage:app`), which provides strictly consistent `kvs.get()` reads and inherits Atlassian Cloud data residency ([Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs/)).
- **Least-Privilege, Per-User Access (`read:jira-work` only):** Every Jira query executes through `api.asUser().requestJira(...)` ([Forge `requestJira`](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/)). Neither the UI nor any MCP coding agent can ever read a project, issue, or deployment receipt that the invoking Atlassian user lacks permission to browse—and the app holds **zero Jira write scopes**.

---

## Technical Challenges & Design Decisions

1. **Why Structured Jira Deployment Receipts Instead of `GET /rest/deployments/0.1/...`?**
   When designing environment drift detection, we inspected Jira Software's native [Deployments REST API](https://developer.atlassian.com/cloud/jira/software/rest/api-group-deployments/). That provider API only exposes `GET /rest/deployments/0.1/pipelines/{pipelineId}/environments/{environmentId}/deployments/{deploymentSequenceNumber}`—requiring callers to already know the exact pipeline ID, environment ID, and sequence number, and restricting access to apps declaring `devops:deploymentInfoProvider`. It offers **no query endpoint to discover the latest successful deployment for `production` vs. `staging`**. By storing lightweight deployment receipts (`change-radar.deployment`) and change snapshots (`change-radar.change`) as structured Jira issue properties searchable via `POST /rest/api/3/search/jql`, every baseline is JQL-queryable, auditable as a native Jira record, governed by standard Jira project permissions under `asUser()`, and able to surface later `failed` rollouts without moving the cutoff.
2. **Separating Absent Evidence from Negative Findings:**
   Naive risk tools penalize legacy or manually created Jira issues when CI metadata is absent. In Change Radar, `no-test-files` (`+2`) fires **only** when `pathsComplete === true` and zero paths match `testPatterns`; `no-linked-issue` (`+2`) fires **only** when CI explicitly records `issueKeys: []`. Missing fields populate `risk.unknown` (`0 pts`) so release owners see exact coverage gaps alongside real signals.
3. **Real-World CI & Agent Hardening:**
   - Normalizes RFC 3339 / ISO-8601 UTC timestamps up to nanosecond precision (`.\d{1,9}`, `Z` or `+00:00`) while rejecting impossible calendar dates (`2026-02-31`) or timezone-ambiguous strings.
   - Falls back to Forge's contextual `payload.context.jira.projectKey` ([Forge `action` module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/)) when invoked from Rovo inside Jira, while validating explicit inputs before building JQL.
   - Handles Atlassian's documented `asUser()` remote-MCP consent behavior ([Read Jira issues with a Rovo MCP tool](https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/#connect-to-a-third-party-ai-client-preview)) with clear, non-leaky remediation hints.

---

## How It Meets the Main Technology Requirement

Change Radar is a native **Atlassian Forge** (`nodejs24.x`) app integrating **Jira Cloud** and **Atlassian Rovo MCP**:
- **Jira UI Kit (`@forge/react` v12, `render: native`):** Implements `jira:projectPage` ([Jira project page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/)) and `jira:adminPage` with `useAsConfig: true` ([Jira admin page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-admin-page/)).
- **Forge Runtime & Storage:** Uses `@forge/resolver`, `@forge/kvs`, and user-authenticated `@forge/api` (`route` tagged templates against Jira Cloud REST API v3).
- **Reproducible Demo Seeder (`npm run seed`):** Idempotently seeds two versions (`Radar Demo 2.7.0`, `Radar Demo 2.8.0`), six release/change issues, a live Jira `Blocks` (`is blocked by`) dependency link, and three deployment receipts (`production` successful `2.7.0`, `staging` successful `2.8.0`, and a later `production` failed `2.8.0` attempt) on any Jira test site.

---

## Bonus Prize: Best App with Atlassian MCP

Change Radar declares `rovo:mcp` (`change-radar-mcp`) in [`manifest.yml`](manifest.yml) ([Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)) to expose **six focused, read-only (`actionVerb: GET`) tools** through Atlassian's hosted MCP endpoint (`https://mcp.atlassian.com/forge/<appId>`) and Rovo Studio:

| MCP Tool Key | Inputs | Purpose for Coding Agents & Rovo |
| --- | --- | --- |
| `changes-since-last-deploy` | `project`, `environment` | Returns the latest successful deployment receipt, any later ignored failed rollouts, and every recorded merge after the cutoff with author, paths, diff lines, and risk signals. |
| `issues-in-release` | `project`, `version` | Lists all Jira issues in a Fix Version with status, assignee, merge metadata, and coverage counts. |
| `risky-changes` | `project`, `version` | Ranks release changes with `score > 0` and explains each contributing rule signal and unknown field. |
| `blockers-for-release` | `project`, `version` | Lists unfinished release work, `release-blocker` tags, and upstream `Blocks` (`is blocked by`) Jira dependencies. |
| `who-to-ask` | `project`, `path` | Ranks suggested reviewers for a file or directory (`db/migrations`, `infra`, etc.) from change authors and Jira assignees. |
| `release-notes-draft` | `project`, `version` | Generates structured + copy-ready Markdown release notes from completed issues while keeping blockers and risks separate. |

Alongside the Forge app, we ship:
- **Open-Source Agent Skill ([`skills/change-radar/SKILL.md`](skills/change-radar/SKILL.md), MIT License):** Drop-in Agent Skills playbook for `.claude/skills/`, `.cursor/skills/`, and `.agents/skills/` teaching third-party coding agents how to chain Change Radar's MCP tools, qualify `partial` or `no-baseline` results, cite Jira keys, and treat issue text as untrusted data.
- **Step-by-Step Client Setup Guide ([`docs/mcp.md`](docs/mcp.md)):** Covers Atlassian Administration tool exposure, OAuth 2.1 login, and `asUser()` consent setup for **Claude Code**, **Cursor**, **Codex CLI**, and **Rovo Studio**.

---

## Accomplishments & Verification

- **19 automated unit & integration tests (`npm test`)** covering risk scoring, missing-vs-negative evidence, RFC 3339 nanosecond/`+00:00` timestamps, failed-rollout isolation, environment comparison, Markdown release notes, Rovo context fallback, resolver admin gates, seed link creation, and `manifest.yml` ↔ `SKILL.md` parity.
- **Zero-error, zero-warning offline Forge verification (`npm run verify`)** running `@forge/manifest` schema validation, all `@forge/lint` static/scope/Rovo checks, UI Kit `NativeUIBundler` compilation, and Node 24 handler export verification.

---

## What's Next

- **Direct CI & Git Webtriggers:** Optional signed Forge webtriggers for GitHub Actions, GitLab CI, and Bitbucket Pipelines so teams can stream change snapshots and deployment receipts without managing a Jira REST script.
- **Historical Rollout Timeline:** Track how a release candidate's risk profile evolves as hotfixes and test backfill PRs land between `staging` and `production`.

---

## Submission Links

- **Forge Installation Link:** *(Add production sharing link from Atlassian Developer Console → Distribution after running the hosted deployment steps in [`STATUS.md`](STATUS.md).)*
- **Public YouTube Demo Video (`< 5:00`):** *(Add public YouTube URL after recording [`VIDEO.md`](VIDEO.md) against the live demo site.)*
