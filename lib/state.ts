import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  openSync,
  fsyncSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { resolve } from "node:path";
export const stateDir = resolve(
  process.env.ZIGPY_DIGEST_STATE || ".local/state",
);
export const hash = (v: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(v) ?? "undefined")
    .digest("hex");
export type Item = {
  id: string;
  repo: string;
  number: number;
  type: "issue" | "pr" | "discussion" | "release";
  title: string;
  url: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  body: string;
  bodyHash?: string;
  compactedAt?: string;
  historyPrunedAt?: string;
  labels: string[];
  author: string;
  bot: boolean;
  head?: string;
  draft?: boolean;
  answer?: string | null;
  prerelease?: boolean;
  links: string[];
};
export type Event = {
  id: string;
  itemId: string;
  repo: string;
  kind: string;
  at: string;
  observedAt: string;
  url: string;
  text: string;
  author: string;
  bot: boolean;
  hash: string;
  sequence: number;
  previous?: unknown;
};
export type Coverage = { at: string; ok: boolean; detail: string };
export type State = {
  version: 1;
  items: Record<string, Item>;
  events: Record<string, Event>;
  seenEvents?: Record<string, number>;
  checkpoints: Record<string, string>;
  coverage: Record<string, Coverage>;
  reconciled: Record<string, string>;
  sequence: number;
  publication: { sequence: number; edition?: string; commit?: string };
};
export const emptyState = (): State => ({
  version: 1,
  items: {},
  events: {},
  checkpoints: {},
  coverage: {},
  reconciled: {},
  sequence: 0,
  publication: { sequence: 0 },
});
export function readState(dir = stateDir): State {
  try {
    return JSON.parse(readFileSync(resolve(dir, "state.json"), "utf8"));
  } catch (e: any) {
    if (e.code === "ENOENT") return emptyState();
    throw e;
  }
}
export function atomic(path: string, value: unknown) {
  mkdirSync(resolve(path, ".."), { recursive: true });
  const tmp = path + ".tmp";
  const fd = openSync(tmp, "w", 0o600);
  try {
    writeFileSync(fd, JSON.stringify(value, null, 2) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}
export function saveState(s: State, dir = stateDir) {
  atomic(resolve(dir, "state.json"), s);
}
export function lock(dir = stateDir) {
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, "publisher.lock");
  try {
    const fd = openSync(path, "wx", 0o600);
    writeFileSync(
      fd,
      JSON.stringify({ pid: process.pid, at: new Date().toISOString() }),
    );
    closeSync(fd);
  } catch {
    throw new Error(
      `Publisher locked: ${path}. Check owning process before removing stale lock.`,
    );
  }
  return () => unlinkSync(path);
}
export function record(
  s: State,
  e: Omit<Event, "id" | "hash" | "sequence">,
  identity: string,
) {
  const digest = hash({ kind: e.kind, text: e.text, at: e.at, url: e.url });
  const id = hash([identity, digest]);
  if (s.events[id] || s.seenEvents?.[id] !== undefined) return;
  s.events[id] = { ...e, id, hash: digest, sequence: ++s.sequence };
}
export function snapshot(
  s: State,
  item: Item,
  now: string,
  since: string,
  baseline: boolean,
) {
  const prev = s.items[item.id];
  if (prev?.historyPrunedAt) item.historyPrunedAt = prev.historyPrunedAt;
  s.items[item.id] = item;
  if (!prev) {
    if (item.createdAt >= since)
      record(
        s,
        {
          itemId: item.id,
          repo: item.repo,
          kind: item.type === "release" ? "release" : "new",
          at: item.createdAt,
          observedAt: now,
          url: item.url,
          text: item.title,
          author: item.author,
          bot: item.bot,
        },
        item.id + ":created",
      );
    return;
  }
  if (baseline) return;
  const keys = [
    "title",
    "body",
    "status",
    "labels",
    "head",
    "draft",
    "answer",
    "prerelease",
  ] as const;
  for (const key of keys)
    if (
      (key === "body" && prev.bodyHash ? prev.bodyHash : hash(prev[key])) !==
      hash(item[key])
    )
      record(
        s,
        {
          itemId: item.id,
          repo: item.repo,
          kind:
            key === "head"
              ? "head_changed"
              : key === "status"
                ? item.status
                : key === "draft"
                  ? item.draft
                    ? "draft"
                    : "ready"
                  : key === "answer"
                    ? "answer_changed"
                    : `${key}_changed`,
          at: item.updatedAt,
          observedAt: now,
          url:
            key === "head" && item.head
              ? `https://github.com/${item.repo}/commit/${item.head}`
              : item.url,
          text: key === "body" ? item.body : JSON.stringify(item[key]),
          author: item.author,
          bot: item.bot,
          previous:
            key === "body" && prev.bodyHash
              ? { hash: prev.bodyHash, compacted: true }
              : (prev[key] ?? null),
        },
        `${item.id}:${key}:${key === "body" && prev.bodyHash ? prev.bodyHash : hash(prev[key])}`,
      );
}
export async function source(
  s: State,
  key: string,
  now: string,
  run: (draft: State) => Promise<void>,
  dir = stateDir,
) {
  const draft = structuredClone(s);
  try {
    await run(draft);
    draft.checkpoints[key] = now;
    draft.coverage[key] = { at: now, ok: true, detail: "Complete" };
    Object.assign(s, draft);
  } catch (e: any) {
    s.coverage[key] = {
      at: now,
      ok: false,
      detail: String(e.message)
        .replace(/gh[oprsu]_[\w]+/g, "[redacted]")
        .slice(0, 500),
    };
  }
  saveState(s, dir);
}
