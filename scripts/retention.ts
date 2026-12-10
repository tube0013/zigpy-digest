import { readFileSync } from "node:fs";
import { readState } from "../lib/state.js";
import { compactState, retentionSchema } from "../lib/retention.js";
const policy = retentionSchema.parse(
  JSON.parse(readFileSync("config/retention.json", "utf8")),
);
console.log(
  JSON.stringify(
    { dryRun: true, policy, ...compactState(readState(), policy) },
    null,
    2,
  ),
);
