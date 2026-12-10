const { activity } = JSON.parse(
  document.getElementById("digest-data")!.textContent!,
);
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
  } catch {
    message("Could not save preferences. Export them before leaving.");
  }
}
const fields = ["search", "repo", "type", "status"];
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
function render() {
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
    const max = Math.max(0, ...events.map((e: any) => e.sequence));
    if (
      search &&
      ![i.title, i.repo, String(i.number), ...events.map((e: any) => e.text)]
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
        return (
          requests.has(i.id) ||
          i.labels.some((l: string) =>
            /^(help wanted|needs testing|needs information|needs logs|review requested)$/i.test(
              l,
            ),
          )
        );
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
    const max = Math.max(0, ...events.map((e: any) => e.sequence));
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
    const prior = activity.summaries?.[i.id];
    if (prior) {
      card.append(
        el(
          "p",
          `Last AI summary (${new Date(prior.generatedAt).toLocaleString()}): ${prior.summary.changed.text}`,
        ),
      );
    }
    const controls = el("div", undefined, "item-actions");
    const follow = el(
      "button",
      prefs.following.includes(i.id) ? "Following" : "Follow",
    ) as HTMLButtonElement;
    follow.setAttribute("aria-pressed", String(prefs.following.includes(i.id)));
    follow.onclick = () => {
      prefs.following = prefs.following.includes(i.id)
        ? prefs.following.filter((x) => x !== i.id)
        : [...prefs.following, i.id];
      save();
      render();
    };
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
          el(
            "span",
            ` · ${new Date(e.at).toLocaleString()} · ${e.author}${e.bot ? " · bot" : ""}`,
            "muted",
          ),
          el("p", e.text || "State change recorded by GitHub."),
        );
        list.append(li);
      }
      details.append(list);
      card.append(details);
    } else
      card.append(
        el("p", "Initial baseline · no recent activity collected.", "muted"),
      );
    root.append(card);
  }
  if (!rows.length)
    root.append(el("p", "No items match these filters.", "empty"));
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
  ]);
  save();
  message("Filters saved in this browser.");
};
document.getElementById("reset-filter")!.onclick = () => {
  for (const id of fields)
    (document.getElementById(id) as HTMLInputElement).value = "";
  view = "all";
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
