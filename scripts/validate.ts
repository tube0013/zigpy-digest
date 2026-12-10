import { readFileSync, readdirSync, existsSync } from "node:fs";
import { z } from "zod";
import { retentionSchema } from "../lib/retention.js";
import { hash } from "../lib/state.js";
import { planSchema } from "../lib/publication.js";
const gh = z.string().regex(/^https:\/\/github\.com\//);
const item = z
  .object({
    id: z.string(),
    repo: z.string(),
    number: z.number(),
    type: z.enum(["issue", "pr", "discussion", "release"]),
    title: z.string(),
    url: gh,
    status: z.string(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    labels: z.array(z.string()),
    links: z.array(gh),
  })
  .loose();
const event = z
  .object({
    id: z.string(),
    itemId: z.string(),
    url: gh,
    text: z.string(),
    at: z.iso.datetime(),
    sequence: z.number(),
  })
  .loose();
const data = z
  .object({
    version: z.literal(1),
    generatedAt: z.iso.datetime(),
    throughSequence: z.number().int().nonnegative(),
    retainedFrom: z.iso.datetime().optional(),
    retention: retentionSchema.optional(),
    items: z.array(item),
    events: z.array(event),
    coverage: z.record(
      z.string(),
      z.object({ at: z.iso.datetime(), ok: z.boolean(), detail: z.string() }),
    ),
  })
  .loose()
  .parse(JSON.parse(readFileSync("data/activity.json", "utf8")));
const ids = new Set(data.items.map((i) => i.id));
const seen = new Set();
for (const e of data.events) {
  if (!ids.has(e.itemId) || seen.has(e.id))
    throw new Error("Orphan or duplicate event");
  seen.add(e.id);
}
for (const file of readdirSync("data/editions")) {
  if (!file.endsWith(".json")) continue;
  const raw = JSON.parse(readFileSync(`data/editions/${file}`, "utf8"));
  const p = planSchema.loose().parse(raw);
  for (const entry of p.summaries) {
    for (const id of [
      ...entry.context.evidenceIds,
      ...entry.changed.evidenceIds,
      ...entry.why.evidenceIds,
      ...(entry.request ? [entry.request.evidenceId] : []),
    ]) {
      if (!raw.evidence[id] || !gh.safeParse(raw.evidence[id].url).success)
        throw new Error("Missing archival evidence");
    }
  }
}
console.log(
  `Validated ${data.items.length} items and ${data.events.length} events.`,
);

if (existsSync("data/latest.json")) {
  const latest = JSON.parse(readFileSync("data/latest.json", "utf8"));
  const archived = JSON.parse(
    readFileSync(`data/editions/${latest.id}.json`, "utf8"),
  );
  if (
    hash(latest) !== hash(archived) ||
    latest.throughSequence > data.throughSequence
  )
    throw new Error("Latest briefing does not match archive/activity");
}
if (existsSync("data/summaries.json")) {
  const index = JSON.parse(readFileSync("data/summaries.json", "utf8"));
  for (const [id, v] of Object.entries(index) as [string, any][]) {
    if (!ids.has(id)) throw new Error("Unknown summary item");
    planSchema.parse({
      bundleHash: "index",
      throughSequence: v.throughSequence,
      overview: "",
      summaries: [v.summary],
    });
    for (const claim of [v.summary.context, v.summary.changed, v.summary.why])
      for (const ref of claim.evidenceIds)
        if (!v.evidence[ref] || !gh.safeParse(v.evidence[ref].url).success)
          throw new Error("Missing summary evidence");
  }
}

const publicHistory = (data as any).summaryHistory || {};
for (const [id, rows] of Object.entries(publicHistory) as [string, any[]][]) {
  if (!ids.has(id) || !Array.isArray(rows))
    throw new Error("Unknown Following history item");
  for (const row of rows) {
    planSchema.parse({
      bundleHash: "history",
      throughSequence: row.throughSequence,
      overview: "",
      summaries: [row.summary],
    });
    z.iso.datetime().parse(row.generatedAt);
    if (!row.summary.itemIds.includes(id))
      throw new Error("Following history item mismatch");
    for (const claim of [
      row.summary.context,
      row.summary.changed,
      row.summary.why,
    ])
      for (const ref of claim.evidenceIds)
        if (!row.evidence[ref] || !gh.safeParse(row.evidence[ref].url).success)
          throw new Error("Missing Following history evidence");
  }
}
