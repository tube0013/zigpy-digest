import { readFileSync } from "node:fs";
import { GitHub } from "../lib/github.js";
import { collectRepo, links, type Config } from "../lib/collector.js";
import { lock, readState, saveState, atomic, stateDir } from "../lib/state.js";
const unlock = lock();
try {
  const cfg: Config = JSON.parse(readFileSync("config/sources.json", "utf8"));
  const api = new GitHub();
  await api.budget();
  const s = readState();
  for (const item of Object.values(s.items)) item.links = links(item.body);
  const now = new Date().toISOString();
  const requested = process.argv.find((x) => x.startsWith("--repo="))?.slice(7);
  if (
    requested &&
    !cfg.repositories.some((r) => r.enabled && r.name === requested)
  )
    throw new Error("Unknown or disabled repository");
  for (const repo of cfg.repositories.filter(
    (x) => x.enabled && (!requested || x.name === requested),
  )) {
    console.log(`Collecting ${repo.name}`);
    await collectRepo(s, repo, cfg, api, now);
    saveState(s);
    console.log(
      `${repo.name}: ${Object.entries(s.coverage).filter(([k, v]) => k.startsWith(repo.name + ":") && !v.ok).length} failed sources`,
    );
  }
  atomic(`${stateDir}/last-collection.json`, {
    at: now,
    requests: api.requests,
    items: Object.keys(s.items).length,
    events: Object.keys(s.events).length,
  });
  console.log(
    JSON.stringify({
      requests: api.requests,
      items: Object.keys(s.items).length,
      events: Object.keys(s.events).length,
    }),
  );
  if (Object.values(s.coverage).some((x) => !x.ok)) process.exitCode = 2;
} finally {
  unlock();
}
