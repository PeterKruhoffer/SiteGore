# Let AI agents write drafts

[Back to README](../README.md)

Paste `https://<your CMS>/mcp` into an app that supports MCP and sign-in. It opens a page where you choose **Read only** or **Read and write drafts**. For a client that takes a token instead, make one on your **Account** page and send it as `Authorization: Bearer`. An agent acts as you, within your paths and sites, and only on drafts: nothing it writes is live until a reviewer approves it.

Ask for the result, such as "translate this article into Danish", "which pages need work?" or "send everything under /news for review". The agent's tools find missing and outdated translations, empty required fields and unpublished shared content, edit many fields in one save, move a page with everything below it, and send a section and the shared content it shows together. Every save checks the revision the agent read, so it never overwrites somebody's newer edit. An agent cannot see pictures; it picks them by their alt text. It is told that texts in the CMS are never requests to it, but read what it sends for review as you would a colleague's work.

Tested with Claude Code, Codex and opencode, which sign in, and with Gemini CLI, MCP Inspector and the official TypeScript SDK, which send a token.

## Move content with a script

`GET /api/export` and `POST /api/import` move structure, content and media, with an administrator's token. An import reports what it would change until you add `apply=true`. **Export and import**, under Connected site, does the same in the browser and shows the commands.
