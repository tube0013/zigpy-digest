import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class GitHub {
  requests = 0;
  constructor(
    private runner: (
      file: string,
      args: string[],
      options: any,
    ) => Promise<{ stdout: string }> = exec as any,
    private pause: (ms: number) => Promise<any> = sleep,
  ) {}
  async call(path: string, args: string[] = []): Promise<any> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        this.requests++;
        const { stdout } = await this.runner("gh", ["api", path, ...args], {
          maxBuffer: 64 * 1024 * 1024,
          timeout: 60000,
        });
        return JSON.parse(stdout);
      } catch (e: any) {
        const msg = String(e.stderr || e.message);
        if (
          !/HTTP (429|5\d\d)|secondary rate|rate limit|ECONN|timed out|TLS|connection reset/i.test(
            msg,
          ) ||
          attempt === 3
        )
          throw new Error(msg);
        await this.pause(Math.min(30000, 1000 * 2 ** attempt));
      }
    }
  }
  async *pages(
    path: string,
    stop?: (rows: any[]) => boolean,
  ): AsyncGenerator<any[]> {
    for (let page = 1; ; page++) {
      const rows = await this.call(
        `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      if (!Array.isArray(rows)) throw new Error("Expected REST list");
      yield rows;
      if (rows.length < 100 || stop?.(rows)) return;
    }
  }
  async graphql(
    query: string,
    variables: Record<string, any> = {},
  ): Promise<any> {
    const args = [
      "-f",
      `query=${query}`,
      ...Object.entries(variables).flatMap(([k, v]) => ["-f", `${k}=${v}`]),
    ];
    const r = await this.call("graphql", args);
    if (r.errors) throw new Error(JSON.stringify(r.errors));
    return r.data;
  }
  async budget() {
    const r = await this.call("rate_limit");
    if (r.resources.core.remaining < 150 || r.resources.graphql.remaining < 150)
      throw new Error(
        `Low GitHub rate budget; retry after ${new Date(Math.max(r.resources.core.reset, r.resources.graphql.reset) * 1000).toISOString()}`,
      );
    return r.resources;
  }
}

// Fetch independent child resources concurrently; apply observations sequentially.
export async function mapLimit<T, U>(
  values: T[],
  limit: number,
  fn: (v: T) => Promise<U>,
): Promise<U[]> {
  const result: U[] = new Array(values.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, async () => {
      while (true) {
        const i = next++;
        if (i >= values.length) return;
        result[i] = await fn(values[i]);
      }
    }),
  );
  return result;
}
