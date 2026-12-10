# Retention

Merged and reported work does not need its full diagnostic logs forever. It does
need a small identity record, or later reconciliation/reopening would announce it
as new again. Published summaries also need their source references to remain
inspectable. This policy separates those concerns.

Defaults are in `config/retention.json`:

| Data                                                       | Policy                                                                                               |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Raw local activity and previous payloads                   | Prune after 30 days, only if acknowledged as published; use the later of source and observation time |
| Full bodies of closed/merged items and old releases        | Compact after 30 quiet days; keep ID, repo/number, title, URL, state, labels, head and body hash     |
| Open work's current body                                   | Keep for editorial context                                                                           |
| Current website activity                                   | Rolling 30 days, with pending evidence protected                                                     |
| Stable identity/dedup records and checkpoints              | Keep; prevents replays and false new items                                                           |
| Per-item latest summaries and published editions/citations | Keep; archives and Following remain usable                                                           |
| Browser Following/read preferences                         | Browser-local; retention does not delete bookmarks                                                   |

Pruning runs **after successful deployment acknowledgment**, never on collection,
summary, build or push failure. Unpublished evidence is protected even if its
original timestamp is old. New comments after closure start a new quiet period.
Reopened work keeps its identity and can be hydrated again from GitHub; body hashes
avoid false edit events just because a compacted body was fetched again.

`npm run retention` previews compaction without writing state. The last applied
result is recorded privately in `.local/state/last-retention.json`. During initial
rollout, a private one-time migration copy is kept in
`.local/backups/retention-migration/state.json`; it can be removed after verification
or included in the user's private backup rotation. Future runs do not accumulate
full-state compaction backups. See operations.md for backups and restoration.

Small metadata/dedup tables and published archives still grow with distinct work;
this bounds bulky raw history, not every byte of lifetime storage. Source activity
older than the live window is no longer guaranteed searchable on the website;
published summaries remain in timestamped archives and full source threads remain
on GitHub. Pruning the working data does **not** erase old versions already stored
in Git history. This workflow does not rewrite published Git history or remove
published editions. It is not a secret-removal procedure.
