# Architecture

```
Mini scheduled Codex run (6h)
  -> deterministic gh REST / GraphQL collector
  -> .local/state/state.json (durable, ignored)
  -> editorial-bundle.json + previous context
  -> Codex-written plan + Zod evidence validation
  -> public activity.json + immutable edition JSON
  -> tests + Astro build -> commit -> push
  -> Actions build -> Pages deploy -> publication acknowledgment
```

## Storage and transactions

`state.json` is an atomic-replace JSON database, version 1. This is deliberately
simple and requires no SQLite service. It holds current snapshots separately from
immutable activity observations, keyed by stable GitHub node IDs. Events use a
stable upstream identity plus content hash/time. Prior state is retained on
snapshot transitions; edited comments create new observations. Sequence numbers
identify unpublished evidence even when an event's original timestamp is old.

Each repository/source uses its own successful checkpoint and coverage status.
A source runs against a cloned transaction; only success replaces state and
advances its checkpoint. Failure records coverage and leaves prior snapshots,
events and checkpoint intact. Files use atomic rename and owner-only permissions.
The process lock excludes concurrent state mutations; a workflow lease spans the
collection/editorial/build/push/deploy workflow. Locks fail closed after a crash
and need deliberate recovery; timeouts never silently steal an active lock.

Overlap defaults to one hour; missed runs start from the last successful source
checkpoint, not the preceding scheduled time. Initial recent window is seven days.
All existing open issues/PRs are inventoried. Old baseline items create no new-item
events. Recent closed items, releases and child events are collected as recent
history. The UI dates events at source time and identifies baseline work separately.

Collection checkpoints and publication acknowledgment are separate. Publishing
writes generated artifacts and a staging manifest. Only a successful matching
Pages workflow advances the editorial publication sequence. Factual fallback
preserves the last AI briefing and does not acknowledge editorial consumption.
The next editorial run includes all still-unpublished observations.

## Sources

| Source                         | API / reconciliation                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| Repository availability        | REST repository metadata; refuses private sources                                                  |
| Issues + PR metadata           | Paginated issues with since; initial full open inventory, weekly open reconciliation               |
| Conversation comments          | Repository-wide comments with independent since + overlap                                          |
| Inline comments                | Repository-wide PR review comments with independent since + overlap                                |
| PR reviews                     | Submitted reviews for every open PR every run and recently updated closed PRs                      |
| PR heads / commits             | Open and recently updated closed PR list; SHA comparison; commit list on head change               |
| State / labels / ready / merge | Snapshot diffs and repository issue-events stream                                                  |
| Discussions                    | GraphQL discussions + separately paginated comments and replies; answer snapshot; weekly full scan |
| Releases                       | Full paginated release inventory, public non-draft releases; prereleases distinct                  |

Disabled upstream discussions are successful unsupported capability reports. They
are not retried as failures. Optional HA core uses only the configured label:
per-item comments/reviews/events for those tracked items, no global conversation,
release, or discussion ingestion. Path-only PR discovery is not implemented.

Requests use `gh api` without printing tokens. The client checks API budgets,
paginates lists, and performs at most four attempts with bounded exponential
backoff on rate/server/network failures. A throttled source fails visibly and
catches up on the next run; it does not wait indefinitely for the hourly reset.

## Public data and browser

`data/activity.json` contains public snapshots without full bodies and activity
excerpts capped at 1600 characters, with source URLs. Edition files contain
structured claims, referenced evidence excerpts, timestamps, and bundle hash.
The archive is immutable; multiple editions per day are supported. Atom entries
link each edition and its supporting sources. Public data is HTML-escaped and
rendered as text; source Markdown/HTML is never executed. Preferences remain in
browser storage, with schema-checked export/import.

## Known coverage limits

Polling cannot capture all intermediate edits or deleted evidence. GitHub API
outages, rate limits and permission changes can delay collection. Closed PRs whose
reviews change without any parent timestamp change may not be rediscovered after
they leave the overlap window. The issue-events stream can capture associated
state events, but is not a complete audit log. Head commits may include rebased
history; changes are observations, not proof of a shipped fix. GitHub's PR commits
endpoint has a documented 250-commit limit; large PRs require manual inspection.
Discussion answer edits are detected on discussion scan; inactive replies can lag
until weekly reconciliation. Full historical backfill and path-only HA discovery
are outside this initial implementation. The initial full discussion scan may
exceed normal twice-daily run duration; steady runs only scan recent threads plus
weekly reconciliation. Raw history is pruned through the configured retention policy only after deployment
acknowledgment. Identity/dedup metadata and editions remain; monitor their smaller
long-term growth. Do not discard unpublished observations. See retention.md.
