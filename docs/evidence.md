# Record Jira evidence from CI

Change Radar reads two Jira issue properties. Store only review metadata. Use stable HTTPS source URLs without credentials or secret query parameters. The app displays Jira issue references and never fetches a recorded source URL.

## Change evidence

Use the release work item when the change is linked. A pipeline can also create a Jira review/triage issue if a change arrives without a linked issue. Set its Jira **Fix versions** as appropriate. Add label `change-radar-change` so deployment and path queries can find it. Write one change snapshot to the issue with `PUT /rest/api/3/issue/{key}/properties/change-radar.change` and this JSON body:

```json
{
  "schema": 1,
  "mergedAt": "2026-11-30T12:23:00.000Z",
  "paths": ["db/migrations/0280_invoice_backfill.sql", "tests/backfill.test.ts"],
  "pathsComplete": true,
  "lines": 227,
  "issueKeys": ["RADAR-12"],
  "author": "Developer display name",
  "source": "https://ci.example.org/runs/12345"
}
```

Use the time the change landed, UTC with a trailing `Z`. `lines` is additions plus deletions. Omit fields the provider could not determine. Set `issueKeys: []` only when the provider confirms the change had no Jira issue link. `pathsComplete: true` requires a complete diff-file list of at most 200 paths. For multiple independent changes against one work item, use separate Jira issues with the same fix version when you need each change visible individually.

## Deployment receipt

Create one Jira issue per deployment with labels `change-radar-deploy` and `cr-env-ENVIRONMENT` (for example, `cr-env-production`). A CI job can create the issue and set its property in the same POST, or set the property on an existing receipt using `PUT /rest/api/3/issue/{key}/properties/change-radar.deployment`. Example property value:

```json
{
  "schema": 1,
  "environment": "production",
  "state": "successful",
  "deployedAt": "2026-11-30T11:10:00.000Z",
  "release": "2.7.0",
  "source": "https://ci.example.org/deployments/789"
}
```

Set `successful` when the environment rollout succeeds. Use the completion timestamp, and keep the environment names consistent across the label, the property, and the tool input. Reuse the same receipt issue for updates from the same deployment run. A failed receipt can be retained for traceability. The latest successful receipt visible within the bounded Jira scan supplies the cutoff. Changes and receipts inherit the viewing user’s Jira issue access. Jira editors with access to those issues can update their properties, so restrict receipt editing to your release team or CI identity if the evidence is used in release reviews.

[Jira issue create/update](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) · [Jira issue properties](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-properties/)
