import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  emptyState,
  snapshot,
  record,
  source,
  saveState,
  readState,
  lock,
} from "../lib/state.js";
import { normalize, collectRepo, type Config } from "../lib/collector.js";
import { GitHub } from "../lib/github.js";
import {
  bundle,
  validatePlan,
  validateAcknowledgment,
} from "../lib/publication.js";
const now = "2026-12-09T12:00:00.000Z",
  old = "2020-01-01T00:00:00.000Z",
  recent = "2026-12-09T10:00:00.000Z";
const issue = (extra: any = {}) => ({
  node_id: "I_1",
  id: 1,
  number: 1,
  title: "Device interview",
  body: "Observed an interview failure.",
  html_url: "https://github.com/zigpy/zigpy/issues/1",
  state: "open",
  created_at: old,
  updated_at: old,
  user: { login: "person", type: "User" },
  labels: [],
  ...extra,
});
const cfg: Config = {
  bootstrapDays: 7,
  overlapMinutes: 60,
  reconcileHours: 168,
  repositories: [],
};
const temp = () => mkdtempSync(join(tmpdir(), "zigpy-digest-test-"));
class Fake extends GitHub {
  data: Record<string, any[]> = {};
  discussion = false;
  fail = "";
  seen: string[] = [];
  async call(path: string): Promise<any> {
    this.seen.push(path);
    if (this.fail && path.includes(this.fail))
      throw new Error("fixture failure");
    if (path === "repos/zigpy/zigpy")
      return { private: false, has_discussions: this.discussion };
    if (path.endsWith("/issues/1")) return issue();
    const key = path.split("?")[0];
    return this.data[key] || [];
  }
  async *pages(path: string): AsyncGenerator<any[]> {
    yield await this.call(path);
  }
  async graphql(query: string): Promise<any> {
    if (query.includes("repository(owner:"))
      return {
        repository: {
          discussions: {
            nodes: [
              {
                id: "D_1",
                number: 22,
                title: "Thread",
                body: "Question",
                url: "https://github.com/zigpy/zigpy/discussions/22",
                createdAt: old,
                updatedAt: old,
                closed: false,
                answer: null,
                author: { login: "a" },
              },
            ],
            pageInfo: { hasNextPage: false },
          },
        },
      };
    return {
      node: {
        comments: {
          nodes: [
            {
              id: "DC_1",
              body: "Old comment",
              url: "https://github.com/zigpy/zigpy/discussions/22#discussioncomment-1",
              updatedAt: old,
              createdAt: old,
              author: { login: "a" },
              replies: {
                nodes: [
                  {
                    id: "DR_1",
                    body: "Please test this adapter.",
                    url: "https://github.com/zigpy/zigpy/discussions/22#discussioncomment-2",
                    updatedAt: recent,
                    createdAt: recent,
                    author: { login: "b" },
                  },
                ],
                pageInfo: { hasNextPage: false },
              },
            },
          ],
          pageInfo: { hasNextPage: false },
        },
      },
    };
  }
}
test("baseline is quiet; newly created issue and PR are new", () => {
  const s = emptyState();
  snapshot(s, normalize("zigpy/zigpy", issue(), "issue"), now, recent, true);
  assert.equal(s.sequence, 0);
  snapshot(
    s,
    normalize(
      "zigpy/zigpy",
      issue({ node_id: "I_2", created_at: recent }),
      "issue",
    ),
    now,
    recent,
    true,
  );
  snapshot(
    s,
    normalize(
      "zigpy/zigpy",
      issue({ node_id: "P_3", created_at: recent, head: { sha: "abc" } }),
      "pr",
    ),
    now,
    recent,
    true,
  );
  assert.equal(
    Object.values(s.events).filter((e) => e.kind === "new").length,
    2,
  );
});
test("head, ready, merge and release are distinct transitions", () => {
  const s = emptyState();
  const p = normalize(
    "zigpy/zigpy",
    issue({ head: { sha: "a" }, draft: true }),
    "pr",
  );
  snapshot(s, p, now, recent, true);
  snapshot(
    s,
    { ...p, head: "b", draft: false, status: "merged", updatedAt: now },
    now,
    recent,
    false,
  );
  snapshot(
    s,
    normalize(
      "zigpy/zigpy",
      { ...issue({ node_id: "R_2", created_at: now }), prerelease: true },
      "release",
    ),
    now,
    recent,
    false,
  );
  const kinds = Object.values(s.events).map((e) => e.kind);
  for (const kind of ["head_changed", "ready", "merged", "release"])
    assert.ok(kinds.includes(kind));
  assert.equal(s.items.R_2.status, "prerelease");
});
test("comments, submitted reviews, inline comments, commits and discussion replies on old work; rerun dedup", async () => {
  const dir = temp();
  try {
    const s = emptyState(),
      api = new Fake();
    api.discussion = true;
    api.data["repos/zigpy/zigpy/issues"] = [issue()];
    api.data["repos/zigpy/zigpy/pulls"] = [
      issue({ node_id: "P_2", number: 2, head: { sha: "abc" } }),
    ];
    api.data["repos/zigpy/zigpy/issues/comments"] = [
      {
        id: 55,
        node_id: "C_55",
        issue_url: "https://api.github.com/repos/zigpy/zigpy/issues/1",
        body: "Please provide logs.",
        html_url: issue().html_url + "#issuecomment-55",
        created_at: recent,
        updated_at: recent,
        user: { login: "b" },
      },
    ];
    api.data["repos/zigpy/zigpy/pulls/comments"] = [
      {
        id: 56,
        pull_request_url: "https://api.github.com/repos/zigpy/zigpy/pulls/2",
        body: "Inline feedback",
        html_url: "https://github.com/zigpy/zigpy/pull/2#discussion_r56",
        created_at: recent,
      },
    ];
    api.data["repos/zigpy/zigpy/pulls/2/reviews"] = [
      {
        id: 57,
        body: "Please test.",
        state: "CHANGES_REQUESTED",
        submitted_at: recent,
        html_url: "https://github.com/zigpy/zigpy/pull/2#pullrequestreview-57",
      },
    ];
    api.data["repos/zigpy/zigpy/pulls/2/commits"] = [
      {
        sha: "abc",
        html_url: "https://github.com/zigpy/zigpy/commit/abc",
        commit: { message: "Fix interview", committer: { date: recent } },
      },
    ];
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true },
      cfg,
      api,
      now,
      dir,
    );
    const kinds = Object.values(s.events).map((e) => e.kind);
    for (const k of [
      "comment",
      "review",
      "inline_review",
      "commit",
      "discussion_reply",
    ])
      assert.ok(kinds.includes(k), k);
    const count = s.sequence;
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true },
      cfg,
      api,
      now,
      dir,
    );
    assert.equal(s.sequence, count);
    assert.equal(s.items.I_1.createdAt, old);
    assert.ok(
      !Object.values(s.events).some(
        (e) => e.itemId === "I_1" && e.kind === "new",
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("failed source rolls back events and checkpoint; successful source persists and missed runs overlap", async () => {
  const dir = temp();
  try {
    const s = emptyState();
    s.checkpoints["r:comments"] = old;
    await source(
      s,
      "r:comments",
      now,
      async (d) => {
        d.sequence = 10;
        throw new Error("no");
      },
      dir,
    );
    assert.equal(s.sequence, 0);
    assert.equal(s.checkpoints["r:comments"], old);
    assert.equal(s.coverage["r:comments"].ok, false);
    await source(
      s,
      "r:releases",
      now,
      async (d) => {
        d.sequence = 2;
      },
      dir,
    );
    assert.equal(readState(dir).sequence, 2);
    const api = new Fake();
    s.checkpoints["zigpy/zigpy:comments"] = recent;
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true },
      cfg,
      api,
      now,
      dir,
    );
    assert.ok(
      api.seen.some((p) =>
        p.includes("issues/comments?since=2026-12-09T09:00:00.000Z"),
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("pagination continues past 100 records", async () => {
  class Pages extends GitHub {
    calls = 0;
    async call() {
      this.calls++;
      return this.calls === 1 ? Array(100).fill({ id: 1 }) : [{ id: 2 }];
    }
  }
  const api = new Pages();
  let count = 0;
  for await (const page of api.pages("endpoint")) count += page.length;
  assert.equal(count, 101);
  assert.equal(api.calls, 2);
});
test("collected unpublished evidence survives failed editorial validation and restart; request grounding enforced", () => {
  const dir = temp();
  try {
    const s = emptyState();
    snapshot(
      s,
      normalize(
        "zigpy/zigpy",
        issue({ created_at: recent, body: "Please provide logs." }),
        "issue",
      ),
      now,
      recent,
      true,
    );
    saveState(s, dir);
    const b = bundle(s),
      e = b.events[0],
      claim = { text: "The author requests logs.", evidenceIds: [e.id] };
    const plan: any = {
      bundleHash: b.bundleHash,
      throughSequence: s.sequence,
      overview: "",
      summaries: [
        {
          itemIds: ["I_1"],
          context: claim,
          changed: claim,
          why: claim,
          request: {
            text: "Send logs",
            quote: "Invented request for logs",
            evidenceId: e.id,
          },
        },
      ],
    };
    assert.throws(() => validatePlan(plan, s), /quote/);
    assert.equal(readState(dir).publication.sequence, 0);
    assert.equal(bundle(readState(dir)).events.length, 1);
    delete plan.summaries[0].request;
    validatePlan(plan, s);
    plan.bundleHash = "stale";
    assert.throws(() => validatePlan(plan, s), /Stale/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("publisher lock refuses overlap and can be released", () => {
  const dir = temp();
  try {
    const unlock = lock(dir);
    assert.throws(() => lock(dir), /locked/);
    unlock();
    lock(dir)();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("discussion reconciliation uses previous full scan window, not recent parent checkpoint", async () => {
  const dir = temp();
  try {
    const s = emptyState(),
      api = new Fake();
    api.discussion = true;
    s.checkpoints["zigpy/zigpy:discussions"] = "2026-12-09T11:30:00.000Z";
    s.reconciled["zigpy/zigpy:discussions"] = "2026-11-30T00:00:00.000Z";
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true },
      cfg,
      api,
      now,
      dir,
    );
    assert.ok(
      Object.values(s.events).some((e) => e.kind === "discussion_reply"),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("optional core label scope avoids repository-wide child endpoints and release ingestion", async () => {
  const dir = temp();
  try {
    const s = emptyState(),
      api = new Fake();
    api.data["repos/zigpy/zigpy/issues"] = [
      issue({ labels: [{ name: "integration: zha" }] }),
    ];
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true, label: "integration: zha" },
      cfg,
      api,
      now,
      dir,
    );
    assert.ok(api.seen.some((p) => p.includes("labels=integration%3A%20zha")));
    assert.ok(
      !api.seen.some((p) =>
        /\/issues\/comments|\/pulls\/comments|\/pulls\?|\/releases/.test(p),
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("release publication time takes precedence over old target/tag creation date", () => {
  const s = emptyState();
  const item = normalize(
    "zigpy/zigpy",
    issue({
      node_id: "release-new",
      created_at: old,
      published_at: recent,
      prerelease: false,
    }),
    "release",
  );
  snapshot(s, item, now, recent, true);
  assert.equal(item.createdAt, recent);
  assert.equal(Object.values(s.events)[0].kind, "release");
});
test("labels, closure, reopening, answer changes and edited comments keep distinct observations", () => {
  const s = emptyState();
  const i = normalize("zigpy/zigpy", issue(), "issue");
  snapshot(s, i, now, recent, true);
  snapshot(
    s,
    { ...i, labels: ["help wanted"], status: "closed", updatedAt: recent },
    now,
    recent,
    false,
  );
  snapshot(s, { ...i, status: "open", updatedAt: now }, now, recent, false);
  const d = { ...i, id: "D", type: "discussion" as const, answer: null };
  snapshot(s, d, now, recent, true);
  snapshot(
    s,
    { ...d, answer: "comment-1", status: "answered", updatedAt: now },
    now,
    recent,
    false,
  );
  const e = {
    itemId: i.id,
    repo: i.repo,
    kind: "comment",
    at: recent,
    observedAt: now,
    url: i.url,
    text: "Before edit",
    author: "a",
    bot: false,
  };
  record(s, e, "C1");
  record(s, { ...e, text: "After edit", at: now }, "C1");
  record(s, { ...e, text: "After edit", at: now }, "C1");
  assert.equal(
    Object.values(s.events).filter((e) => e.kind === "comment").length,
    2,
  );
  for (const k of ["labels_changed", "closed", "open", "answer_changed"])
    assert.ok(Object.values(s.events).some((e) => e.kind === k));
});

test("acknowledgment requires deployed commit data to match staged sequence and edition", () => {
  const s = emptyState();
  s.sequence = 5;
  const staged = { throughSequence: 5, at: now, edition: "e1", factual: false };
  const activity = { throughSequence: 5, generatedAt: now };
  const latest = { id: "e1", throughSequence: 5 };
  const run = {
    conclusion: "success",
    status: "completed",
    headSha: "sha",
    workflowName: "Deploy Pages",
  };
  validateAcknowledgment(staged, activity, latest, run, "sha", s);
  assert.throws(
    () =>
      validateAcknowledgment(
        staged,
        { ...activity, throughSequence: 4 },
        latest,
        run,
        "sha",
        s,
      ),
    /manifest/,
  );
  assert.throws(
    () =>
      validateAcknowledgment(
        staged,
        activity,
        latest,
        { ...run, conclusion: "failure" },
        "sha",
        s,
      ),
    /successful/,
  );
  assert.equal(s.publication.sequence, 0);
});

test("bounded retries stop after four transient failures; low budgets refuse collection", async () => {
  let attempts = 0;
  const api = new GitHub(
    async () => {
      attempts++;
      throw { stderr: "HTTP 429 rate limit" };
    },
    async () => {},
  );
  await assert.rejects(api.call("fixture"), /rate limit/);
  assert.equal(attempts, 4);
  let calls = 0;
  const recovery = new GitHub(
    async () => {
      if (++calls === 1) throw { stderr: "HTTP 502" };
      return { stdout: '{"ok":true}' };
    },
    async () => {},
  );
  assert.equal((await recovery.call("fixture")).ok, true);
  const budget = new GitHub(async () => ({
    stdout: JSON.stringify({
      resources: {
        core: { remaining: 2, reset: 1 },
        graphql: { remaining: 5000, reset: 1 },
      },
    }),
  }));
  await assert.rejects(budget.budget(), /Low GitHub rate budget/);
});
test("grouping requires explicit source cross-links and every claim retains evidence", () => {
  const s = emptyState();
  const a = normalize(
    "zigpy/zigpy",
    issue({
      created_at: recent,
      body: "Related work: https://github.com/zigpy/zha/pull/2",
    }),
    "issue",
  );
  const b = normalize(
    "zigpy/zha",
    issue({
      node_id: "P_2",
      number: 2,
      created_at: recent,
      html_url: "https://github.com/zigpy/zha/pull/2",
    }),
    "pr",
  );
  snapshot(s, a, now, recent, true);
  snapshot(s, b, now, recent, true);
  const make = () => {
    const x = bundle(s),
      e = x.events[0];
    const c = { text: "Related changes", evidenceIds: [e.id] };
    return {
      bundleHash: x.bundleHash,
      throughSequence: s.sequence,
      overview: "",
      summaries: [{ itemIds: [a.id, b.id], context: c, changed: c, why: c }],
    };
  };
  validatePlan(make(), s);
  s.items[a.id].links = [];
  assert.throws(() => validatePlan(make(), s), /cross-links/);
});
test("a private or unavailable configured repository cannot leak child source data", async () => {
  const dir = temp();
  try {
    class Private extends Fake {
      async call(path: string) {
        this.seen.push(path);
        return { private: true, has_discussions: true };
      }
    }
    const s = emptyState(),
      api = new Private();
    await collectRepo(
      s,
      { name: "zigpy/zigpy", enabled: true },
      cfg,
      api,
      now,
      dir,
    );
    assert.equal(api.seen.length, 1);
    assert.equal(Object.keys(s.items).length, 0);
    assert.equal(s.coverage["zigpy/zigpy:availability"].ok, false);
    assert.equal(s.checkpoints["zigpy/zigpy:availability"], undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
