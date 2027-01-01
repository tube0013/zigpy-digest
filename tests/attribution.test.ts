import assert from "node:assert/strict";
import test from "node:test";
import { sourceAuthor, sourceLabel } from "../lib/attribution.js";
import { bundle, selectedEvidence } from "../lib/publication.js";
import { emptyState } from "../lib/state.js";

test("source attribution distinguishes commenters from issue authors and leaves unknown authors blank", () => {
  const items = { issue: { author: "opener" } };
  const evidence = {
    comment: { kind: "comment", itemId: "issue" },
    snapshot: { kind: "snapshot", itemId: "issue" },
    archived: { kind: "comment", itemId: "issue", author: "reviewer" },
    unknown: { kind: "comment", itemId: "issue" },
  };
  assert.equal(
    sourceAuthor(
      "comment",
      evidence,
      { comment: { author: "commenter" } },
      items,
    ),
    "commenter",
  );
  assert.equal(sourceAuthor("snapshot", evidence, {}, items), "opener");
  assert.equal(sourceAuthor("archived", evidence, {}, items), "reviewer");
  assert.equal(sourceAuthor("unknown", evidence, {}, items), "");
  assert.equal(sourceLabel(1, "commenter"), "[1] @commenter");
  assert.equal(sourceLabel(1, ""), "[1]");
});

test("publication evidence retains the comment author's username", () => {
  const state = emptyState();
  state.sequence = 1;
  state.events.comment = {
    id: "comment",
    itemId: "issue",
    repo: "zigpy/zigpy",
    kind: "comment",
    at: "2027-01-01T10:00:00Z",
    observedAt: "2027-01-01T10:00:00Z",
    url: "https://github.com/zigpy/zigpy/issues/1#issuecomment-1",
    text: "Test result",
    author: "commenter",
    bot: false,
    hash: "hash",
    sequence: 1,
  };
  const b = bundle(state);
  const claim = { text: "Test result", evidenceIds: ["comment"] };
  const result = selectedEvidence(
    {
      bundleHash: b.bundleHash,
      throughSequence: 1,
      overview: "",
      summaries: [
        {
          itemIds: ["issue"],
          audience: "following",
          context: claim,
          changed: claim,
          why: claim,
        },
      ],
    },
    b,
  );
  assert.equal(result.comment.author, "commenter");
});
