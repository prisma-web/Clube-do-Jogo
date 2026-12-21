import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repositoryRoot } from "../lib/lab.mjs";

const contracts = join(repositoryRoot, "packages/data/src/api-contracts.ts");
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*$/;

export function declaration({ name, key, status, body }) {
  if (!IDENTIFIER.test(name) || !IDENTIFIER.test(key)) throw Error(`unusable case name ${name} or key ${key}`);
  const literal = JSON.stringify(body);
  if (status >= 200 && status < 300) return `export const ${name}: ApiResponse<"${key}"> = ${literal};`;
  return `export const ${name}Status: ApiErrorStatus<"${key}"> = ${Number(status)}; export const ${name}: ApiErrorBody = ${literal};`;
}

export function typecheckResponses(dir, cases) {
  mkdirSync(dir, { recursive: true });
  const source = [`import type { ApiErrorBody, ApiErrorStatus, ApiResponse } from ${JSON.stringify(contracts)};`];
  const lines = {};
  for (const item of cases) {
    source.push(declaration(item));
    lines[item.name] = source.length;
  }
  writeFileSync(join(dir, "check.ts"), source.join("\n") + "\n");
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          allowImportingTsExtensions: true,
          skipLibCheck: true,
          types: [],
        },
        files: ["check.ts"],
      },
      null,
      2,
    ),
  );
  const result = spawnSync(join(repositoryRoot, "node_modules/.bin/tsc"), ["-p", "tsconfig.json", "--pretty", "false"], {
    cwd: dir,
    encoding: "utf8",
  });
  const output = `${result.stdout}${result.stderr}`;
  const errors = new Set([...output.matchAll(/^check\.ts\((\d+),\d+\): error/gm)].map((match) => Number(match[1])));
  const failing = cases.map((item) => item.name).filter((name) => errors.has(lines[name]));
  const ok = result.status === 0 && failing.length === 0;
  return { ok, output, failing };
}
