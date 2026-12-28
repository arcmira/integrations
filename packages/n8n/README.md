# Arcmira for n8n: YouTube Transcript Search and Monitoring

Arcmira makes YouTube transcript search and monitoring for your AI. Add the Arcmira node to an n8n AI Agent or standard workflow to search spoken quotes with timestamped watch links, fetch full or windowed transcripts, list channel sponsors, and trigger flows when a monitor catches a matching mention.

Connect with OAuth2 or an `arc_sk_` key (zero runtime dependencies). Free accounts include 600 credits a month (no card); captions use 5 credits per started 5 minutes, Premium diarized transcripts use 10 credits per started 5 minutes, paid reads use credits from your plan, then your on-demand budget, and 7-day repeat reads use 0 credits. Search covers indexed shows and podcasts, and speaker names appear on shows where Arcmira labels speakers.

[Arcmira](https://arcmira.com) · [API documentation](https://arcmira.com/docs) · [OpenAPI](https://api.arcmira.com/v1/openapi.json) · [MCP server](https://arcmira.com/docs/mcp-server)

## Install

In self-hosted n8n, open **Settings > Community Nodes > Install** and enter `n8n-nodes-arcmira`. On n8n Cloud, verified community nodes appear in the nodes panel; this package is in n8n's verification review.

Want Arcmira in an AI Agent without installing anything? n8n's built-in MCP Client Tool connects to `https://mcp.arcmira.com/mcp`. The [templates](#templates) include that workflow.

## Sign in

Add an **Arcmira OAuth2 API** credential and click **Connect**. Sign in on arcmira.com, or create a free account there, and n8n comes back signed in. The credential asks for read access and monitor changes. Revoke it any time at arcmira.com/dashboard/integrations.

- **n8n Cloud.** Keep **Where n8n Runs** on n8n Cloud. The client ID is filled in.
- **Self-hosted n8n.** Choose Self-Hosted. Copy the OAuth Redirect URL n8n shows, run the register command in the Client ID description with that URL, and paste the `client_id` it prints. You do this once per instance.

Prefer a key? Add an **Arcmira API** credential with an `arc_sk_` key from arcmira.com/dashboard/api, and set the node's Authentication to API Key. Workflows saved with version 1 of these nodes use the API key and keep working.

## Use it in an AI Agent

The Arcmira node is usable as a tool. In an AI Agent node, click **+** under Tool and pick Arcmira. Choose an operation, then click the sparkle beside a field to let the model fill it. A good first tool is Transcript > Search with Query and Passage Kind left to the model.

Each operation's description tells the model what the call returns and which ids it needs. Every filter takes ids, so give the agent Entity > Resolve as a second tool; resolving uses no credits.

## Operations

| Resource | Operation | Route | Credits |
|---|---|---|---|
| Transcript | Search | GET /v1/search | First 5 passages free, then 4 each |
| Transcript | Get | GET /v1/transcripts/{video_id} | Captions 5 per started 5 minutes (60/hr); Premium 10 per started 5 minutes of the whole video (120/hr; 5/block on Ultra first 1,000h/mo), once per account |
| Entity | Resolve | GET /v1/entities/resolve | 0 |
| Channel | List Sponsors | GET /v1/channels/{channel_id}/sponsors | Free slice below Pro+; 40 per sponsor row on Pro+ |
| Monitor | List | GET /v1/monitors | 0 |
| Monitor | Create | POST /v1/monitors | 0 to create; each alert uses 25 |
| Monitor | Follow Entities | POST /v1/monitors/{id}/entities | 0 |
| Monitor | Add Filter | POST /v1/monitors/{id}/filters | 0 to create; needs Pro, and Pro+ for ad read filters |
| Monitor | List Alerts | GET /v1/monitors/{id}/alerts | 0 |

Free accounts include 600 credits a month (no card). Paid reads use credits from your plan, then your on-demand budget. See [usage and billing](https://arcmira.com/docs/usage-and-billing). Repeating the same request within 7 days uses 0 credits.

The node returns the API's full response, so coverage notes, unlock links, timestamps and ambiguous matches stay available. It never retries with another source, removes a filter or upgrades an account. A refusal such as `filter_requires_paid` or `quota_exceeded` stays an error that names its unlock.

**Search.** One topic per call. Passage Kind picks organic talk, sponsored reads or passing mentions. Options filter by channel ids, entity ids, mentioned entity ids, speaker ids, publication dates and transcript source.

**Get transcript.** Paste a YouTube URL or id. Language takes a priority list such as `pt,en`. A window (start and end seconds) bills only its own 5-minute blocks on captions.

**Monitors.** Create a monitor, follow names in it, and add a filter so it alerts only on what you care about. Monitor writes need a dashboard key or the sign-in credential; a key made through the sign-up API can only read.

## Arcmira Trigger

The trigger starts a workflow when a monitor delivers a new alert. Each poll reads the monitor's newest 100 alerts, which uses no credits, and emits the delivered ones it has not seen, oldest first. The first poll after activation records the current alerts and emits nothing. Use a monitor with instant email, Slack or webhook alerts; hourly and daily digests create no alerts. The monitor list marks a paused or digest-only monitor.

### Conditions (version 2)

An alert from the API carries ids: the entity, the mention, the video, the tracker and the monitor. It does not carry the mention's kind, the title, the view count or who spoke. So each condition runs in one of two places.

| Condition | In the API, before the alert | In the trigger, after the alert |
|---|---|---|
| Mention Kind: Organic or Sponsored | Monitor > Add Filter > Organic Mentions or Sponsored Mentions. A `paid` row. Needs Pro. | Reads the mention's commercial rows from GET /v1/mentions with `details=full`. Needs Pro+. Below Pro+ the kind is unknown. |
| Brand Not in Video Title | No filter row exists. | Compares the tracked name with the video title as whole words, ignoring case and accents. The API exposes the title, not the description, so the description is not checked. |
| Minimum Views | No filter row exists. | Reads `media.view_count`, the count when Arcmira indexed the video. |
| Speaker: Tracked Person Speaks, or Others Talk About Them | Monitor > Follow Entities with Person Match, or a filter with an Appearances row. | Reads `is_appearance` on the mention. Labels exist on shows where Arcmira labels speakers. |
| Sponsor Event: New Sponsor | Monitor > Add Filter > New Sponsor on a Show. Fires on a brand's first ad read on a show. Needs Pro+. | Keeps only alerts that came from a monitor filter. |
| Sponsor Event: Any Ad Read | A filter with an ad read row. Needs Pro+. | Same read as Mention Kind. |

A filter in the API is the cheaper path. The monitor sends only matching alerts, and each alert uses its 25 credits once. A condition in the trigger runs after the alert was sent and paid for.

When a condition needs the mention, the trigger calls GET /v1/mentions once per entity per poll and finds the alert's mention by id among that entity's newest mentions. **Mention Lookup Depth** sets how many it reads. Up to 5 uses no credits; each one past 5 uses 4 credits from your plan. If the mention is not among them, or a field is empty, the condition is unknown. **When a Detail Is Missing** decides whether an unknown skips the alert (the default) or fires it.

Every emitted item keeps the alert's fields and adds `arcmira_conditions`: each check and its result, the mention kind, whether the name is in the title, the title, the view count, the start second, the mention's one-line description and a `watch_url` at that second.

Every new alert is recorded, emitted or not, so a skipped alert is not checked again. If a mention read fails with a rate limit or a server error, the whole poll fails, nothing is recorded, and the next poll tries again.

**Fetch Test Event** returns the newest alert with every check filled in, whether or not it would fire, so you can tune the conditions.

## Templates

Four workflows to import from [n8n.io/workflows](https://n8n.io/workflows) or the `templates` folder of this repository:

1. **Zero-install MCP AI Agent.** The AI Agent with n8n's MCP Client Tool connected to Arcmira. Nothing to install.
2. **Competitor spoken-mention router.** Organic mentions the title leaves out go to Slack with a link at the second.
3. **YouTube sponsor radar.** A weekly sweep of target channels' sponsors into Google Sheets or Airtable.
4. **Resumo de vídeo do YouTube no WhatsApp.** Send a YouTube link on WhatsApp and get a summary in Portuguese with three timestamped links.

## Development

```sh
git clone https://github.com/arcmira/integrations.git
cd integrations/packages/n8n
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm lint
pnpm test
pnpm check:contract
pnpm check:hygiene
```

Use Node.js 22 or later and pnpm 10.4.1. To run the nodes in a local n8n, follow the [official testing guide](https://docs.n8n.io/connect/create-nodes/test-your-node/run-your-node-locally).

The engine tests run the Arcmira node through n8n's real routing engine and the trigger through its real polling context, with fixture HTTP responses. They cover every operation, both credentials and which one each node version picks, the attribution header, every condition, the lookup that falls back below Pro+, unknown details, failed reads that keep the record, Fetch Test Event, error redaction and redirect refusal. The version 1 trigger tests from 0.2.0 run unchanged. The contract check compares every operation's query parameters and body fields with the public OpenAPI document.

Requests use HTTPS to api.arcmira.com only and never follow redirects. The package has no runtime dependencies and no filesystem or environment access. The MIT adapter license does not change Arcmira service or content rights.
