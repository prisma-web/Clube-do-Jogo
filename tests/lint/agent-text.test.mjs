import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const ROOT_LIMIT = 1800;
const DOCUMENTS = {
  "AGENTS.md": "the only instructions an agent gets",
  "CLAUDE.md": "points at AGENTS.md",
  "README.md": "how a person starts the project",
  "docs/deploy-runbook.md": "operator steps on production accounts",
  "docs/mobile-release.md": "operator steps on the app stores",
  "packages/domain/assets/console-icons/README.md": "licences and sources of the icons",
  "packages/domain/assets/console-icons/licenses/simple-icons-CC0-1.0.md": "licence",
  "packages/domain/assets/sounds/README.md": "origin of the sounds",
};

export function instructions(files) {
  return files.filter((file) => /\.mdx?$|\.mdc$|(^|\/)(\.cursorrules|copilot-instructions|SKILL)|^\.(agents|cursor|windsurf|codex)\/|^\.claude\/(skills|agents|commands|rules)\//.test(file));
}

test("a rule lives in a check, not in a new document", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
  assert.deepEqual(instructions(files).filter((file) => !(file in DOCUMENTS)), [], "Turn the rule into a type, a lint rule or a test whose message says how to fix it. An operator step goes in docs/deploy-runbook.md.");
});

test("the root instructions stay small", () => {
  const { length } = readFileSync(`${ROOT}/AGENTS.md`);
  assert.ok(length <= ROOT_LIMIT, `AGENTS.md has ${length} bytes and the limit is ${ROOT_LIMIT}. Every session pays for it: remove what a check already says.`);
  assert.equal(readFileSync(`${ROOT}/CLAUDE.md`, "utf8").trim(), "@AGENTS.md");
});

test("documents, skills and editor rules are found wherever they are", () => {
  const found = ["docs/x.md", ".cursor/rules/a.mdc", ".agents/skills/x/run.sh", ".claude/skills/x", "apps/web/.cursorrules", ".github/copilot-instructions.md"];
  assert.deepEqual(instructions([...found, ".claude/settings.json", "apps/web/src/a.ts", "updates/notes/x.json"]), found);
});
