# Change Radar status

## Implemented locally

- Six read-only actions wired to `rovo:mcp`, with the documented `app.rovo` discovery metadata included.
- Jira UI Kit project and admin pages, KVS rule settings, Jira versions and issue search, environment-specific deployment receipts, and a standalone seed command.
- English judge walkthrough, agent setup guide, MIT-licensed skill, Devpost draft, and a 4:20 video script.
- `npm test` passed 11 tests against mocked Jira APIs. The seed preview reported two versions, six release issues, and three receipts without contacting Jira.
- The Forge bundler compiled both UI Kit resources and the Node bundle loaded all eight expected handler exports locally. A live Jira session is required to verify rendering, consent and API behavior.
- The runtime dependency audit had no high or critical findings after the transitive ProseMirror patch. Moderate runtime findings and development-tool advisories remain.

## Deployment gates

1. **Forge credentials.** Place the Forge-scoped Atlassian token and email in `~/projects/codegeist-2026/.forge-env` with mode 600. Keep this parent-level file outside the Change Radar repo. Use a separate scoped Jira token and Cloud ID for seeding. Never paste either token into chat or commit it.
2. **Forge manifest compatibility.** As checked on December 1, 2026 (Taipei), the local Forge CLI 16.0.0 requires credentials for its normal lint command. Its bundled offline schema rejects `app.rovo` as an additional property. The remaining manifest, including the MCP/action wiring, passed the installed Forge schema in a temporary verification copy. The checked-in manifest keeps Atlassian’s documented metadata. On the authenticated run, repeat lint and deploy using a CLI that supports the field. If the current CLI still rejects it, verify whether Atlassian has published a compatible CLI/schema or opened support for the app’s registration. [Forge manifest metadata](https://developer.atlassian.com/platform/forge/manifest-reference/#rovo-metadata) · [Forge changelog](https://developer.atlassian.com/platform/forge/changelog/)
3. **Hosted acceptance.** Register and deploy development, install onto the demo site, seed the project, consent to Jira access, verify UI, and invoke the tools via Rovo and an external MCP client. Test the permission boundary with a user who lacks project access.
4. **Submission.** After hosted acceptance and production deployment, enable sharing, verify the judge link from a clean site, record the video, and add the links to the Devpost draft.

From this repo on the build Mac, the development sequence is:

```bash
export PATH="$PWD/.tools/node-v24.22.1-darwin-arm64/bin:$PATH"
set -a
source ../.forge-env
set +a
export FORGE_DISABLE_ANALYTICS=1
npx forge register 'Change Radar'
npx forge lint
npx forge deploy -e development
npx forge site provision  # Skip when a demo site already exists.
npx forge install --demo-site --product jira -e development
npm run seed -- --site YOUR-SITE.atlassian.net --project RADAR --apply
```

Run the seed command after creating the target Jira project. Use `JIRA_EMAIL`, `JIRA_API_TOKEN`, and `JIRA_CLOUD_ID` for the seeded data. For an existing development site, replace `--demo-site` with `--site YOUR-SITE.atlassian.net`. To use another computer, install a Forge-supported Node 24 release and run `npm ci`. [Forge setup](https://developer.atlassian.com/platform/forge/getting-started/) · [Jira scoped API tokens](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/)

The app is unregistered and the repo has no hosted installation, live seeded project, external MCP session, recorded video, or judge link yet. Deployment evidence comes from Jira issue receipts populated by CI or the seed script. Direct Bitbucket and Jira native deployment-feed discovery are outside this build.
