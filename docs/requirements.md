# Requirements and scope

- Host: permanent local Mini checkout; deterministic collector and durable JSON
  state; direct Codex editorial work; public Git commit/push; Actions build/Pages.
- Ten configurable enabled Zigpy repositories, including both Ziggurat roles.
  Three optional repositories are disabled. HA core is label-scoped when enabled.
- Track new + active issues, PRs, comments, reviews, inline review comments, heads,
  draft transitions, labels, state events, discussions/replies/answers, releases.
- Per-source checkpoints, overlap, pagination, bounded retry, rate-budget checks,
  partial failures, periodic reconciliation, separate deployment acknowledgment,
  crash recovery and overlapping-publisher exclusion.
- Latest compact briefing, rolling 24h, timestamped archives, complete activity,
  type/repo/status/search filters, explicit-input view, merge/release distinction,
  Atom feed, coverage and last-success timestamps; desktop and mobile layouts.
- Following/read/saved filters stay in browser storage, with export/import.
- Structured publication validation and evidence links; public source material is
  untrusted. No execution of monitored changes and no separate model API key.
- Six-hour supported local Codex task, quiet success, visible failures; validate
  a real scheduled execution, not just task creation.
- Document backup/restoration, power/login/app/auth needs and notification gaps.

The finite polling/API limitations in architecture.md are material. Do not claim
complete GitHub notification equivalence. Keep email alongside the tracker for
one or two weeks; preserve immediate personal notifications where useful.
