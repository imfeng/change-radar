# Change Radar demo

Target runtime **4:20**. Record on the real Jira demo site after the app installation, seed, and external MCP consent have been verified. Show the same project, Jira issue keys, and release version in both views.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:24 | Jira project with the release selected. Cursor rests on an invoice backfill issue. | “In this demo, production is running 2.7.0 and we’re preparing 2.8.0. What merged since production shipped, what could block the release, and who can help?” |
| 0:24–1:04 | Open Change Radar. Check production, click the successful receipt, and return. Switch to staging and show the shorter list. | “Production and staging have separate receipts. Production has three recorded merges after its last success. Staging has one. A later failed production attempt did not move the cutoff.” |
| 1:04–1:45 | Open release readiness. Show the invoice migration's path, test-file and line-count reasons, and the contract’s missing link. Show unknown evidence on the worker build. | “The migration gets review attention because of the files it touched, its size, and the absence of a changed test path. When the diff is missing altogether, we report what we can’t tell. Here’s the work that’s still open.” |
| 1:45–2:15 | Open Admin settings, change 400 to 1,000, save, then return to the Radar. Show the large-diff signal removed. Restore the default after filming. | “A Jira admin can tune this policy once. The Jira view and agents use the same rules.” |
| 2:15–3:24 | In Claude Code or Cursor, ask for production changes and a migration contact. Show the tool call and the result citing the same receipt and work issue. | “From the editor, I can ask the same question. Change Radar returns the receipt timestamp and links the migration to the recorded author. The tool reads Jira with my access.” |
| 3:24–3:53 | Ask the agent for release notes for Radar Demo 2.8.0 and to keep blockers separate. Show the completed checkout change and the unresolved migration. | “The draft groups completed work, cites the Jira issues, and keeps open work visible for the release owner.” |
| 3:53–4:20 | Return to the project view, show the six tool names in the MCP setup or agent tool picker, and end on the release summary. | “Change Radar connects review risk to a deployment window. It gives the release owner and the coding agent the same evidence, wherever the question comes up.” |

Use English narration and captions. Keep secrets, bearer tokens, private sites, and personal data out of frame. Verify the public video and installation link from a clean session before submitting. [Codegeist submission rules](https://codegeist2026.devpost.com/rules)
