import { isDiscoverSummary } from "../../lib/discovery";
import { sourceAuthor } from "../../lib/attribution";
import activity from "../../data/activity.json";
import { briefingLabel } from "../../lib/briefing";
import { readFileSync, readdirSync } from "node:fs";
const escape = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function GET() {
  const events = Object.fromEntries(activity.events.map((e) => [e.id, e]));
  const editions = readdirSync("data/editions")
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse()
    .slice(0, 100)
    .map((f) => JSON.parse(readFileSync(`data/editions/${f}`, "utf8")))
    .map((e) => ({
      ...e,
      summaries: e.summaries.filter((s: any) =>
        isDiscoverSummary(s, e.items || {}, e.evidence),
      ),
    }))
    .filter((e) => e.summaries.length > 0);
  const origin = "https://tube0013.github.io/zigpy-digest";
  const entries = editions
    .map(
      (e) =>
        `<entry><id>${origin}/archive/${e.id}/</id><title>Zigpy Digest · ${escape(briefingLabel(e.generatedAt))}</title><updated>${e.generatedAt}</updated><link href="${origin}/archive/${e.id}/"/><summary>${escape(e.summaries.map((s: any) => s.context.text).join(" "))}</summary><content type="text">${escape(
          e.summaries
            .map((s: any) =>
              [
                ...s.itemIds
                  .map((id: string) =>
                    e.items?.[id]?.author
                      ? `Author: @${e.items[id].author}`
                      : "",
                  )
                  .filter(Boolean),
                s.context.text,
                s.changed.text,
                s.why.text,
                ...[
                  ...s.context.evidenceIds,
                  ...s.changed.evidenceIds,
                  ...s.why.evidenceIds,
                ].map((id) => {
                  const author = sourceAuthor(
                    id,
                    e.evidence,
                    events,
                    e.items || {},
                  );
                  return `${author ? `@${author} · ` : ""}${e.evidence[id].url}`;
                }),
              ].join("\n"),
            )
            .join("\n\n"),
        )}</content></entry>`,
    )
    .join("");
  return new Response(
    `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>${origin}/</id><title>Zigpy Digest</title><updated>${editions[0]?.generatedAt || "2026-12-10T00:00:00.000Z"}</updated><author><name>Zigpy Digest</name></author><link href="${origin}/feed.xml" rel="self"/><link href="${origin}/"/>${entries}</feed>`,
    { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } },
  );
}
