import { GitHub, mapLimit } from "./github.js";
import {
  snapshot,
  record,
  source,
  type State,
  type Item,
  stateDir,
} from "./state.js";
export type Repo = {
  name: string;
  enabled: boolean;
  label?: string;
  paths?: string[];
};
export type Config = {
  bootstrapDays: number;
  overlapMinutes: number;
  reconcileHours: number;
  repositories: Repo[];
};
const iso = (v: any, fallback: string) => v || fallback;
export const links = (text: string) => [
  ...new Set([
    ...(text.match(
      /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull|discussions)\/\d+/g,
    ) || []),
    ...Array.from(
      text.matchAll(/\b([\w.-]+\/[\w.-]+)#(\d+)\b/g),
      (m) => `https://github.com/${m[1]}/issues/${m[2]}`,
    ),
  ]),
];
export function normalize(repo: string, v: any, type: Item["type"]): Item {
  const body = v.body || "";
  return {
    id: String(v.node_id || v.id),
    repo,
    number: v.number || v.id,
    type,
    title: v.title || v.name || v.tag_name,
    url: v.html_url || v.url,
    status:
      type === "release"
        ? v.prerelease
          ? "prerelease"
          : "released"
        : v.merged_at
          ? "merged"
          : v.state || "open",
    createdAt:
      type === "release"
        ? v.published_at || v.created_at
        : v.created_at || v.published_at,
    updatedAt: v.updated_at || v.published_at || v.created_at,
    body,
    labels: (v.labels || [])
      .map((x: any) => (typeof x === "string" ? x : x.name))
      .sort(),
    author: v.user?.login || v.author?.login || v.actor?.login || "",
    bot: v.user?.type === "Bot" || /\[bot\]$/.test(v.user?.login || ""),
    links: links(body),
    ...(type === "pr" ? { head: v.head?.sha, draft: !!v.draft } : {}),
    ...(type === "release" ? { prerelease: !!v.prerelease } : {}),
  };
}
function child(
  s: State,
  repo: string,
  v: any,
  itemId: string,
  kind: string,
  now: string,
  since: string,
) {
  const at = iso(v.updated_at || v.submitted_at || v.created_at, now);
  if (at < since) return;
  record(
    s,
    {
      itemId,
      repo,
      kind,
      at,
      observedAt: now,
      url: v.html_url || v.url,
      text:
        (v.body || v.commit?.message || v.event || "") +
        (v.state ? "\nReview state: " + v.state : ""),
      author: v.user?.login || v.author?.login || v.actor?.login || "",
      bot: v.user?.type === "Bot",
      previous: v.state ? { reviewState: v.state } : undefined,
    },
    `${repo}:${kind}:${v.node_id || v.id || v.sha}`,
  );
}
export async function collectRepo(
  s: State,
  repo: Repo,
  cfg: Config,
  api: GitHub,
  now: string,
  dir = stateDir,
) {
  const name = repo.name;
  const root = `repos/${name}`;
  const since = (key: string) =>
    new Date(
      Date.parse(s.checkpoints[`${name}:${key}`] || now) -
        (s.checkpoints[`${name}:${key}`]
          ? cfg.overlapMinutes * 60000
          : cfg.bootstrapDays * 86400000),
    ).toISOString();
  const run = (
    key: string,
    fn: (draft: State, since: string, first: boolean) => Promise<void>,
  ) =>
    source(
      s,
      `${name}:${key}`,
      now,
      (d) => fn(d, since(key), !s.checkpoints[`${name}:${key}`]),
      dir,
    );
  let meta: any;
  await run("availability", async () => {
    meta = await api.call(root);
    if (meta.private) throw new Error("Refusing private source");
  });
  if (!meta || meta.private) return;
  const accepts = (v: any) =>
    !repo.label ||
    (v.labels || []).some((x: any) => (x.name || x) === repo.label);
  const ensure = async (d: State, number: number) => {
    const known = Object.values(d.items).find(
      (x) => x.repo === name && x.number === number && x.type !== "release",
    );
    if (known) return known;
    const v = await api.call(`${root}/issues/${number}`);
    if (!accepts(v)) return;
    const item = normalize(name, v, v.pull_request ? "pr" : "issue");
    d.items[item.id] = item;
    return item;
  };
  await run("issues", async (d, from, first) => {
    // Open inventory is reconciled every run, independent of child timestamps.
    const queries = first
      ? ["state=open", `state=closed&since=${from}`]
      : [`state=all&since=${from}`];
    for (const query of queries)
      for await (const rows of api.pages(
        `${root}/issues?${query}${repo.label ? "&labels=" + encodeURIComponent(repo.label) : ""}&sort=updated&direction=desc`,
      ))
        for (const v of rows) {
          const item = normalize(name, v, v.pull_request ? "pr" : "issue");
          const prev = d.items[item.id];
          if (item.type === "pr" && prev) {
            item.head = prev.head;
            item.draft = prev.draft;
            if (prev.status === "merged" && item.status === "closed")
              item.status = "merged";
          }
          snapshot(d, item, now, from, first);
        }
    if (
      !first &&
      Date.parse(now) -
        Date.parse(d.reconciled[`${name}:issues`] || "1970-01-01") >
        cfg.reconcileHours * 3600000
    ) {
      for await (const rows of api.pages(
        `${root}/issues?state=open${repo.label ? "&labels=" + encodeURIComponent(repo.label) : ""}`,
      ))
        for (const v of rows) {
          const item = normalize(name, v, v.pull_request ? "pr" : "issue");
          const prev = d.items[item.id];
          if (item.type === "pr" && prev) {
            item.head = prev.head;
            item.draft = prev.draft;
          }
          snapshot(d, item, now, from, false);
        }
      d.reconciled[`${name}:issues`] = now;
    }
  });
  await run("comments", async (d, from) => {
    for (const path of repo.label
      ? Object.values(d.items)
          .filter(
            (i) =>
              i.repo === name &&
              i.type !== "release" &&
              i.type !== "discussion",
          )
          .map((i) => `${root}/issues/${i.number}/comments?since=${from}`)
      : [`${root}/issues/comments?since=${from}&sort=updated&direction=asc`])
      for await (const rows of api.pages(path))
        for (const v of rows) {
          const num = Number(v.issue_url.split("/").pop());
          const item = await ensure(d, num);
          if (item) child(d, name, v, item.id, "comment", now, from);
        }
  });
  await run("inline-comments", async (d, from) => {
    for (const path of repo.label
      ? Object.values(d.items)
          .filter((i) => i.repo === name && i.type === "pr")
          .map((i) => `${root}/pulls/${i.number}/comments?since=${from}`)
      : [`${root}/pulls/comments?since=${from}&sort=updated&direction=asc`])
      for await (const rows of api.pages(path))
        for (const v of rows) {
          const item = await ensure(
            d,
            Number(v.pull_request_url.split("/").pop()),
          );
          if (item) child(d, name, v, item.id, "inline_review", now, from);
        }
  });
  await run("pulls", async (d, from, first) => {
    const candidates = new Map<number, any>();
    if (repo.label) {
      for (const i of Object.values(d.items).filter(
        (i) => i.repo === name && i.type === "pr",
      ))
        candidates.set(i.number, await api.call(`${root}/pulls/${i.number}`));
    } else {
      for await (const rows of api.pages(
        `${root}/pulls?state=open&sort=updated&direction=desc`,
      ))
        for (const v of rows) if (accepts(v)) candidates.set(v.number, v);
      for await (const rows of api.pages(
        `${root}/pulls?state=closed&sort=updated&direction=desc`,
        (rows) => rows.some((x) => x.updated_at < from),
      ))
        for (const v of rows)
          if (v.updated_at >= from && accepts(v)) candidates.set(v.number, v);
    }
    // Reviews have no repository-wide endpoint. Inspect all open PRs every run, including unchanged parents.
    const fetched = await mapLimit(
      [...candidates.entries()],
      4,
      async ([number, v]) => {
        const item = normalize(name, v, "pr");
        const reviews: any[] = [];
        const commits: any[] = [];
        for await (const rows of api.pages(`${root}/pulls/${number}/reviews`))
          reviews.push(...rows);
        if (d.items[item.id]?.head !== item.head)
          for await (const rows of api.pages(`${root}/pulls/${number}/commits`))
            commits.push(...rows);
        return { item, reviews, commits };
      },
    );
    for (const { item, reviews, commits } of fetched) {
      snapshot(d, item, now, from, first);
      for (const review of reviews)
        if (review.submitted_at)
          child(d, name, review, item.id, "review", now, from);
      for (const commit of commits) {
        const stamp =
          commit.commit?.committer?.date || commit.commit?.author?.date;
        child(
          d,
          name,
          { ...commit, created_at: stamp },
          item.id,
          "commit",
          now,
          from,
        );
      }
    }
  });
  await run("events", async (d, from) => {
    for (const path of repo.label
      ? Object.values(d.items)
          .filter(
            (i) => i.repo === name && (i.type === "issue" || i.type === "pr"),
          )
          .map((i) => `${root}/issues/${i.number}/events`)
      : [`${root}/issues/events`])
      for await (const rows of api.pages(
        path,
        (rows) => !repo.label && rows.some((x) => x.created_at < from),
      ))
        for (const v of rows) {
          if (v.created_at < from) continue;
          const number =
            v.issue?.number || Number(path.match(/issues\/(\d+)\/events/)?.[1]);
          if (!number) continue;
          const item = await ensure(d, number);
          if (item)
            child(
              d,
              name,
              {
                ...v,
                html_url: `${item.url}#event-${v.id}`,
                body: JSON.stringify({
                  event: v.event,
                  label: v.label?.name,
                  assignee: v.assignee?.login,
                  commit_id: v.commit_id,
                }),
              },
              item.id,
              v.event,
              now,
              from,
            );
        }
  });
  await run("releases", async (d, from, first) => {
    if (repo.label) {
      d.coverage[`${name}:release-scope`] = {
        at: now,
        ok: true,
        detail: "Release collection disabled for label-scoped repository",
      };
      return;
    }
    for await (const rows of api.pages(`${root}/releases`))
      for (const v of rows) {
        if (
          v.draft ||
          (!(String(v.node_id || v.id) in d.items) &&
            (v.published_at || v.created_at) < from)
        )
          continue;
        const item = normalize(name, v, "release");
        snapshot(d, item, now, from, first);
      }
  });
  if (repo.label) {
    await run("discussions", async (d) => {
      d.coverage[`${name}:discussion-scope`] = {
        at: now,
        ok: true,
        detail: "Disabled for optional path/label-scoped source",
      };
    });
    return;
  }
  if (!meta.has_discussions) {
    s.coverage[`${name}:discussions`] = {
      at: now,
      ok: true,
      detail: "Discussions disabled upstream",
    };
    return;
  }
  await run("discussions", async (d, from, first) => {
    await discussions(d, name, api, now, from, first, cfg);
  });
}
const gqlPage = async (api: GitHub, query: string, vars: Record<string, any>) =>
  api.graphql(query, vars);
async function discussions(
  d: State,
  name: string,
  api: GitHub,
  now: string,
  from: string,
  first: boolean,
  cfg: Config,
) {
  const [owner, repo] = name.split("/");
  const full =
    first ||
    Date.parse(now) -
      Date.parse(d.reconciled[`${name}:discussions`] || "1970-01-01") >
      cfg.reconcileHours * 3600000;
  const childFrom = full
    ? new Date(
        Math.min(
          Date.parse(from),
          Date.parse(
            d.reconciled[`${name}:discussions`] ||
              new Date(
                Date.parse(now) - cfg.bootstrapDays * 86400000,
              ).toISOString(),
          ) -
            cfg.overlapMinutes * 60000,
        ),
      ).toISOString()
    : from;
  let cursor: string | undefined;
  do {
    const data = await gqlPage(
      api,
      `query($owner:String!,$repo:String!,$cursor:String){repository(owner:$owner,name:$repo){discussions(first:50,after:$cursor,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{id number title body url createdAt updatedAt closed answer{id url} author{login}} pageInfo{hasNextPage endCursor}}}}`,
      { owner, repo, ...(cursor ? { cursor } : {}) },
    );
    const page = data.repository.discussions;
    for (const v of page.nodes) {
      if (!full && v.updatedAt < from) continue;
      const item: Item = {
        id: v.id,
        repo: name,
        number: v.number,
        type: "discussion",
        title: v.title,
        url: v.url,
        status: v.closed ? "closed" : v.answer ? "answered" : "open",
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
        body: v.body,
        labels: [],
        author: v.author?.login || "",
        bot: false,
        answer: v.answer?.id || null,
        links: links(v.body),
      };
      snapshot(d, item, now, from, first);
      let cc: string | undefined;
      do {
        const r = await api.graphql(
          `query($id:ID!,$cursor:String){node(id:$id){... on Discussion{comments(first:100,after:$cursor){nodes{id body url createdAt updatedAt author{login} replies(first:100){nodes{id body url createdAt updatedAt author{login}} pageInfo{hasNextPage endCursor}}} pageInfo{hasNextPage endCursor}}}}}`,
          { id: v.id, ...(cc ? { cursor: cc } : {}) },
        );
        const comments = r.node.comments;
        for (const c of comments.nodes) {
          child(
            d,
            name,
            {
              ...c,
              node_id: c.id,
              html_url: c.url,
              updated_at: c.updatedAt,
              created_at: c.createdAt,
            },
            item.id,
            "discussion_comment",
            now,
            childFrom,
          );
          for (const reply of c.replies.nodes)
            child(
              d,
              name,
              {
                ...reply,
                node_id: reply.id,
                html_url: reply.url,
                updated_at: reply.updatedAt,
                created_at: reply.createdAt,
              },
              item.id,
              "discussion_reply",
              now,
              childFrom,
            );
          let rc: string | undefined = c.replies.pageInfo.hasNextPage
            ? c.replies.pageInfo.endCursor
            : undefined;
          while (rc) {
            const rr = await api.graphql(
              `query($id:ID!,$cursor:String){node(id:$id){... on DiscussionComment{replies(first:100,after:$cursor){nodes{id body url createdAt updatedAt author{login}} pageInfo{hasNextPage endCursor}}}}}`,
              { id: c.id, ...(rc ? { cursor: rc } : {}) },
            );
            const replies = rr.node.replies;
            for (const reply of replies.nodes)
              child(
                d,
                name,
                {
                  ...reply,
                  node_id: reply.id,
                  html_url: reply.url,
                  updated_at: reply.updatedAt,
                  created_at: reply.createdAt,
                },
                item.id,
                "discussion_reply",
                now,
                childFrom,
              );
            rc = replies.pageInfo.hasNextPage
              ? replies.pageInfo.endCursor
              : undefined;
          }
        }
        cc = comments.pageInfo.hasNextPage
          ? comments.pageInfo.endCursor
          : undefined;
      } while (cc);
    }
    cursor =
      page.pageInfo.hasNextPage &&
      (full || page.nodes.every((x: any) => x.updatedAt >= from))
        ? page.pageInfo.endCursor
        : undefined;
  } while (cursor);
  if (full) d.reconciled[`${name}:discussions`] = now;
}
