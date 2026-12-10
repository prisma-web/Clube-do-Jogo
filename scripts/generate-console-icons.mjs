import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const assets = resolve(root, "packages/domain/assets/console-icons");
const target = resolve(root, "packages/domain/src/console-icon-paths.ts");

export function parseConsoleIcon(svg) {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  if (!viewBox) throw new Error("SVG without viewBox");
  if (/<(g|circle|rect|ellipse|polygon|polyline|line|image|linearGradient|radialGradient)\b/.test(svg)) throw new Error("Only <path> elements are supported");
  const paths = [...svg.matchAll(/<path\b([^>]*)\/?>/g)].map(([, attributes]) => {
    const d = /\sd="([^"]+)"/.exec(attributes)?.[1];
    if (!d) throw new Error("Path without d");
    const fill = /\sfill="([^"]+)"/.exec(attributes)?.[1];
    if (fill && fill !== "currentColor") throw new Error(`Path with fill ${fill}`);
    return /fill-rule="evenodd"/.test(attributes) ? { d, evenOdd: true } : { d };
  });
  if (!paths.length) throw new Error("SVG without paths");
  return { viewBox, paths };
}

export function consoleIconSource() {
  const icons = Object.fromEntries(
    readdirSync(assets)
      .filter((file) => file.endsWith(".svg"))
      .sort()
      .map((file) => [file.slice(0, -4), parseConsoleIcon(readFileSync(resolve(assets, file), "utf8"))]),
  );
  return `export const CONSOLE_ICON_PATHS = ${JSON.stringify(icons, null, 2)} as const;\n`;
}

if (process.argv[1] === import.meta.filename) {
  const next = consoleIconSource();
  if (process.argv.includes("--check")) {
    if (readFileSync(target, "utf8") !== next) {
      console.error("packages/domain/src/console-icon-paths.ts is out of date: run node scripts/generate-console-icons.mjs");
      process.exit(1);
    }
  } else writeFileSync(target, next);
}
