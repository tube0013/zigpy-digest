import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { lock, readState, saveState, stateDir, atomic } from "../lib/state.js";
import { validateAcknowledgment } from "../lib/publication.js";
import { compactState, retentionSchema } from "../lib/retention.js";
const unlock = lock();
try {
  const runId = process.argv[2];
  if (!/^\d+$/.test(runId || ""))
    throw new Error("Usage: npm run ack:publication -- ACTIONS_RUN_ID");
  const run = JSON.parse(
    execFileSync(
      "gh",
      [
        "run",
        "view",
        runId,
        "--json",
        "headSha,conclusion,status,workflowName",
      ],
      { encoding: "utf8" },
    ),
  );
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const staged = JSON.parse(
    readFileSync(`${stateDir}/staged-publication.json`, "utf8"),
  );
  const s = readState();
  const committed = (path: string) =>
    JSON.parse(
      execFileSync("git", ["show", `HEAD:${path}`], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      }),
    );
  validateAcknowledgment(
    staged,
    committed("data/activity.json"),
    staged.factual ? null : committed("data/latest.json"),
    run,
    sha,
    s,
  );
  if (!staged.factual) {
    s.publication = {
      sequence: staged.throughSequence,
      edition: staged.edition,
      commit: sha,
    };
  }
  const policy = retentionSchema.parse(
    JSON.parse(readFileSync("config/retention.json", "utf8")),
  );
  const retention = compactState(s, policy);
  saveState(s);
  atomic(`${stateDir}/last-retention.json`, retention);
  atomic(`${stateDir}/last-deployment.json`, {
    ...staged,
    publicationGeneratedAt: staged.at,
    at: new Date().toISOString(),
    sha,
    runId,
  });
  console.log("Successful deployment acknowledged.");
} finally {
  unlock();
}
