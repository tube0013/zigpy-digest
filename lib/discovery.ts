import type { Item, Event } from "./state.js";
export type DiscoveryKind =
  "pr-new" | "pr-merged" | "release" | "issue" | "device";
type Work = Omit<Item, "body">;
type Observation = Pick<
  Event,
  "id" | "itemId" | "kind" | "at" | "sequence" | "url"
>;
export function discoveryKind(
  item: Pick<Item, "type" | "title" | "labels" | "bot">,
  event: Pick<Event, "kind">,
): DiscoveryKind | undefined {
  const dependency =
    item.labels.some((l) => /^(dependencies|dependency update)$/i.test(l)) ||
    (item.bot && /^(bump|chore\(deps\))/i.test(item.title));
  if (dependency) return;
  if (item.type === "pr")
    return event.kind === "new"
      ? "pr-new"
      : event.kind === "merged"
        ? "pr-merged"
        : undefined;
  if (
    item.type === "release" &&
    ["release", "released", "prerelease"].includes(event.kind)
  )
    return "release";
  if (item.type === "issue" && event.kind === "new")
    return /device.support.request|new device|device support/i.test(
      [item.title, ...item.labels].join(" "),
    )
      ? "device"
      : "issue";
}
export function discoveryEntries(
  data: { items: Work[]; events: Observation[] },
  now = Date.now(),
  hours = 24,
) {
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const entries = new Map<
    string,
    { item: Work; event: Observation; kind: DiscoveryKind }
  >();
  for (const event of data.events) {
    if (Date.parse(event.at) < now - hours * 3600000) continue;
    const item = byId.get(event.itemId);
    if (!item) continue;
    const kind = discoveryKind(item, event);
    if (!kind) continue;
    const key = `${item.id}:${kind}`;
    const prior = entries.get(key);
    if (!prior || event.at > prior.event.at)
      entries.set(key, { item, event, kind });
  }
  return [...entries.values()].sort((a, b) =>
    b.event.at.localeCompare(a.event.at),
  );
}
export function isDiscoverSummary(
  entry: any,
  items: Record<string, any>,
  evidence: Record<string, any>,
) {
  if (entry.audience && entry.audience !== "discover") return false;
  return entry.changed.evidenceIds.some((id: string) => {
    const e = evidence[id],
      i = e && items[e.itemId];
    return i && discoveryKind(i, e) !== undefined;
  });
}
export const discoveryLabels: Record<DiscoveryKind, string> = {
  "pr-new": "New pull requests",
  "pr-merged": "Merged pull requests",
  release: "Releases",
  issue: "New issues",
  device: "Device support requests",
};

export function inputRequestLabels(item: Pick<Item, "labels">) {
  return item.labels.filter((label) =>
    /^(?:help[ _-]wanted|needs?[ _:-](?:testing|logs|information|more[ _-]information|device[ _-]signature)|review[ _-]requested)$/i.test(
      label,
    ),
  );
}

export function summaryHistory(editions: any[], now = Date.now(), days = 30) {
  const index: Record<string, any[]> = {};
  for (const e of editions) {
    if (Date.parse(e.generatedAt) < now - days * 86400000) continue;
    for (const summary of e.summaries) {
      const refs = [
        ...summary.context.evidenceIds,
        ...summary.changed.evidenceIds,
        ...summary.why.evidenceIds,
        ...(summary.request ? [summary.request.evidenceId] : []),
      ];
      const record = {
        summary,
        evidence: Object.fromEntries(refs.map((id) => [id, e.evidence[id]])),
        generatedAt: e.generatedAt,
        throughSequence: e.throughSequence,
        editionId: e.id,
      };
      for (const id of summary.itemIds) (index[id] ??= []).push(record);
    }
  }
  for (const rows of Object.values(index))
    rows.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  return index;
}
export function unreadSummaries(rows: any[], readSequence: number) {
  const unread = rows.filter((row) => row.throughSequence > readSequence);
  return unread.length ? unread : rows.slice(0, 1);
}

export function itemReadSequence(
  events: { sequence: number }[],
  summary?: { throughSequence: number },
) {
  return Math.max(
    0,
    summary?.throughSequence || 0,
    ...events.map((e) => e.sequence),
  );
}
