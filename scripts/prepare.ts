import { existsSync, readFileSync } from "node:fs";
import { readState, atomic, stateDir } from "../lib/state.js";
import { bundle } from "../lib/publication.js";
const b = bundle(readState());
atomic(`${stateDir}/editorial-bundle.json`, {
  ...b,
  previousSummaries: existsSync("data/summaries.json")
    ? JSON.parse(readFileSync("data/summaries.json", "utf8"))
    : {},
});
console.log(
  `Evidence: ${stateDir}/editorial-bundle.json (${b.events.length} unpublished events). Write .local/plan.json per docs/editorial.md.`,
);
