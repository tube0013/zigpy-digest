type Authored = { author?: string };
type Evidence = Authored & { kind?: string; itemId?: string };

export const githubProfile = (username: string) =>
  `https://github.com/${encodeURIComponent(username)}`;

/** An item's opener is not necessarily the author of its comments or reviews. */
export function sourceAuthor(
  id: string,
  evidence: Record<string, Evidence>,
  events: Record<string, Authored>,
  items: Record<string, Authored>,
): string {
  const source = evidence[id];
  return (
    source?.author ||
    events[id]?.author ||
    (source?.kind === "snapshot" && source.itemId
      ? items[source.itemId]?.author
      : "") ||
    ""
  );
}

export function sourceLabel(number: number, author: string): string {
  return `[${number}]${author ? ` @${author}` : ""}`;
}
