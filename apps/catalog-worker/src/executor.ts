import { spawn } from "node:child_process";
import {
  mkdtemp,
  readFile,
  rm,
  statfs,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const codexEnvironment = () =>
  Object.fromEntries(
    ["PATH", "HOME", "CODEX_HOME", "LANG", "TMPDIR"].flatMap((key) =>
      process.env[key] ? [[key, process.env[key]!]] : [],
    ),
  );

export interface ExecutorConfig {
  provider: "codex_cli";
  model: string;
  reasoningEffort: string;
  cliVersion: string;
}
export interface ExecutionTelemetry {
  durationMs: number;
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
}
export interface ExecutionResult<T = unknown> {
  output: T;
  telemetry: ExecutionTelemetry;
}

export interface Executor {
  run<T = unknown>(
    prompt: string,
    schema: object,
    signal?: AbortSignal,
  ): Promise<ExecutionResult<T>>;
  readonly config: ExecutorConfig;
}
export class CodexExecutor implements Executor {
  readonly config: ExecutorConfig;
  constructor() {
    const effort = process.env.CATALOG_REASONING_EFFORT || "high";
    if (!new Set(["none", "low", "medium", "high", "xhigh", "max"]).has(effort))
      throw new Error("Invalid CATALOG_REASONING_EFFORT");
    this.config = {
      provider: "codex_cli",
      model: process.env.CATALOG_MODEL || "gpt-5.6-luna",
      reasoningEffort: effort,
      cliVersion:
        spawnSync("codex", ["--version"], {
          encoding: "utf8",
          env: codexEnvironment(),
        }).stdout.trim() || "unknown",
    };
  }
  async run<T = unknown>(
    prompt: string,
    schema: object,
    signal?: AbortSignal,
  ): Promise<ExecutionResult<T>> {
    signal?.throwIfAborted();
    const disk = await statfs(tmpdir());
    if (disk.bavail * disk.bsize < 2_000_000_000)
      throw new Error("scratch_disk_low");
    const scratch = await mkdtemp(join(tmpdir(), "clube-research-"));
    const output = join(scratch, "result.json");
    const schemaFile = join(scratch, "output-schema.json");
    const started = Date.now();
    try {
      await writeFile(schemaFile, JSON.stringify(schema), "utf8");
      let events = "";
      await new Promise<void>((resolve, reject) => {
        const args = [
          "exec",
          "--model",
          this.config.model,
          "--config",
          `model_reasoning_effort=${JSON.stringify(this.config.reasoningEffort)}`,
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
          "--output-schema",
          schemaFile,
          "--json",
          "-",
        ];
        const env = codexEnvironment();
        const child = spawn("codex", args, {
          env,
          stdio: ["pipe", "pipe", "pipe"],
          shell: false,
          detached: process.platform !== "win32",
        });
        let error = "";
        child.stdout.on("data", (chunk) => {
          events = (events + chunk.toString()).slice(-2_000_000);
        });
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
          const diagnostic = error || events;
          signal?.aborted
            ? reject(new Error("worker_stopped"))
            : code === 0
              ? resolve()
              : reject(
                  new Error(
                    /limit|quota|429/i.test(diagnostic)
                      ? "capacity_exhausted"
                      : `executor_failed:${code}:${diagnostic
                          .replace(/[\r\n]+/g, " ")
                          .trim()
                          .slice(-1500)}`,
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
      const usage = [...events.split("\n")]
        .reverse()
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .find(
          (event) =>
            event?.usage ||
            event?.token_usage ||
            event?.type === "turn.completed",
        );
      const tokens =
        usage?.usage || usage?.token_usage || usage?.turn?.usage || {};
      return {
        output: JSON.parse(
          content.replace(/^```(?:json)?\s*|\s*```$/g, ""),
        ) as T,
        telemetry: {
          durationMs: Date.now() - started,
          inputTokens: Number.isFinite(tokens.input_tokens)
            ? tokens.input_tokens
            : null,
          cachedInputTokens: Number.isFinite(tokens.cached_input_tokens)
            ? tokens.cached_input_tokens
            : null,
          outputTokens: Number.isFinite(tokens.output_tokens)
            ? tokens.output_tokens
            : null,
        },
      };
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
