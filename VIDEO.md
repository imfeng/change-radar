# Demo Video Production Script — Change Radar (`4:20`, `< 5:00` limit)

> **Target Runtime:** `4:20` (Codegeist 2026 hard cap: `< 5:00` public YouTube video; [Codegeist rules](https://codegeist2026.devpost.com/rules))
> **Recording Format:** `1920x1080` (1080p, 60fps), browser zoom `110%`, editor font `15px`, English voiceover + captions.
> **Security Hygiene:** Keep `.forge-env`, API tokens, bearer headers, personal emails, and unrelated private sites completely out of frame.

---

## Pre-Recording Checklist

1. **Jira Demo Site (`RADAR` project):**
   - Change Radar deployed, installed on the Jira demo site, and seeded via `npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR --apply`.
   - Confirm Jira has indexed the 2 versions (`Radar Demo 2.7.0`, `Radar Demo 2.8.0`), 6 release/change issues (with the `migration` → `rollback` `Blocks` link), and 3 deployment receipts (`production` successful `2.7.0`, `staging` successful `2.8.0`, `production` failed `2.8.0`).
   - Open **Tab 1:** `RADAR` project → **Change Radar** (`Environment Drift` tab selected, showing `production` vs `staging` side-by-side).
   - Open **Tab 2:** **Jira Settings → Apps → Manage apps → Change Radar → Configure** (`Change Radar Settings` showing default `400`-line threshold).
2. **External MCP Client (`Claude Code` or `Cursor`) + `SKILL.md`:**
   - Connected via OAuth 2.1 to `https://mcp.atlassian.com/forge/<APP_UUID>` with all 6 Change Radar tools enabled in Atlassian Administration ([`docs/mcp.md`](docs/mcp.md)) and `skills/change-radar/` installed in `.claude/skills/change-radar/` or `.cursor/skills/change-radar/`.
   - Verify one warm-up tool call (`changes-since-last-deploy` on `RADAR` / `production`) so `asUser()` consent is already active.

---

## Shot-by-Shot Script

### Scene 1 — The Release-Review Problem (`0:00 – 0:30`)

- **Show:** Start on the `RADAR` Jira project with **Change Radar** open on the **Environment Drift** tab. Cursor highlights the **Environment comparison** table (`production` at `Radar Demo 2.7.0` with `1 ignored (failed)` rollout and `3 merge(s)`, next to `staging` at `Radar Demo 2.8.0` with `1 merge(s)`).
- **Say:**
  > "Before every release, software teams scramble across three separate places to answer three simple questions: *What actually merged since production last succeeded? What can block 2.8.0? And who can review a risky migration?*
  >
  > Jira Fix Versions don't know if tonight's production deploy failed, CI logs don't know Jira's dependency blockers, and coding agents in your editor can't join them. **Change Radar** brings one deterministic, read-only release view to **Jira** and **Atlassian MCP**."

---

### Scene 2 — Side-by-Side Environment Drift & Failed-Rollout Isolation (`0:30 – 1:15`)

- **Show:**
  1. In the **Environment comparison** table, point to `production` (`Radar Demo 2.7.0` baseline receipt) and the red badge **`1 ignored (failed)`** (`Radar Demo 2.8.0`).
  2. Scroll slightly to the warning banner ***"1 non-successful deployment receipt(s) ignored for cutoff"*** and the 3 post-deploy merges below (`migration` by `Sam Rivera` · `725 lines` · `Score 7`, `checkout` by `Morgan Chen` · `138 lines` · `No recorded signals`, `contract` by `Sam Rivera` · `67 lines` · `Score 7`).
  3. Click the **`staging`** quick-switch button to show `staging`'s newer baseline (`Radar Demo 2.8.0`, 6 hours ago) and its shorter 1-item merge list (`contract`).
- **Say:**
  > "In **Environment Drift**, Change Radar compares `production` and `staging` side-by-side using exact UTC deployment receipts. Notice that a `2.8.0` production rollout failed an hour ago—Change Radar flags that failed receipt explicitly without advancing the baseline, so `production` still shows all three merges since `2.7.0`. Switching to `staging` shows only the single contract change merged after `staging` succeeded."

---

### Scene 3 — Release Readiness, Epistemic Honesty, Notes & Path Ownership (`1:15 – 2:15`)

- **Show:**
  1. Click the **Release Readiness** tab (`Radar Demo 2.8.0 (Unreleased)` auto-selected).
  2. Highlight the **Release blockers** banner: the invoice migration (`Tagged release-blocker` **and** `Blocks RADAR-8` on the rollback task) alongside unfinished work.
  3. In the **Release issues** table, point out:
     - Invoice migration (`Score 7`: `db/migrations/0280_invoice_backfill.sql, infra/worker.tf` `+3`, `No test files matched` `+2`, `725 lines changed (threshold 400)` `+2`),
     - Invoice event contract (`Change source recorded zero linked Jira issues`),
     - Worker build (`Unknown: Complete changed-file list, Linked issues, Diff size` — `No recorded signals`).
  4. Click **`Who owns db/migrations?`** right inside the migration row—jumping straight to the **Who to Ask** tab showing **`Sam Rivera` (`Recorded change author`)** with a clickable link to the Jira issue.
  5. Click **Release Notes Draft** to show the copy-ready Markdown grouping the completed checkout bugfix under `### Bug` while keeping **Open Release Blockers** and **Flagged Change Risks** separated below.
- **Say:**
  > "In **Release Readiness** for `2.8.0`, blockers combine unfinished tickets, `release-blocker` labels, and upstream Jira `Blocks` dependencies. Every risk score is explainable: the backfill migration scores 7 for touching migrations and Terraform, having no test file in a complete diff, and exceeding 400 lines. When diff metadata is missing altogether—like on the worker build—we never invent a penalty; we report what's unknown.
  >
  > One click on *'Who owns db/migrations?'* jumps to **Who to Ask** and identifies `Sam Rivera` from recorded change authorship. And **Release Notes Draft** generates clean Markdown for completed work while holding open blockers and flagged risks separate."

---

### Scene 4 — Live Admin Risk Policy Tuning (`2:15 – 2:45`)

- **Show:**
  1. Switch to **Tab 2 (`Change Radar Settings` `jira:adminPage`)**. Change **Large diff threshold** from `400` to `1000` and click **Save risk rules**.
  2. Return to **Tab 1 (`Change Radar`)**, click **Refresh data**, and show the header policy badge updated to `>= 1000 lines` and the invoice migration's `large-diff` signal gone (`Score 7` → `Score 5`).
  3. *(Note: Click **Reset to defaults** in Admin after filming to restore `400`.)*
- **Say:**
  > "Jira admins tune sensitive globs, test globs, and diff thresholds once in Forge Key-Value Storage. Raising the threshold from 400 to 1,000 lines immediately updates both the Jira UI and every MCP tool call."

---

### Scene 5 — Querying the Same Release from Claude Code / Cursor via Atlassian MCP (`2:45 – 4:00`)

- **Show:**
  1. Switch to **Claude Code** or **Cursor** connected to `https://mcp.atlassian.com/forge/<APP_UUID>` with the open-source `change-radar` skill loaded.
  2. Send Prompt 1:
     > *"In project RADAR, what merged since production last deployed, did any later production deploy fail, and who should review db/migrations?"*
  3. Show the client invoking `changes-since-last-deploy` (`project: "RADAR", environment: "production"`) and `who-to-ask` (`project: "RADAR", path: "db/migrations"`), citing the exact Jira receipt key, the ignored failed `2.8.0` deploy, the 3 merges, and `Sam Rivera`.
  4. Send Prompt 2:
     > *"Draft release notes for RADAR's Radar Demo 2.8.0 and list what's still blocking the release."*
  5. Show `release-notes-draft` / `blockers-for-release` returning the completed checkout fix and keeping the migration + rollback blockers clearly separated with Jira issue keys.
- **Say:**
  > "Now from my code editor, connected to Change Radar's `rovo:mcp` server over OAuth 2.1 with our MIT-licensed `SKILL.md`, I ask the exact same questions. Every tool runs on Forge with `read:jira-work` as *my* Atlassian user—zero write scopes and zero external data egress. My coding agent sees the exact same receipt cutoff, failed rollout warning, reviewer suggestion, and blocker-aware release notes."

---

### Scene 6 — Closing Summary (`4:00 – 4:20`)

- **Show:** Briefly display the 6 exposed tools in Rovo Studio / MCP tool picker alongside the Change Radar **Environment Drift** comparison table in Jira.
- **Say:**
  > "Six read-only MCP tools, one native Jira console, and deterministic evidence where guesswork doesn't belong. **Change Radar** gives software teams and their AI coding agents shared context to ship with confidence."
