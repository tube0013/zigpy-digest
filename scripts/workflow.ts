import {
  openSync,
  writeFileSync,
  closeSync,
  readFileSync,
  unlinkSync,
  mkdirSync,
} from "node:fs";
import { stateDir } from "../lib/state.js";
const [action, owner] = process.argv.slice(2);
if (!owner || !/^[a-zA-Z0-9_-]{6,100}$/.test(owner))
  throw new Error("Usage: workflow.ts begin|end UNIQUE_RUN_ID");
const path = `${stateDir}/workflow.lock`;
mkdirSync(stateDir, { recursive: true });
if (action === "begin") {
  const fd = openSync(path, "wx", 0o600);
  writeFileSync(
    fd,
    JSON.stringify({
      owner,
      at: new Date().toISOString(),
      host: process.env.HOSTNAME || "local",
    }),
  );
  closeSync(fd);
  console.log(`Workflow lease acquired: ${owner}`);
} else if (action === "end") {
  const lease = JSON.parse(readFileSync(path, "utf8"));
  if (lease.owner !== owner) throw new Error("Lease belongs to another run");
  unlinkSync(path);
} else throw new Error("Unknown action");
