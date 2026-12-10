import { readFileSync, existsSync, readdirSync } from "node:fs";
import { lock, readState, atomic, stateDir } from "../lib/state.js";
import {
  publicData,
  validatePlan,
  selectedEvidence,
} from "../lib/publication.js";
import { summaryHistory } from "../lib/discovery.js";
import { retentionSchema } from "../lib/retention.js";
const unlock = lock();
try {
  const s = readState();
  const factual = process.argv.includes("--factual");
  const policy = retentionSchema.parse(
    JSON.parse(readFileSync("config/retention.json", "utf8")),
  );
  const data: any = publicData(s, policy);
  const index: Record<string, any> = existsSync("data/summaries.json")
    ? JSON.parse(readFileSync("data/summaries.json", "utf8"))
    : {};
  let edition: string | undefined;
  if (!factual) {
    const path = process.argv[2] || ".local/plan.json";
    const { plan, b } = validatePlan(JSON.parse(readFileSync(path, "utf8")), s);
    edition = new Date().toISOString().replace(/[:.]/g, "-");
    const evidence = selectedEvidence(plan, b);
    const result = {
      id: edition,
      generatedAt: data.generatedAt,
      ...plan,
      evidence,
      items: Object.fromEntries(
        plan.summaries
          .flatMap((entry) => entry.itemIds)
          .map((id) => {
            const { body, ...item } = s.items[id];
            return [id, item];
          }),
      ),
    };
    for (const entry of plan.summaries)
      for (const id of entry.itemIds)
        index[id] = {
          summary: entry,
          evidence: Object.fromEntries(
            [
              ...entry.context.evidenceIds,
              ...entry.changed.evidenceIds,
              ...entry.why.evidenceIds,
              ...(entry.request ? [entry.request.evidenceId] : []),
            ].map((ref) => [ref, evidence[ref]]),
          ),
          generatedAt: data.generatedAt,
          throughSequence: s.sequence,
        };
    atomic("data/summaries.json", index);
    atomic(`data/editions/${edition}.json`, result);
    atomic("data/latest.json", result);
  }
  data.summaries = index;
  data.summaryHistory = summaryHistory(
    readdirSync("data/editions")
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(`data/editions/${f}`, "utf8"))),
    Date.parse(data.generatedAt),
    policy.liveActivityDays,
  );
  atomic("data/activity.json", data);
  atomic(`${stateDir}/staged-publication.json`, {
    throughSequence: s.sequence,
    edition,
    factual,
    at: data.generatedAt,
  });
  console.log(
    `Staged ${edition || "factual activity; previous briefing preserved"}. Publication checkpoint advances only after successful Pages deployment.`,
  );
} finally {
  unlock();
}
