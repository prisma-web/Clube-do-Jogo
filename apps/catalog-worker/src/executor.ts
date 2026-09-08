import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, statfs, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Executor {
  run(prompt: string, signal?: AbortSignal): Promise<unknown>;
}
export class CodexExecutor implements Executor {
  async run(prompt: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const disk = await statfs(tmpdir());
    if (disk.bavail * disk.bsize < 2_000_000_000)
      throw new Error("scratch_disk_low");
    const scratch = await mkdtemp(join(tmpdir(), "clube-research-"));
    const output = join(scratch, "result.json");
    try {
      await new Promise<void>((resolve, reject) => {
        const args = [
          "exec",
          "--ignore-user-config",
          "--disable",
          "shell_tool",
          "--disable",
          "unified_exec",
          "--ephemeral",
          "--skip-git-repo-check",
          "--sandbox",
          "read-only",
          "--cd",
          scratch,
          "--output-last-message",
          output,
          "-",
        ];
        if (process.env.CATALOG_MODEL)
          args.splice(1, 0, "--model", process.env.CATALOG_MODEL);
        const env = Object.fromEntries(
          ["PATH", "HOME", "CODEX_HOME", "LANG", "TMPDIR"].flatMap((key) =>
            process.env[key] ? [[key, process.env[key]!]] : [],
          ),
        );
        const child = spawn("codex", args, {
          env,
          stdio: ["pipe", "ignore", "pipe"],
          shell: false,
          detached: process.platform !== "win32",
        });
        let error = "";
        child.stderr.on("data", (chunk) => {
          error = (error + chunk.toString()).slice(-8000);
        });
        let force: ReturnType<typeof setTimeout> | undefined;
        const kill = (kind: NodeJS.Signals) => {
          try {
            if (process.platform !== "win32" && child.pid)
              process.kill(-child.pid, kind);
            else child.kill(kind);
          } catch {
            /* Already exited. */
          }
        };
        const terminate = () => {
          kill("SIGTERM");
          force ??= setTimeout(() => kill("SIGKILL"), 5000);
        };
        signal?.addEventListener("abort", terminate, { once: true });
        const timeout = setTimeout(terminate, 10 * 60 * 1000);
        const cleanup = () => {
          clearTimeout(timeout);
          clearTimeout(force);
          signal?.removeEventListener("abort", terminate);
        };
        child.on("error", (error) => {
          cleanup();
          reject(error);
        });
        child.on("close", (code) => {
          cleanup();
          signal?.aborted
            ? reject(new Error("worker_stopped"))
            : code === 0
              ? resolve()
              : reject(
                  new Error(
                    /limit|quota|429/i.test(error)
                      ? "capacity_exhausted"
                      : `executor_failed:${code}`,
                  ),
                );
        });
        if (signal?.aborted) terminate();
        child.stdin.end(prompt);
      });
      if ((await stat(output)).size > 1_000_000)
        throw new Error("result_too_large");
      const content = await readFile(output, "utf8");
      if (content.length > 1_000_000) throw new Error("result_too_large");
      return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
