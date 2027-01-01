import {
  githubProfile,
  sourceAuthor,
  sourceLabel,
} from "../../lib/attribution";
import {
  discoveryEntries,
  inputRequestLabels,
  unreadSummaries,
  itemReadSequence,
  discoveryLabels,
  type DiscoveryKind,
} from "../../lib/discovery";
const { activity } = JSON.parse(
  document.getElementById("digest-data")!.textContent!,
);
const sourceEvents = Object.fromEntries(
  activity.events.map((e: any) => [e.id, e]),
);
const sourceItems = Object.fromEntries(
  activity.items.map((i: any) => [i.id, i]),
);
function citation(id: string, evidence: any, number: number) {
  return link(
    sourceLabel(number, sourceAuthor(id, evidence, sourceEvents, sourceItems)),
    evidence[id].url,
  );
}
function authorLine(author: string) {
  const p = el("p", "Author ", "muted");
  p.append(link(`@${author}`, githubProfile(author)));
  return p;
}
const key = "zigpy-digest-preferences-v1";
type Prefs = {
  version: 1;
  following: string[];
  read: Record<string, number>;
  filters: Record<string, string>;
};
let prefs: Prefs = { version: 1, following: [], read: {}, filters: {} };
const message = (v: string) => {
  document.getElementById("storage-status")!.textContent = v;
};
function validate(v: any): v is Prefs {
  return (
    v?.version === 1 &&
    Array.isArray(v.following) &&
    v.following.length < 100000 &&
    v.following.every((x: any) => typeof x === "string") &&
    v.read &&
    typeof v.read === "object" &&
    Object.values(v.read).every(
      (x) => typeof x === "number" && Number.isFinite(x),
    ) &&
    v.filters &&
    typeof v.filters === "object" &&
    Object.values(v.filters).every((x) => typeof x === "string")
  );
}
try {
  const raw = localStorage.getItem(key);
  if (raw) {
    const v = JSON.parse(raw);
    if (validate(v)) prefs = v;
  }
} catch {
  message(
    "Browser storage is unavailable; preferences last only for this visit.",
  );
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
    return true;
  } catch {
    message("Could not save preferences. Export them before leaving.");
    return false;
  }
}
const fields = ["search", "repo", "type", "status"];
let experience = prefs.filters.experience || "discover";
let view = prefs.filters.view || "all",
  limit = 60;
for (const id of fields)
  (document.getElementById(id) as HTMLInputElement).value =
    prefs.filters[id] || "";
function el(tag: string, text?: string, cls?: string) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function link(text: string, url: string) {
  const n = el("a", text) as HTMLAnchorElement;
  n.href = url;
  return n;
}
const requests = new Map<string, any>();
for (const [id, v] of Object.entries(activity.summaries || {}) as [
  string,
  any,
][]) {
  if (v.summary.request)
    requests.set(id, {
      ...v.summary.request,
      evidence: v.evidence,
      at: v.generatedAt,
      throughSequence: v.throughSequence,
    });
}
function toggleFollow(id: string) {
  prefs.following = prefs.following.includes(id)
    ? prefs.following.filter((x) => x !== id)
    : [...prefs.following, id];
  save();
  render();
}
function followButton(id: string) {
  const b = el(
    "button",
    prefs.following.includes(id) ? "Following" : "Follow",
  ) as HTMLButtonElement;
  b.setAttribute("aria-pressed", String(prefs.following.includes(id)));
  b.onclick = () => toggleFollow(id);
  return b;
}
function renderDiscover() {
  const root = document.getElementById("discover-results")!;
  root.replaceChildren();
  const entries = discoveryEntries(activity);
  const kinds: DiscoveryKind[] = [
    "pr-new",
    "pr-merged",
    "release",
    "issue",
    "device",
  ];
  if (!entries.length)
    root.append(
      el(
        "p",
        "No new work, merges or releases collected in the last 24 hours. Use All activity to explore older work.",
        "empty",
      ),
    );
  for (const kind of kinds) {
    const rows = entries.filter((r) => r.kind === kind);
    if (!rows.length) continue;
    const group = el(
      kind === "device" ? "details" : "div",
      undefined,
      "discovery-group",
    );
    group.append(
      el(
        kind === "device" ? "summary" : "h3",
        `${discoveryLabels[kind]} · ${rows.length}`,
      ),
    );
    if (kind === "device")
      rows.sort(
        (a, b) =>
          a.item.repo.localeCompare(b.item.repo) ||
          b.event.at.localeCompare(a.event.at),
      );
    let lastRepo = "";
    for (const { item, event } of rows) {
      if (kind === "device" && lastRepo !== item.repo) {
        group.append(el("h4", item.repo));
        lastRepo = item.repo;
      }
      const card = el("article", undefined, "discovery-card");
      const body = el("div");
      body.append(
        el(
          "p",
          `${item.repo} #${item.number} · ${item.status}${item.draft ? " · draft" : ""}`,
          "eyebrow",
        ),
      );
      const h = el("h3");
      h.append(link(item.title, item.url));
      body.append(h);
      if (item.author) body.append(authorLine(item.author));
      const prior = activity.summaries?.[item.id];
      if (prior) {
        const p = el("p", prior.summary.context.text + " ");
        for (const [n, id] of prior.summary.context.evidenceIds.entries())
          p.append(
            citation(id, prior.evidence, n + 1),
            document.createTextNode(" "),
          );
        body.append(p);
      }
      const meta = el(
        "p",
        `${new Date(event.at).toLocaleString()} · `,
        "muted",
      );
      meta.append(
        link(
          kind === "pr-merged"
            ? "Merge evidence"
            : kind === "pr-new"
              ? "Opened"
              : kind === "release"
                ? "Release"
                : "Issue report",
          event.url,
        ),
      );
      body.append(meta);
      card.append(body, followButton(item.id));
      group.append(card);
    }
    root.append(group);
  }
}
function render() {
  document
    .querySelectorAll<HTMLButtonElement>("[data-experience]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.experience === experience),
      ),
    );
  document.getElementById("briefing")!.hidden = experience !== "discover";
  document.getElementById("activity")!.hidden = experience === "discover";
  document.getElementById("following-count")!.textContent = String(
    prefs.following.length,
  );
  document.getElementById("activity-views")!.hidden = experience !== "all";
  document.getElementById("activity-heading")!.textContent =
    experience === "following"
      ? "Following"
      : experience === "input"
        ? "Input requested"
        : "Activity explorer";
  if (experience === "discover") {
    renderDiscover();
    return;
  }
  if (experience === "following") view = "following";
  if (experience === "input") view = "input";
  const values = Object.fromEntries(
    fields.map((id) => [
      id,
      (document.getElementById(id) as HTMLInputElement).value,
    ]),
  );
  const search = values.search.toLowerCase();
  const eventsByItem = new Map<string, any[]>();
  for (const e of activity.events) {
    const a = eventsByItem.get(e.itemId) || [];
    a.push(e);
    eventsByItem.set(e.itemId, a);
  }
  for (const events of eventsByItem.values())
    events.sort(
      (a: any, b: any) => b.at.localeCompare(a.at) || b.sequence - a.sequence,
    );
  let rows = activity.items.map((i: any) => ({
    i,
    events: eventsByItem.get(i.id) || [],
  }));
  rows = rows.filter(({ i, events }: any) => {
    if (
      (values.repo && i.repo !== values.repo) ||
      (values.type && i.type !== values.type) ||
      (values.status && i.status !== values.status)
    )
      return false;
    const max = itemReadSequence(events, activity.summaries?.[i.id]);
    if (
      search &&
      ![
        i.title,
        i.repo,
        i.author,
        String(i.number),
        ...events.flatMap((e: any) => [e.text, e.author]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search)
    )
      return false;
    switch (view) {
      case "24h":
        return events.some(
          (e: any) => Date.parse(e.at) > Date.now() - 86400000,
        );
      case "new":
        return events.some((e: any) => e.kind === "new");
      case "active":
        return events.some(
          (e: any) => e.kind !== "new" && e.kind !== "release",
        );
      case "input":
        return requests.has(i.id) || inputRequestLabels(i).length > 0;
      case "merged":
        return i.type === "pr" && i.status === "merged";
      case "release":
        return i.type === "release";
      case "following":
        return prefs.following.includes(i.id);
      case "unread":
        return max > (prefs.read[i.id] || 0);
      case "baseline":
        return i.status === "open";
      default:
        return events.length > 0;
    }
  });
  rows.sort(
    (a: any, b: any) =>
      Math.max(
        Date.parse(b.i.updatedAt),
        ...b.events.map((e: any) => Date.parse(e.at)),
      ) -
        Math.max(
          Date.parse(a.i.updatedAt),
          ...a.events.map((e: any) => Date.parse(e.at)),
        ) || b.i.updatedAt.localeCompare(a.i.updatedAt),
  );
  const root = document.getElementById("results")!;
  root.replaceChildren();
  document.getElementById("count")!.textContent = `${rows.length} items`;
  document
    .querySelectorAll<HTMLButtonElement>("[data-view]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.view === view)),
    );
  for (const row of rows.slice(0, limit)) {
    const { i } = row;
    const events =
      view === "24h"
        ? row.events.filter(
            (e: any) => Date.parse(e.at) > Date.now() - 86400000,
          )
        : row.events;
    const max = itemReadSequence(events, activity.summaries?.[i.id]);
    const card = el("article", undefined, "activity-card");
    const top = el("div", undefined, "item-top");
    top.append(
      el("span", `${i.repo} #${i.number}`, "eyebrow"),
      el(
        "span",
        `${i.type} · ${i.status}${i.draft ? " · draft" : ""}`,
        "badge",
      ),
    );
    card.append(top);
    const h = el("h3");
    h.append(link(i.title, i.url));
    card.append(h);
    if (i.author) card.append(authorLine(i.author));
    const sub = el(
      "p",
      `Updated ${new Date(i.updatedAt).toLocaleString()} · ${max > (prefs.read[i.id] || 0) ? "Unread activity" : "Read / baseline"}`,
      "muted",
    );
    card.append(sub);
    if (i.links.length) {
      const related = el("p");
      const relatedDetails = el("details");
      relatedDetails.append(
        el("summary", `Related in source (${i.links.length})`),
      );
      for (const url of i.links)
        related.append(
          link(url.replace("https://github.com/", ""), url),
          document.createTextNode(" "),
        );
      relatedDetails.append(related);
      card.append(relatedDetails);
    }
    const request = requests.get(i.id);
    if (request) {
      const newer = events.some(
        (e: any) => e.sequence > request.throughSequence,
      );
      const r = el(
        "p",
        `Explicit request recorded ${new Date(request.at).toLocaleString()}: ${request.text}${newer ? " — activity since this summary; check current discussion." : ""}`,
        "request",
      );
      r.append(
        document.createTextNode(" "),
        link("Evidence", request.evidence[request.evidenceId].url),
      );
      card.append(r);
    }
    if (!request && inputRequestLabels(i).length) {
      const p = el(
        "p",
        "Request label: " + inputRequestLabels(i).join(", ") + " ",
        "request",
      );
      p.append(link("Source label", i.url));
      card.append(p);
    }
    const prior = activity.summaries?.[i.id];
    if (prior && experience === "following") {
      const history = activity.summaryHistory?.[i.id] || [prior];
      const updates = unreadSummaries(history, prefs.read[i.id] || 0);
      card.append(
        el(
          "p",
          updates.some((u: any) => u.throughSequence > (prefs.read[i.id] || 0))
            ? "Changes since you last read"
            : "Latest change summary",
          "eyebrow",
        ),
      );
      const older = el("details");
      older.append(
        el(
          "summary",
          `Earlier unread summaries (${Math.max(0, updates.length - 3)})`,
        ),
      );
      updates.forEach((update: any, n: number) => {
        const block = el("div", undefined, "following-update");
        block.append(
          el("p", new Date(update.generatedAt).toLocaleString(), "muted"),
        );
        for (const name of ["changed", "why"]) {
          const claim = update.summary[name];
          const p = el("p", claim.text + " ");
          for (const [num, id] of claim.evidenceIds.entries())
            p.append(
              citation(id, update.evidence, num + 1),
              document.createTextNode(" "),
            );
          block.append(p);
        }
        if (n < 3) card.append(block);
        else older.append(block);
      });
      if (updates.length > 3) card.append(older);
      if (events.some((e: any) => e.sequence > prior.throughSequence))
        card.append(
          el(
            "p",
            "There is newer collected activity after this summary.",
            "muted",
          ),
        );
    }
    const controls = el("div", undefined, "item-actions");
    const follow = followButton(i.id);
    const read = el(
      "button",
      max > (prefs.read[i.id] || 0) ? "Mark read" : "Mark unread",
    );
    read.onclick = () => {
      if (max > (prefs.read[i.id] || 0)) prefs.read[i.id] = max;
      else prefs.read[i.id] = -1;
      save();
      render();
    };
    controls.append(follow, read);
    card.append(controls);
    if (events.length) {
      const details = el("details");
      const sum = el(
        "summary",
        `${events.length} collected changes · latest ${new Date(events[0].at).toLocaleString()}`,
      );
      details.append(sum);
      const list = el("ol", undefined, "event-list");
      for (const e of events) {
        const li = el("li");
        li.append(
          link(e.kind.replaceAll("_", " "), e.url),
          el("span", ` · ${new Date(e.at).toLocaleString()}`, "muted"),
        );
        if (e.author)
          li.append(
            document.createTextNode(" · by "),
            link(`@${e.author}`, githubProfile(e.author)),
          );
        if (e.bot) li.append(document.createTextNode(" · bot"));
        li.append(el("p", e.text || "State change recorded by GitHub."));
        list.append(li);
      }
      details.append(list);
      card.append(details);
    } else
      card.append(
        el(
          "p",
          i.historyPrunedAt || i.compactedAt
            ? "Older raw activity has been pruned. Published summaries remain in the briefing archive."
            : "Initial baseline · no recent activity collected.",
          "muted",
        ),
      );
    root.append(card);
  }
  if (!rows.length)
    root.append(
      el(
        "p",
        experience === "following" && prefs.following.length === 0
          ? "Nothing followed in this browser yet. Choose Follow on Discover or All activity."
          : "No items match these filters.",
        "empty",
      ),
    );
  (document.getElementById("more") as HTMLButtonElement).hidden =
    rows.length <= limit;
}
for (const id of fields)
  document.getElementById(id)!.addEventListener("input", () => {
    limit = 60;
    render();
  });
document
  .getElementById("filters")!
  .addEventListener("submit", (e) => e.preventDefault());
document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(
  (b) =>
    (b.onclick = () => {
      view = b.dataset.view!;
      limit = 60;
      render();
    }),
);
document.getElementById("more")!.onclick = () => {
  limit += 60;
  render();
};
document.getElementById("save-filter")!.onclick = () => {
  prefs.filters = Object.fromEntries([
    ...fields.map((id) => [
      id,
      (document.getElementById(id) as HTMLInputElement).value,
    ]),
    ["view", view],
    ["experience", experience],
  ]);
  save();
  message("Filters saved in this browser.");
};
document.getElementById("reset-filter")!.onclick = () => {
  for (const id of fields)
    (document.getElementById(id) as HTMLInputElement).value = "";
  view =
    experience === "following"
      ? "following"
      : experience === "input"
        ? "input"
        : "all";
  limit = 60;
  render();
};
document.getElementById("export")!.onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(prefs, null, 2)], { type: "application/json" }),
  );
  const a = link("Preferences", url);
  a.download = "zigpy-digest-preferences.json";
  a.click();
  URL.revokeObjectURL(url);
};
document.getElementById("import")!.addEventListener("change", async (e) => {
  try {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file || file.size > 5e6) throw new Error("File missing or too large");
    const v = JSON.parse(await file.text());
    if (!validate(v)) throw new Error("Invalid preferences");
    prefs = v;
    save();
    for (const id of fields)
      (document.getElementById(id) as HTMLInputElement).value =
        prefs.filters[id] || "";
    view = prefs.filters.view || "all";
    experience = prefs.filters.experience || "discover";
    render();
    message("Preferences imported.");
  } catch {
    message("Import failed: select a valid Zigpy Digest preference export.");
  }
});
if (
  Date.now() - Date.parse(activity.generatedAt) > 43200000 ||
  (document.getElementById("last-success")?.getAttribute("datetime") &&
    Date.now() -
      Date.parse(
        document.getElementById("last-success")!.getAttribute("datetime")!,
      ) >
      43200000)
)
  document.getElementById("stale")!.hidden = false;
render();

document.querySelectorAll<HTMLButtonElement>("[data-experience]").forEach(
  (b) =>
    (b.onclick = () => {
      experience = b.dataset.experience!;
      view =
        experience === "following"
          ? "following"
          : experience === "input"
            ? "input"
            : "all";
      limit = 60;
      render();
    }),
);

for (const [hash, mode] of [
  ["#activity", "all"],
  ["#briefing", "discover"],
])
  document
    .querySelectorAll<HTMLAnchorElement>(`nav a[href$="${hash}"]`)
    .forEach((a) =>
      a.addEventListener("click", () => {
        experience = mode;
        view = "all";
        render();
      }),
    );

document.getElementById("mark-all-read")!.onclick = () => {
  for (const item of activity.items)
    prefs.read[item.id] = Math.max(
      prefs.read[item.id] || 0,
      activity.throughSequence,
    );
  const saved = save();
  render();
  document.getElementById("read-status")!.textContent = saved
    ? "All collected items marked read in this browser."
    : "All collected items marked read for this visit; browser storage could not be saved.";
};
