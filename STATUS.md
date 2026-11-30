# Change Radar status

## Implemented & verified offline

- **Manifest & CLI compatibility fixed:** `manifest.yml` passes `@forge/cli@16.0.0` (`@forge/manifest@13.9.1`) schema validation and all `@forge/lint` rules with **0 errors and 0 warnings** via `npm run verify` (`scripts/verify-forge.mjs`). The `app.rovo` discovery block (announced Nov 27, 2026 with enforcement starting Jan 5, 2027, after Codegeist's Dec 22, 2026 deadline) is preserved as a ready-to-uncomment snippet in `manifest.yml` once `@forge/cli` updates `AppSchema`. [Forge changelog](https://developer.atlassian.com/platform/forge/changelog/) · [Rovo MCP reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- **Complete 4-tab Jira UI Kit console (`src/frontend/project.jsx`) & Admin UI (`src/frontend/admin.jsx`):**
  - **Environment Drift:** Side-by-side environment comparison matrix (`production` vs. `staging`), quick-switch buttons, explicit warning banner for ignored failed deployments, and rich diff/author/timestamp/CI-link rows.
  - **Release Readiness:** Fix Version progress, unfinished + `release-blocker` + upstream `Blocks` (`is blocked by`) dependency tracking, and risk-ranked issue table.
  - **Release Notes Draft:** Copy-ready Markdown (`CodeBlock`) grouping completed issues by type while holding open blockers and flagged risks separate.
  - **Who to Ask:** Interactive repository-path reviewer lookup (`db/migrations`, `infra`, `contracts`, `checkout`) plus 1-click `"Who owns ...?"` jumps from diff rows.
  - **Admin Settings:** Installation-scoped KVS rule editor with 1-click **Reset to defaults**.
- **Hardened MCP & backend (`src/radar.js`, `src/jira.js`, `src/index.js`, `scripts/seed.mjs`):**
  - Six read-only (`GET`) actions wired to `rovo:mcp`, supporting `payload.context.jira.projectKey` fallback, RFC 3339 microsecond/nanosecond & `+00:00` UTC timestamps, strict calendar validation, and non-leaky `asUser()` remote-MCP consent hints.
  - Demo seeder (`scripts/seed.mjs`) idempotently creates 2 versions, 6 release/change issues, 1 live `Blocks` (`is blocked by`) issue link, and 3 deployment receipts.
- **Automated verification:**
  - `npm test`: **19/19 passing tests** covering scoring, missing-vs-negative evidence, RFC 3339 timestamps, failed-rollout isolation, environment comparison, Markdown release notes, Rovo context fallback, resolver admin gates, mocked seeder execution, and `manifest.yml` ↔ `SKILL.md` parity.
  - `npm run verify`: **4/4 passing offline checks** (`@forge/manifest`, `@forge/lint` 0 errors / 0 warnings, UI Kit `NativeUIBundler`, and Node 24 handler bundle verification).
- **Submission assets:** Judge-ready [`DEVPOST.md`](DEVPOST.md), `4:20` shot-by-shot [`VIDEO.md`](VIDEO.md), MIT-licensed [`skills/change-radar/SKILL.md`](skills/change-radar/SKILL.md), [`docs/mcp.md`](docs/mcp.md), [`docs/evidence.md`](docs/evidence.md), and independent cross-review [`REVIEW.md`](REVIEW.md).

## Remaining gates (require Atlassian credentials)

1. **Forge credentials:** Store `FORGE_EMAIL` and `FORGE_API_TOKEN` in `../.forge-env` (`chmod 600`, outside git). Use a separate scoped Jira token (`JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_CLOUD_ID`) for `npm run seed`.
2. **Register, deploy & seed:**
   ```bash
   export PATH="$PWD/.tools/node-v24.22.1-darwin-arm64/bin:$PATH"
   set -a && source ../.forge-env && set +a
   export FORGE_DISABLE_ANALYTICS=1
   npx forge register 'Change Radar'
   npx forge lint
   npx forge deploy -e development
   npx forge site provision   # Skip if a demo site already exists
   npx forge install --demo-site --product jira -e development
   npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR --apply
   ```
3. **Production sharing & MCP verification:**
   - Enable the 6 Change Radar tools for external MCP in **Atlassian Administration → Apps → Sites → Connected apps → Change Radar** and verify live calls from Rovo Studio and Claude Code / Cursor.
   - Run `npx forge deploy -e production`, enable **Sharing** under **Distribution** in the Atlassian Developer Console, test the installation link on a clean Jira site, record the `< 5:00` YouTube video per [`VIDEO.md`](VIDEO.md), and paste both links into [`DEVPOST.md`](DEVPOST.md).
