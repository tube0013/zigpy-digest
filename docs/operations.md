# Mini operation and recovery

## Permanent host

The permanent publishing checkout is recorded in ignored `.local/host.json`, on
the local disk outside iCloud. Host-specific paths are not public configuration. Persistent private state: `.local/state` in that checkout. Override
with `ZIGPY_DIGEST_STATE=/absolute/persistent/path` only if every collector,
preparation, publication and acknowledgment command uses the same setting. No
worktree, Actions cache, or chat history is authoritative. Do not delete the
checkout when cleaning up old Codex chats.

Observed setup: Apple M4 Mac mini, macOS, Node 26.15.0, npm 11.21.3, Git and GitHub
CLI. Authenticated GitHub owner: tube0013, HTTPS Git operations using `gh` keychain
authentication. No credential values belong in files, stdout, the website, or Git.
The authenticated account has repo/workflow access. Verify periodically with
`gh api user --jq .login`, not by printing a token. `gh auth setup-git` configures
Git to use the existing CLI credential helper without embedding credentials.

Power inspection showed AC system sleep disabled (`sleep 0`) and restart after
power failure enabled (`autorestart 1`). Keep the Mini powered, online, and awake;
display sleep is fine. Codex must stay running and the project must stay mounted.
After a restart, log in, open Codex, confirm the local project and Scheduled task,
and run a collection/deployment check. FileVault/login/keychain can require human
login after reboot. Automatic restart alone does not establish an unattended
logged-in Codex session; no system login security settings were weakened.

Scheduled tasks run with the app's permission settings. The workflow requires
network access to GitHub and permission to invoke npm/Node, gh, and Git in this
checkout. Test the actual scheduled execution; a manual run alone proves neither
scheduler launch nor unattended permissions. Use narrow command approvals/rules
if requested by the app rather than enabling unrestricted access. See official
[scheduled tasks documentation](https://learn.chatgpt.com/docs/automations?surface=app).

## Publishing and retries

Acquire `npm run workflow -- begin RUN_ID` for the whole reporting session and
release with `npm run workflow -- end RUN_ID` in a finally step. Per-command
publisher locks protect JSON state as well. If a run crashes, inspect the lock's
owner/time and confirm no collection/editorial/push is active before removing a
stale lock. Never remove another running publisher's lock.

Run the steps in AGENTS.md. After push:

```sh
gh run list --workflow pages.yml --commit "$(git rev-parse HEAD)" --limit 5
gh run watch RUN_ID --exit-status
npm run ack:publication -- RUN_ID
```

Acknowledgment verifies the successful workflow name and exact current commit.
Until then, all evidence after the old publication checkpoint remains pending.
If push fails, retain commit and retry push. If build/deploy fails, fix it, push a
new commit, and acknowledge its successful workflow. If deployment succeeded but
ack failed, verify `.local/state/staged-publication.json` still matches the deployed
`data/latest.json` throughSequence/edition, then rerun ack. Do this **before staging
another edition**. If staging was overwritten, recover the manifest from deployed
edition JSON and sequence, inspect it, and then acknowledge; never guess a sequence.

Source failures are independent. Inspect `coverage` and `checkpoints` in state;
rerun `npm run collect -- --repo=zigpy/REPOSITORY` to retry one repository. Successful
source checkpoints may advance, failed ones must not. A summary failure can still
publish factual activity with `npm run publish:data -- --factual`; the previous AI
briefing retains its original timestamp. The next editorial bundle still contains
unacknowledged events. Do not overwrite a prior immutable archive filename.

## Failure detection

The site shows per-source coverage, the last successful full source update and
the timestamp of the AI briefing separately. It warns on activity data older than
12 hours. The scheduled task is configured for failure-only notifications. Check
Scheduled for failed/skipped runs and GitHub Actions for failed builds/deployments.
The static site cannot send an alert if the Mini/app is completely offline; the
visible stale indicator appears when the site is visited. External uptime alerts
are not configured. Review the first few scheduled outputs and source coverage.

## Backup and restoration

Back up the **whole `.local` directory**, especially state.json, staging manifest,
last-deployment.json, any pending plan and bundle, plus the repository config and
Git history. Backups are private: they can include raw logs. Use an encrypted local
or Time Machine destination; no backup destination was inferred or provisioned.
For a consistent copy, acquire the workflow lease while no command is running,
copy `.local` to an encrypted backup volume, verify JSON parses, then release it.
Keep multiple generations. The public Git repository is not a backup of collection
checkpoints or unpublished evidence.

To restore: clone this repository to the same permanent path, run `npm ci`, restore
`.local` from the last consistent backup with owner-only access, remove only stale
locks after checking their owners, authenticate `gh`, and inspect publication vs
staging/deployed edition sequences. Run tests, collect (overlap catches missed
activity), prepare and publish. Confirm Pages and reattach/review the supported
Codex task's project path. Without a private-state backup, a new bootstrap loses
unpublished observations and treats existing open work as baseline again. Do not
pretend that reconstructs missed notifications.

## Configured recurring operation

The active local task is named **Publish Zigpy Digest** in Scheduled on this Mini.
It runs twice daily at 5 a.m. and 5 p.m. in America/New_York (Eastern time),
following daylight saving time, with small app scheduling jitter. Its private identity is in `.local/host.json`; do not
create a duplicate. Use the supported scheduling tool to inspect or update it.
The first actual scheduled publication completed successfully; see validation.md.
Its receipt is `.local/state/scheduled-run.json`. This is evidence of local
execution and successful publication, not a guarantee against future outages or
authentication changes. Routine successful runs are muted with the app's
failure-only notification policy.

Current retention and data-size controls are described in retention.md. Preview
with `npm run retention`; successful deployment acknowledgment performs compaction.
Do not run broad cleanup against `.local` or delete identity/checkpoint records.
