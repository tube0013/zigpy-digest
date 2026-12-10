# Validation record

Setup and implementation started on 2026-12-09 (America/New_York).

## Automated checks

`npm test` exercises representative public-shaped fixtures for baseline/new items,
comments on old work, submitted reviews, inline comments, commits/head SHA changes,
draft/ready transitions, labels, closure/reopening, answer changes, discussion
replies (including weekly catch-up independent of parent timestamps), REST
pagination, deduplication/edits, source rollback and checkpoint preservation,
overlap after missed runs, publisher locks, editorial failure/restart recovery,
release publication timing, HA label scope, rate budgets/bounded retries, and
commit-bound deployment acknowledgment. No test code from monitored PRs executes.

`npm run check` checks TypeScript. `npm run build` validates public JSON/evidence,
runs Astro diagnostics and builds, checks internal links/fragments, and parses the
Atom feed. CI repeats tests, type checks and build before deploying Pages.

## Live checks

- GitHub authentication verified as tube0013 using the installed CLI/keychain.
- All ten source repositories available. Discussions enabled on zigpy, zha,
  zha-device-handlers, zigpy-znp, zigpy-xbee and ziggurat; disabled on the other four.
- First zigpy-ziggurat bootstrap: 14 snapshots, zero activity events, no failures;
  old baseline work did not become a list of false new items.
- Public destination tube0013/zigpy-digest created; Pages configured for Actions.

The remaining live execution results are recorded here after the complete manual
run and actual scheduled-run verification. Do not treat task creation as proof a
scheduled run executed.

- Complete initial inventory: 3,002 items and 2,863 activity observations across all
  ten repositories. All configured source capabilities successful after retry.
  Bootstrap exposed an undefined-value hashing bug in the earlier running process;
  fixed and regression-tested before publication. Failed-source checkpoints held.
- Live zigpy-ziggurat retry and subsequent repeat each retained 2,863 events and
  3,002 items; the unchanged repeat issued 13 requests and produced no duplicates.
- Fifteen fixture tests pass. Astro diagnostics and TypeScript report no errors.
- First populated build validates 3,002 items, 2,863 events, 17 internal links,
  three pages and one Atom entry. Public index omits full snapshot bodies.
- Browser search, following, mark-read and saved-filter restoration verified across
  reload. Mobile check found a long technical identifier overflowing at 390px;
  wrapping was corrected before deployment.
- Rechecked mobile width: document scroll width equals the 390px viewport.
  Exported preferences, changed search, and imported the export; saved filters and
  the expected item count were restored. Test follows/read markers were reset.

- Initial Pages workflow 48441231814 successfully built and deployed commit
  7af5c877a56e8cc35a9420e4e821f51b078dcc3f. Live site and Atom returned HTTP 200;
  deployment acknowledgment advanced the editorial checkpoint to sequence 2,863.
- Upgraded official Actions to current stable releases after GitHub's first build
  reported deprecated Node 20 runtime annotations. Actions remain build/publish only.

## Actual scheduled execution

The supported Codex task **Publish Zigpy Digest** is active in local execution
mode against the permanent checkout. Nominal times are 01:41, 07:41, 13:41 and
19:41 America/New_York. The app adds scheduling jitter; the first 19:41 nominal
run launched at 19:43:38 on 2026-12-09.

The first run acquired its workflow lease at 19:43:48 and completed publication
by 19:49:13 Eastern. The initial sandboxed network attempt failed; the run retried
through the app's approved-access flow without interactive user input. The full
collector then completed in about 165 seconds with 1,014 requests, all ten
repositories and all 80 source/capability checks passing.

It found two new observations: substantive feedback on old MOES curtain-switch
work and routine Codecov activity. Codex selected the calibration report for the
briefing and retained both observations in the list. The run passed tests, type
checks and build, committed and pushed 7d727e370c792a09fc695587bdac0b73d2bedb7c,
verified successful Pages workflow **48442903241**, checked the live site and feed,
and acknowledged publication through sequence **2,865**. The final inventory was
3,002 items. Both publisher locks were released.

An ignored `.local/state/scheduled-run.json` receipt preserves start/finish times,
hostname, outcome, commit, edition, Actions run ID and coverage count. Task identity
and host paths live in `.local/host.json`. The app's saved notification policy is
failure-only. No system-wide sandbox relaxation or permanent command allow rules
were needed; temporary rule experiments were removed. A restart/login still
requires verifying that Codex, the checkout, networking and keychain are available.

## Quieter discovery and retention update

- Default Discover now lists only 24-hour opening/merge/release/new-issue
  milestones. Existing-work changes are absent from the default view and Atom
  feed; browser-local Following displays them with citations. Device support
  requests are collapsed. The full retained activity is available separately.
- Browser check: followed old issue #3973 through All activity, saw its calibration
  change summary only in Following, and verified the selected view survived reload.
  The Input requested queue showed exact quoted requests or actual source labels.
  Mobile document width matched the 390px viewport.
- Added regression coverage for post-publication pruning, pending-evidence
  protection, replay deduplication after pruning, compact-body rehydration,
  reopenings, discovery classification and all unread Following summaries.
- Configured 30-day raw history, terminal-body and live activity windows. Preview
  found 828 cold bodies eligible for compaction, with no recent events eligible.
  Archives, source citations, identities and checkpoints remain preserved.

## Mobile archive navigation and bulk read control

Archive index and edition pages now have an explicit Home control at the top and
Back to main feed at the bottom. At a 390px viewport, both archive routes returned
to the feed successfully. Mark all read marked all currently collected items in
the test browser, across filters: the Unread view went from 291 items to zero and
remained at zero after reload. Mobile width stayed at 390px without overflow.
Read preferences remain local to the browser; future collection sequences remain
unread. This test used the localhost preview, not the user's live read state.
