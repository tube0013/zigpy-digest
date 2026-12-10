import { existsSync, readFileSync } from "node:fs";
import { readState, atomic, stateDir } from "../lib/state.js";
import { bundle } from "../lib/publication.js";
const b = bundle(readState());
atomic(`${stateDir}/editorial-bundle.json`, {
  ...b,
  discoveryCandidates: b.events
    .filter((e) =>
      ["new", "merged", "release", "released", "prerelease"].includes(e.kind),
    )
    .map((e) => ({ eventId: e.id, itemId: e.itemId, kind: e.kind })),
  editorialPolicy: {
    discover:
      "New PRs, PR merges, new issue reports, and releases only. Group device support requests. No intermediate existing-work updates in Discover.",
    following:
      "Write concise item-level updates for material changes to existing work, for browser-local Following. Set audience=following. Omit routine bot chatter; bookmarks are never sent to the host.",
    input:
      "Actual unresolved explicit requests only. Set audience=input and provide an exact quote. Do not infer a request.",
  },
  previousSummaries: existsSync("data/summaries.json")
    ? JSON.parse(readFileSync("data/summaries.json", "utf8"))
    : {},
});
console.log(
  `Evidence: ${stateDir}/editorial-bundle.json (${b.events.length} unpublished events). Write .local/plan.json per docs/editorial.md.`,
);
