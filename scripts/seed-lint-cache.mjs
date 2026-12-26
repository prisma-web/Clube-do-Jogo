import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CACHE = ".local/eslintcache";
const root = process.cwd();

function newestCacheElsewhere() {
  const checkouts = execFileSync("git", ["worktree", "list", "--porcelain", "-z"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\0")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));
  return checkouts
    .filter((checkout) => checkout !== root && existsSync(join(checkout, CACHE)))
    .map((checkout) => ({ checkout, savedAt: statSync(join(checkout, CACHE)).mtimeMs }))
    .sort((a, b) => b.savedAt - a.savedAt)[0]?.checkout;
}

if (!existsSync(CACHE)) {
  try {
    const checkout = newestCacheElsewhere();
    if (checkout) {
      mkdirSync(".local", { recursive: true });
      const partial = `${CACHE}.${process.pid}`;
      writeFileSync(partial, readFileSync(join(checkout, CACHE), "utf8").replaceAll(JSON.stringify(`${checkout}/`).slice(1, -1), JSON.stringify(`${root}/`).slice(1, -1)));
      renameSync(partial, CACHE);
      console.log(`Lint results reused from ${checkout}`);
    }
  } catch (error) {
    console.log(`Linting without another checkout's results: ${error.message}`);
  }
}
