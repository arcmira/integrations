# Changelog

## 0.3.0

Both nodes are now version 2. Workflows saved with version 1 keep working unchanged, including their API key credential.

**Sign in with Arcmira.** A new Arcmira OAuth2 API credential signs in from the credential dialog with PKCE. A person without an account creates a free one on the sign-in page and comes back signed in. On n8n Cloud the client ID is filled in. On self-hosted n8n, register the instance's redirect URL once and paste the client ID; the credential's description has the command. Version 2 nodes start with sign-in, and the API key credential stays available.

**New operations in the Arcmira node.**

- Transcript: Get reads one video's timestamped transcript from a YouTube URL or id, with Quality, Language (a priority list such as `pt,en`), Timestamps, a billed window, Retry and Refresh.
- Transcript: Search has a Passage Kind multi-select (Organic, Sponsored, Mention) at the top level.
- Channel: List Sponsors returns a channel's recurring sponsors. Below Pro+ it returns the free slice with full counts.
- Monitor: Create, List, Follow Entities, Add Filter and List Alerts. Add Filter has presets for organic mentions, sponsored mentions, appearances and a brand's first ad read on a show, plus custom JSON.

**Conditions in the Arcmira Trigger.** Version 2 can skip alerts that do not meet Mention Kind, Brand Not in Video Title, Minimum Views, Speaker or Sponsor Event. The README says which conditions run in the API through a monitor filter and which run in the node, what each reads, and what it costs.

**Attribution.** Every request sends `X-Arcmira-Client: n8n-nodes-arcmira/0.3.0`.

**Checks.** Forty-nine tests run the nodes in n8n's real routing and polling engine, and six test the condition logic. The contract check covers every operation's query parameters and body fields against the public OpenAPI document. `check:release` refuses to pack while the n8n Cloud client ID is unset.

## 0.2.0

Adds the Arcmira Trigger, a polling trigger that emits each newly delivered alert from a chosen monitor through GET /v1/monitors/{id}/alerts. Alerts held back, skipped or failed never fire it. Its monitor picker marks paused and digest-only monitors, which never fire it. The Arcmira node, the package description and the README lead use the new descriptions.

## 0.1.0 candidate

Unreleased transcript search and entity resolution adapter.
