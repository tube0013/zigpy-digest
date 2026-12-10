import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyState, snapshot, record, hash } from "../lib/state.js";
import { normalize } from "../lib/collector.js";
import { compactState, defaultRetention } from "../lib/retention.js";
import { bundle, publicData, validatePlan } from "../lib/publication.js";
import { discoveryEntries, isDiscoverSummary } from "../lib/discovery.js";
const old = "2026-09-01T00:00:00.000Z",
  recent = "2026-12-09T12:00:00.000Z",
  now = "2026-12-10T00:00:00.000Z";
const item = (overrides: any = {}) =>
  normalize(
    "zigpy/zigpy",
    {
      node_id: "P1",
      number: 1,
      title: "Improve routing",
      html_url: "https://github.com/zigpy/zigpy/pull/1",
      body: "Technical context ".repeat(400),
      created_at: old,
      updated_at: old,
      state: "closed",
      merged_at: old,
      head: { sha: "abc" },
      labels: [],
      ...overrides,
    },
    "pr",
  );
function observation(s: ReturnType<typeof emptyState>, id = "C1", at = old) {
  record(
    s,
    {
      itemId: "P1",
      repo: "zigpy/zigpy",
      kind: "comment",
      at,
      observedAt: at,
      url: "https://github.com/zigpy/zigpy/pull/1#issuecomment-1",
      text: "Detailed diagnostic log ".repeat(100),
      author: "a",
      bot: false,
    },
    id,
  );
}
test("old acknowledged raw history is pruned while identity, checkpoint and body hash remain", () => {
  const s = emptyState();
  s.items.P1 = item();
  observation(s);
  const original = Object.values(s.events)[0];
  s.publication.sequence = s.sequence;
  s.checkpoints.source = recent;
  const result = compactState(s, defaultRetention, now);
  assert.equal(result.events, 1);
  assert.equal(result.bodies, 1);
  assert.ok(result.bytesSaved > 0);
  assert.equal(s.items.P1.body, "");
  assert.equal(s.items.P1.bodyHash, hash(item().body));
  assert.equal(s.items.P1.status, "merged");
  assert.equal(s.checkpoints.source, recent);
  assert.equal(s.seenEvents?.[original.id], original.sequence);
  const seq = s.sequence;
  observation(s);
  assert.equal(s.sequence, seq, "reconciliation cannot replay a pruned event");
  snapshot(s, item(), now, recent, false);
  assert.equal(s.sequence, seq, "rehydrating a compacted body must be quiet");
});
test("pending evidence and recent activity protect bodies, even on old merged work", () => {
  const s = emptyState();
  s.items.P1 = item();
  observation(s);
  compactState(s, defaultRetention, now);
  assert.ok(s.items.P1.body);
  assert.equal(Object.keys(s.events).length, 1);
  assert.equal(bundle(s).events.length, 1);
  s.publication.sequence = s.sequence;
  observation(s, "C2", recent);
  s.publication.sequence = s.sequence;
  compactState(s, defaultRetention, now);
  assert.ok(s.items.P1.body);
  assert.equal(Object.keys(s.events).length, 1);
});
test("reopening compacted work is a transition rather than a new item; real edits remain detectable", () => {
  const s = emptyState();
  s.items.P1 = item();
  s.publication.sequence = s.sequence;
  compactState(s, defaultRetention, now);
  snapshot(
    s,
    item({
      state: "open",
      merged_at: null,
      body: "Revised technical context",
      updated_at: recent,
    }),
    now,
    recent,
    false,
  );
  const kinds = Object.values(s.events).map((e) => e.kind);
  assert.ok(kinds.includes("open"));
  assert.ok(kinds.includes("body_changed"));
  assert.ok(!kinds.includes("new"));
  assert.ok(s.items.P1.body);
});
test("live window excludes expired published events but never excludes pending old evidence", () => {
  const s = emptyState();
  s.items.P1 = item();
  observation(s);
  assert.equal(publicData(s, defaultRetention, now).events.length, 1);
  s.publication.sequence = s.sequence;
  assert.equal(publicData(s, defaultRetention, now).events.length, 0);
  assert.ok(
    publicData(s, defaultRetention, now).items.some((i) => i.id === "P1"),
    "Following retains its item identity",
  );
});
test("Discover includes new PRs and merges, issues and releases, not intermediate comments or old milestones", () => {
  const pr = item({ state: "open", merged_at: null });
  const issue = {
    ...pr,
    id: "I1",
    type: "issue" as const,
    title: "[Device Support Request] Thermostat",
  };
  const release = {
    ...pr,
    id: "R1",
    type: "release" as const,
    status: "released",
  };
  const events = [
    {
      id: "new",
      itemId: pr.id,
      kind: "new",
      at: recent,
      sequence: 1,
      url: pr.url,
    },
    {
      id: "comment",
      itemId: pr.id,
      kind: "comment",
      at: recent,
      sequence: 2,
      url: pr.url,
    },
    {
      id: "merge",
      itemId: pr.id,
      kind: "merged",
      at: recent,
      sequence: 3,
      url: pr.url,
    },
    {
      id: "old",
      itemId: pr.id,
      kind: "merged",
      at: old,
      sequence: 4,
      url: pr.url,
    },
    {
      id: "device",
      itemId: issue.id,
      kind: "new",
      at: recent,
      sequence: 5,
      url: issue.url,
    },
    {
      id: "release",
      itemId: release.id,
      kind: "release",
      at: recent,
      sequence: 6,
      url: release.url,
    },
  ];
  const result = discoveryEntries(
    { items: [pr, issue, release], events },
    Date.parse(now),
  );
  assert.deepEqual(
    new Set(result.map((e) => e.kind)),
    new Set(["pr-new", "pr-merged", "device", "release"]),
  );
  assert.ok(
    !result.some((r) => r.event.id === "comment" || r.event.id === "old"),
  );
  assert.equal(
    discoveryEntries(
      { items: [{ ...pr, labels: ["dependencies"] }], events },
      Date.parse(now),
    ).length,
    0,
  );
});
test("intermediate AI updates are allowed in Following but rejected from the discovery briefing and feed", () => {
  const s = emptyState();
  s.items.P1 = item({ state: "open", merged_at: null });
  observation(s, "recent", recent);
  const b = bundle(s),
    id = b.events[0].id,
    claim = { text: "The author supplied test results.", evidenceIds: [id] };
  const summary = {
    itemIds: ["P1"],
    audience: "following",
    context: claim,
    changed: claim,
    why: claim,
  };
  const plan = {
    bundleHash: b.bundleHash,
    throughSequence: s.sequence,
    overview: "",
    summaries: [summary],
  };
  validatePlan(plan, s);
  assert.equal(isDiscoverSummary(summary, s.items, b.evidence), false);
  assert.throws(
    () =>
      validatePlan(
        { ...plan, summaries: [{ ...summary, audience: "discover" }] },
        s,
      ),
    /intermediate changes/,
  );
  assert.throws(
    () =>
      validatePlan(
        { ...plan, summaries: [{ ...summary, audience: "input" }] },
        s,
      ),
    /grounded explicit request/,
  );
});
test("failed publication leaves old evidence pending, while successful acknowledgment permits retention", () => {
  const s = emptyState();
  s.items.P1 = item();
  observation(s);
  const initial = bundle(s);
  compactState(s, defaultRetention, now);
  assert.equal(bundle(s).bundleHash, initial.bundleHash);
  s.publication.sequence = s.sequence;
  compactState(s, defaultRetention, now);
  assert.equal(Object.keys(s.events).length, 0);
  assert.equal(s.items.P1.body, "");
});
test("Following keeps every unread summary within the live window rather than only the last run", async () => {
  const { summaryHistory, unreadSummaries } =
    await import("../lib/discovery.js");
  const claim = { text: "Source-linked update", evidenceIds: ["e"] };
  const summary = {
    itemIds: ["P1"],
    audience: "following",
    context: claim,
    changed: claim,
    why: claim,
  };
  const editions = [
    {
      id: "older",
      generatedAt: old,
      throughSequence: 1,
      summaries: [summary],
      evidence: { e: { url: "https://github.com/zigpy/zigpy/pull/1" } },
    },
    {
      id: "a",
      generatedAt: "2026-12-09T06:00:00.000Z",
      throughSequence: 2,
      summaries: [summary],
      evidence: { e: { url: "https://github.com/zigpy/zigpy/pull/1" } },
    },
    {
      id: "b",
      generatedAt: recent,
      throughSequence: 3,
      summaries: [summary],
      evidence: { e: { url: "https://github.com/zigpy/zigpy/pull/1" } },
    },
  ];
  const history = summaryHistory(editions, Date.parse(now));
  assert.deepEqual(
    history.P1.map((u) => u.editionId),
    ["b", "a"],
  );
  assert.equal(unreadSummaries(history.P1, 0).length, 2);
  assert.equal(unreadSummaries(history.P1, 2).length, 1);
  assert.equal(unreadSummaries(history.P1, 3)[0].editionId, "b");
});
test("marking an item read acknowledges its batch summary as well as its own events", async () => {
  const { itemReadSequence, unreadSummaries } =
    await import("../lib/discovery.js");
  const summary = { throughSequence: 100 };
  const read = itemReadSequence([{ sequence: 20 }], summary);
  assert.equal(read, 100);
  assert.equal(
    unreadSummaries([summary], read).length,
    1,
    "read items retain a latest-summary fallback",
  );
  assert.ok(
    !unreadSummaries([summary], read).some((s) => s.throughSequence > read),
  );
  assert.equal(itemReadSequence([{ sequence: 101 }], summary), 101);
});
