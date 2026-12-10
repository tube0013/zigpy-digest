import { z } from "zod";
import { hash, type State } from "./state.js";
export const retentionSchema = z
  .object({
    rawEventDays: z.number().int().min(7).default(30),
    closedBodyDays: z.number().int().min(7).default(30),
    liveActivityDays: z.number().int().min(7).default(30),
  })
  .strict();
export const defaultRetention = retentionSchema.parse({});
export type Retention = z.infer<typeof retentionSchema>;
// Never delete identities, current metadata, checkpoints, pending evidence or editions.
export function compactState(
  s: State,
  policy: Retention = defaultRetention,
  now = new Date().toISOString(),
) {
  const before = JSON.stringify(s).length;
  const eventCutoff = Date.parse(now) - policy.rawEventDays * 86400000;
  const bodyCutoff = Date.parse(now) - policy.closedBodyDays * 86400000;
  const pending = new Set(
    Object.values(s.events)
      .filter((e) => e.sequence > s.publication.sequence)
      .map((e) => e.itemId),
  );
  const lastActivity = new Map<string, number>();
  for (const e of Object.values(s.events))
    lastActivity.set(
      e.itemId,
      Math.max(
        lastActivity.get(e.itemId) || 0,
        Date.parse(e.at),
        Date.parse(e.observedAt),
      ),
    );
  let events = 0,
    bodies = 0;
  for (const [id, e] of Object.entries(s.events))
    if (
      e.sequence <= s.publication.sequence &&
      Math.max(Date.parse(e.at), Date.parse(e.observedAt)) < eventCutoff
    ) {
      (s.seenEvents ??= {})[id] = e.sequence;
      const item = s.items[e.itemId];
      if (item) item.historyPrunedAt = now;
      delete s.events[id];
      events++;
    }
  for (const item of Object.values(s.items)) {
    const terminal =
      item.type === "release" ||
      item.status === "merged" ||
      item.status === "closed";
    const last = Math.max(
      Date.parse(item.updatedAt),
      Date.parse(item.createdAt),
      lastActivity.get(item.id) || 0,
    );
    if (terminal && !pending.has(item.id) && last < bodyCutoff && item.body) {
      item.bodyHash = hash(item.body);
      item.body = "";
      item.compactedAt = now;
      bodies++;
    }
  }
  const after = JSON.stringify(s).length;
  return {
    at: now,
    events,
    bodies,
    bytesBefore: before,
    bytesAfter: after,
    bytesSaved: before - after,
    seenIds: Object.keys(s.seenEvents || {}).length,
  };
}
