# Zigpy Digest

A compact briefing and complete activity explorer for the Zigpy ecosystem.
Astro + TypeScript; GitHub Pages; Codex does editorial work directly on a permanent
Mac mini checkout. No model API key or backend is required.

Public site: https://tube0013.github.io/zigpy-digest/

## Commands

Node 26 and npm are used on the host and in CI. GitHub CLI must be authenticated
noninteractively, with access to public sources and write access to this repo.

```sh
npm ci
npm test
npm run check
npm run collect
npm run prepare:editorial
# Codex reads the bundle and writes .local/plan.json per docs/editorial.md
npm run publish:data -- .local/plan.json
npm run build
npm run dev
```

Read [AGENTS.md](AGENTS.md), [editorial instructions](docs/editorial.md),
[architecture](docs/architecture.md), [requirements](docs/requirements.md), and
[operations, recovery and backups](docs/operations.md). They are the durable handoff
to another chat. Collection is normal testable code; Actions only builds/publishes.

Sources are configured in `config/sources.json`: ten enabled Zigpy repositories,
including both `ziggurat` and `zigpy-ziggurat`. OTA, addons and Home Assistant core
are disabled. If enabling HA core, collection is restricted to labeled ZHA items;
it does not enumerate all comments or PRs across core. The configured ZHA paths
identify relevant context but are not an independent path-only discovery source.

Discover shows new PRs, merges, new issues and releases. Intermediate item changes
are shown in browser-local Following; explicit requests have their own queue.

Raw history uses a configurable 30-day retention policy; terminal items keep compact
identity records and published summaries/citations stay in archives. See
[retention](docs/retention.md).

Following, read state and saved filters use browser storage. Export/import moves
preferences manually. Preferences never enter this repository and do not sync.

## Verification and limits

Fixture tests cover baseline/new work, old-item comments, reviews, inline comments,
head changes, draft/ready, merge/release distinctions, discussion replies,
pagination, deduplication, failed checkpoints, overlap/catch-up, locking, and
unpublished evidence recovery. See docs/validation.md for live checks.

This is a polling tracker, not proven notification equivalence. It cannot recover
content deleted before collection, intermediate edits between polls, or all
historical transitions at bootstrap. Inactive discussion threads receive a full
weekly reconciliation because child replies may not bump the parent's timestamp.
Direct mentions, assignments and review requests remain useful immediate GitHub
notifications. Run this alongside email subscriptions for one or two weeks before
unsubscribing broadly.

## Reference and licensing

Inspired architecturally by [OHF Daily](https://github.com/balloob/ohf-daily)
and its local Codex / Astro / GitHub Pages workflow. Its repository declared no
license when inspected on 2026-12-09; no source code was copied. This implementation
is independently written. See LICENSE for this project's MIT license. Public GitHub
source text remains attributable to its original authors; links preserve provenance.
