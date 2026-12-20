import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const decode = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

export function parseHierarchy(xml) {
  const nodes = [];
  for (const [tag] of xml.matchAll(/<node\b[^>]*>/g)) {
    const attribute = (name) => decode(new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
    const bounds = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(attribute("bounds"));
    if (!bounds) continue;
    const [left, top, right, bottom] = bounds.slice(1).map(Number);
    nodes.push({
      text: attribute("text"),
      label: attribute("content-desc"),
      type: attribute("class"),
      enabled: attribute("enabled") === "true",
      left,
      top,
      right,
      bottom,
    });
  }
  return nodes;
}

export function matching(nodes, wanted, kind) {
  const test = (value) => (wanted instanceof RegExp ? wanted.test(value) : value === wanted);
  return nodes.filter(
    (node) => node.right > node.left && node.bottom > node.top && (!kind || node.type.endsWith(`.${kind}`)) && (test(node.text) || test(node.label)),
  );
}

export function device(serial) {
  const adb = (args, options = {}) => execFileSync("adb", ["-s", serial, ...args], { timeout: 60000, maxBuffer: 64 * 1024 * 1024, ...options });
  const shell = (...args) => adb(["shell", ...args], { encoding: "utf8" }).trim();

  function dump() {
    let last = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        last = adb(["exec-out", "uiautomator", "dump", "/dev/tty"], { encoding: "utf8" });
        if (last.includes("<hierarchy")) return parseHierarchy(last);
      } catch (error) {
        last = error.message;
      }
    }
    throw Error(`uiautomator gave no hierarchy: ${last.slice(0, 200)}`);
  }

  async function waitFor(wanted, { kind, timeout = 60000, gone = false } = {}) {
    const deadline = Date.now() + timeout;
    let nodes = [];
    for (;;) {
      nodes = dump();
      const found = matching(nodes, wanted, kind);
      if (gone ? !found.length : found.length) return found[0];
      if (Date.now() > deadline) break;
      await sleep(500);
    }
    const seen = [...new Set(nodes.flatMap((node) => [node.text, node.label]).filter(Boolean))].slice(0, 40).join(" | ");
    throw Error(`${kind ?? "element"} ${wanted} ${gone ? "is still on screen" : "did not appear"} within ${timeout / 1000}s. On screen: ${seen}`);
  }

  async function tap(wanted, options) {
    const node = await waitFor(wanted, options);
    shell("input", "tap", String(Math.round((node.left + node.right) / 2)), String(Math.round((node.top + node.bottom) / 2)));
    return node;
  }

  async function type(wanted, value) {
    if (!/^[\x21-\x7e]+$/.test(value)) throw Error(`cannot type ${JSON.stringify(value)} through adb`);
    await tap(wanted, { kind: "EditText" });
    await sleep(500);
    shell("input", "text", `'${value.replaceAll("'", "'\\''")}'`);
    await sleep(300);
    if (/mInputShown=true/.test(shell("dumpsys", "input_method"))) {
      shell("input", "keyevent", "4");
      await sleep(500);
    }
  }

  return {
    serial,
    adb,
    shell,
    dump,
    waitFor,
    tap,
    type,
    screenshot: (path) => writeFileSync(path, adb(["exec-out", "screencap", "-p"])),
  };
}
