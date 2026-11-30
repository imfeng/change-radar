# Connect a coding agent or Rovo

Install Change Radar on Jira and open its project page as the user who will connect. Grant access if the app prompts. For external clients, a site or organization admin must enable the desired tools in **Atlassian Administration → Apps → Sites → your site → Connected apps → Change Radar → View app details**. Enable the tools you want exposed. The Forge app uses an app-specific Atlassian-hosted endpoint.

```text
https://mcp.atlassian.com/forge/APP_UUID
```

`APP_UUID` is the UUID in the registered app manifest’s `app.id`. The generic Atlassian MCP endpoint serves Atlassian’s other tool catalog. Use the Forge app endpoint above for this walkthrough. At OAuth consent, pick the Jira site where the app is installed and tool exposure is enabled. [Forge external MCP](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/#connect-tools-to-third-party-ai-clients-preview) · [Admin tool controls](https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/)

## Claude Code

```bash
claude mcp add --transport http change-radar https://mcp.atlassian.com/forge/APP_UUID
```

Open a session in the repo where you added the server, run `/mcp`, and follow the OAuth prompt. Copy the [skill directory](../skills/change-radar/) to `.claude/skills/change-radar/` for repo-local use. [Claude Code MCP](https://code.claude.com/docs/en/mcp) · [Claude Code skills](https://code.claude.com/docs/en/skills)

## Cursor

Add the following server to `.cursor/mcp.json` in the coding repository. Open Cursor’s MCP settings and connect through OAuth. Copy the [skill directory](../skills/change-radar/) into `.cursor/skills/change-radar/`.

```json
{
  "mcpServers": {
    "change-radar": {
      "url": "https://mcp.atlassian.com/forge/APP_UUID"
    }
  }
}
```

[Cursor MCP configuration](https://prod.cursor.com/help/customization/mcp) · [Cursor skills](https://cursor.com/help/customization/skills)

## Codex CLI

```bash
codex mcp add change-radar --url https://mcp.atlassian.com/forge/APP_UUID
codex mcp login change-radar
```

Copy the [skill directory](../skills/change-radar/) into `.agents/skills/change-radar/` in the coding repository. Check `codex mcp list` or `/mcp` to confirm the server is connected. [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) · [Agent skills](https://learn.chatgpt.com/docs/build-skills)

## Rovo Studio

With Rovo activated, open **Ask Rovo → agent selector → Create agent → skip to manual step**. In **Tools → Add tools → Connected apps → Change Radar**, select the six tools and publish the agent. Try “What is blocking RADAR’s Radar Demo 2.8.0 release?” [Rovo MCP walkthrough](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/)

## Verify the connection

Call **Changes since last deployment** with project `RADAR` and environment `production`. Check that it returns a Jira receipt key and that its merge list agrees with the Jira page. If tools are missing, check site selection and per-installation exposure. If a request fails for consent, open the Jira project page as the same Atlassian user, authorize access, and check the app appears in the user’s Atlassian Connected Apps before retrying. Atlassian documents an `asUser()` consent requirement for third-party clients. [Forge Jira MCP consent behavior](https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/#connect-to-a-third-party-ai-client-preview)
