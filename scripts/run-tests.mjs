import { availableParallelism } from "node:os";

const MAX_PROCESSES = 8;
const processes = Math.max(1, Math.min(MAX_PROCESSES, availableParallelism() - 1));
process.argv.splice(2, 0, `--test-concurrency=${processes}`);
await import("tsx/cli");
