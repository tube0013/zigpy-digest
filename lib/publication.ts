import { isDiscoverSummary } from "./discovery.js";
import { z } from "zod";
import { defaultRetention, type Retention } from "./retention.js";
import { hash, type State } from "./state.js";
const claim = z
  .object({
    text: z.string().min(1).max(1600),
    evidenceIds: z.array(z.string()).min(1),
  })
  .strict();
export const planSchema = z
  .object({
    bundleHash: z.string(),
    throughSequence: z.number().int().nonnegative(),
    overview: z.string().max(1200),
    summaries: z
      .array(
        z
          .object({
            itemIds: z.array(z.string()).min(1),
            audience: z
              .enum(["discover", "following", "input"])
              .default("discover"),
            context: claim,
            changed: claim,
            why: claim,
            request: z
              .object({
                text: z.string().min(1),
                quote: z.string().min(8),
                evidenceId: z.string(),
              })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();
export type Plan = z.infer<typeof planSchema>;
export function bundle(s: State) {
  const events = Object.values(s.events)
    .filter((e) => e.sequence > s.publication.sequence)
    .sort((a, b) => a.sequence - b.sequence);
  const items = Object.values(s.items).filter((i) =>
    events.some((e) => e.itemId === i.id),
  );
  const evidence = Object.fromEntries([
    ...events.map((e) => [
      e.id,
      {
        itemId: e.itemId,
        url: e.url,
        text: e.text,
        at: e.at,
        kind: e.kind,
        author: e.author,
      },
    ]),
    ...items.map((i) => [
      `item:${i.id}:${hash(i)}`,
      {
        itemId: i.id,
        url: i.url,
        text: [i.title, i.body, ...i.labels].join("\n"),
        at: i.updatedAt,
        kind: "snapshot",
        author: i.author,
      },
    ]),
  ]);
  const result = {
    throughSequence: s.sequence,
    afterSequence: s.publication.sequence,
    events,
    items,
    evidence,
    coverage: s.coverage,
  };
  return { ...result, bundleHash: hash(result) };
}
const sameWork = (a: string, b: string) =>
  a.replace(/\/(?:issues|pull)\//, "/work/") ===
  b.replace(/\/(?:issues|pull)\//, "/work/");
export function validatePlan(raw: unknown, s: State) {
  const plan = planSchema.parse(raw);
  const b = bundle(s);
  if (plan.bundleHash !== b.bundleHash || plan.throughSequence !== s.sequence)
    throw new Error("Stale editorial bundle; prepare and review again");
  for (const entry of plan.summaries) {
    for (const id of entry.itemIds)
      if (!s.items[id]) throw new Error("Unknown item");
    const ids = [
      ...entry.context.evidenceIds,
      ...entry.changed.evidenceIds,
      ...entry.why.evidenceIds,
    ];
    for (const id of ids) {
      const e = b.evidence[id];
      if (!e || !entry.itemIds.includes(e.itemId))
        throw new Error(`Invalid evidence reference ${id}`);
      if (!/^https:\/\/github\.com\//.test(e.url))
        throw new Error("Non-GitHub evidence");
    }
    if (
      !entry.changed.evidenceIds.some((id) => b.events.some((e) => e.id === id))
    )
      throw new Error("Changed claim must cite newly collected activity");
    if (entry.request) {
      const evidence = b.evidence[entry.request.evidenceId];
      if (
        !evidence ||
        !entry.itemIds.includes(evidence.itemId) ||
        !evidence.text.includes(entry.request.quote) ||
        !publicEvidenceText(evidence.kind, evidence.text).includes(
          entry.request.quote,
        )
      )
        throw new Error("Request quote must match source exactly");
      if (
        !/(?:please|can (?:you|someone)|could (?:you|someone)|need|request|help wanted|testing|testers|signature|logs|review requested)/i.test(
          entry.request.quote,
        )
      )
        throw new Error("Request needs explicit wording or label");
    }
    if (
      entry.audience === "discover" &&
      !isDiscoverSummary(entry, s.items, b.evidence)
    )
      throw new Error(
        "Discovery summaries must cite an opening, merge, or release; intermediate changes belong in Following",
      );
    if (entry.audience === "input" && !entry.request)
      throw new Error("Input queue summaries need a grounded explicit request");
    if (entry.itemIds.length > 1) {
      for (const id of entry.itemIds) {
        const item = s.items[id];
        if (
          !entry.itemIds.some(
            (other) =>
              other !== id &&
              (item.links.some((url) => sameWork(url, s.items[other].url)) ||
                s.items[other].links.some((url) => sameWork(url, item.url))),
          )
        )
          throw new Error("Grouped items require explicit cross-links");
      }
    }
  }
  return { plan, b };
}
function publicEvidenceText(kind: string, text: string) {
  return kind === "commit"
    ? text.replace(
        /^((?:Signed-off-by|Co-authored-by): [^\r\n<>]+) <[^\s<>]+@[^\s<>]+>\r?$/gim,
        "$1",
      )
    : text;
}

export function publicData(
  s: State,
  policy: Retention = defaultRetention,
  now = new Date().toISOString(),
) {
  const retainedFrom = new Date(
    Date.parse(now) - policy.liveActivityDays * 86400000,
  ).toISOString();
  return {
    version: 1,
    generatedAt: now,
    retainedFrom,
    retention: policy,
    throughSequence: s.sequence,
    coverage: s.coverage,
    items: Object.values(s.items).map(({ body, bodyHash, ...i }) => i),
    events: Object.values(s.events)
      .filter(
        (e) =>
          e.sequence > s.publication.sequence ||
          e.at >= retainedFrom ||
          e.observedAt >= retainedFrom,
      )
      .map(({ previous, ...e }) => ({
        ...e,
        text: publicEvidenceText(e.kind, e.text).slice(0, 1600),
      }))
      .sort((a, b) => b.sequence - a.sequence),
  };
}

export function selectedEvidence(plan: Plan, b: ReturnType<typeof bundle>) {
  const result: Record<string, any> = {};
  for (const s of plan.summaries) {
    const ids = [
      ...s.context.evidenceIds,
      ...s.changed.evidenceIds,
      ...s.why.evidenceIds,
      ...(s.request ? [s.request.evidenceId] : []),
    ];
    for (const id of ids) {
      const e = b.evidence[id];
      const quote = s.request?.evidenceId === id ? s.request.quote : undefined;
      const text = publicEvidenceText(e.kind, e.text);
      const start = quote ? Math.max(0, text.indexOf(quote) - 200) : 0;
      result[id] = {
        ...e,
        text: text.slice(start, start + Math.max(1600, quote?.length || 0)),
        excerpted: text.length > 1600,
      };
    }
  }
  return result;
}

export function validateAcknowledgment(
  staged: any,
  activity: any,
  latest: any,
  run: any,
  sha: string,
  s: State,
) {
  if (
    run.conclusion !== "success" ||
    run.status !== "completed" ||
    run.headSha !== sha ||
    run.workflowName !== "Deploy Pages"
  )
    throw new Error("Matching successful Pages workflow required");
  if (
    activity.throughSequence !== staged.throughSequence ||
    activity.generatedAt !== staged.at
  )
    throw new Error("Staging manifest does not match committed publication");
  if (
    !staged.factual &&
    (latest?.id !== staged.edition ||
      latest.throughSequence !== staged.throughSequence)
  )
    throw new Error("Staged edition does not match committed briefing");
  if (
    staged.throughSequence < s.publication.sequence ||
    staged.throughSequence > s.sequence
  )
    throw new Error("Invalid publication checkpoint range");
}
