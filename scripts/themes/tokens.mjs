import { themeFontFamilies, themeTokenDefaults, themeTokens } from "../../packages/domain/src/theme-tokens.ts";
import { themes } from "../../packages/domain/src/themes.ts";

export { themeFontFamilies, themeTokenDefaults, themeTokens, themes };

const alpha = (source, pct) => `color-mix(in srgb, var(--${source}) ${pct}%, transparent)`;

export const derivedRules = {
  "label-2": { pct: 70, css: (pct) => alpha("label", pct) },
  "label-3": { pct: 56, css: (pct) => alpha("label", pct) },
  "label-4": { pct: 42, css: (pct) => alpha("label", pct) },
  fill: { pct: 17, css: (pct) => alpha("label", pct) },
  "fill-2": { pct: 13, css: (pct) => alpha("label", pct) },
  "fill-3": { pct: 9, css: (pct) => alpha("label", pct) },
  "fill-4": { pct: 6, css: (pct) => alpha("label", pct) },
  separator: { pct: 13, css: (pct) => alpha("label", pct) },
  "accent-solid": { css: () => "var(--accent)" },
  "accent-soft": { pct: 18, css: (pct) => alpha("accent", pct) },
  sheet: { css: () => "var(--bg)" },
  "surface-card": { css: () => "var(--bg-2)" },
  "bubble-mine": { pct: 26, css: (pct) => `color-mix(in srgb, var(--accent) ${pct}%, var(--bg-2))` },
  "button-ink": { css: () => "var(--accent-fg)" },
  "medal-rest": { css: () => "var(--fill-2)" },
  "medal-rest-ink": { css: () => "var(--label)" },
  "glass-bg": { pct: 74, css: (pct) => alpha("bg-raised", pct) },
  "glass-bg-strong": { pct: 90, css: (pct) => alpha("bg-raised", pct) },
  "glass-edge": { pct: 9, css: (pct) => alpha("label", pct) },
  "rating-star": { css: () => "light-dark(color-mix(in srgb, var(--orange) 78%, var(--label)), var(--yellow))" },
  "r-field": { css: () => "var(--r-button)" },
  background: { css: () => "var(--bg)" },
};

export const touchRules = {
  "glass-blur": "none",
  "glass-bg": "var(--bg-raised)",
  "glass-bg-strong": "var(--bg-raised)",
};

export const utilityColors = {
  background: "bg",
  foreground: "label",
  bg: "bg",
  "bg-2": "bg-2",
  "bg-3": "bg-3",
  raised: "bg-raised",
  label: "label",
  "label-2": "label-2",
  "label-3": "label-3",
  "label-4": "label-4",
  fill: "fill",
  "fill-2": "fill-2",
  "fill-3": "fill-3",
  "fill-4": "fill-4",
  separator: "separator",
  accent: "accent",
  "accent-solid": "accent-solid",
  "accent-fg": "accent-fg",
  "accent-soft": "accent-soft",
  "accent-text": "accent-text",
  "sys-red": "red",
  "sys-red-solid": "red-solid",
  "sys-orange": "orange",
  "sys-yellow": "yellow",
  "sys-green": "green",
  "sys-mint": "mint",
  "sys-teal": "teal",
  "sys-blue": "blue",
  "sys-indigo": "indigo",
  "sys-purple": "purple",
  "sys-pink": "pink",
  "sys-gray": "gray",
  sheet: "sheet",
  "bubble-mine": "bubble-mine",
  scrim: "scrim",
  glass: "glass-bg",
  "glass-strong": "glass-bg-strong",
  "glass-edge": "glass-edge",
  "button-ink": "button-ink",
  "medal-1-ink": "medal-1-ink",
  "medal-2-ink": "medal-2-ink",
  "medal-3-ink": "medal-3-ink",
  "medal-rest": "medal-rest",
  "medal-rest-ink": "medal-rest-ink",
  "rating-star": "rating-star",
  "list-title": "list-title-color",
};

export const utilityRadii = {
  control: "r-control",
  card: "r-card",
  sheet: "r-sheet",
  button: "r-button",
  field: "r-field",
};

export function themeById(id) {
  const theme = themes.find((entry) => entry.id === id);
  if (!theme) throw new Error(`Unknown theme ${id}`);
  return theme;
}

export function fontStack(key) {
  const font = themeFontFamilies[key];
  if (!font) throw new Error(`Unknown font ${key}`);
  return `var(${font.webVariable}), ${font.fallback}`;
}

function colorValue(name, value) {
  if (typeof value !== "number") return value;
  const rule = derivedRules[name];
  if (!rule || rule.pct === undefined) throw new Error(`${name} takes a colour, not a percentage`);
  return rule.css(value);
}

export function webDeclarations(set, { isDefault }) {
  const out = [];
  const push = (name, value) => out.push([name, value]);
  if (isDefault) {
    push("font-body", fontStack(set.fonts.body));
    push("theme-font-display", set.fonts.display ? fontStack(set.fonts.display) : "var(--font-body)");
  } else {
    if (set.fonts?.body) push("font-body", fontStack(set.fonts.body));
    if (set.fonts?.display) push("theme-font-display", fontStack(set.fonts.display));
  }
  if (set.displayTracking !== undefined) push("display-tracking", set.displayTracking);
  for (const [name, value] of Object.entries(set.palette ?? {})) push(name, value);
  if (set.sections) {
    const [first] = Object.values(set.sections);
    push("section", first.section);
    push("section-deep", first.deep);
  }
  for (const [name, value] of Object.entries(set.colors ?? {})) push(name, colorValue(name, value));
  for (const [name, value] of Object.entries(set.radii ?? {})) push(name, value);
  for (const [name, value] of Object.entries(set.surfaces ?? {})) push(name, value);
  if (isDefault) {
    for (const [name, rule] of Object.entries(derivedRules)) {
      if (!out.some(([existing]) => existing === name)) push(name, rule.css(rule.pct));
    }
  }
  for (const [name, value] of Object.entries(set.components ?? {})) {
    push(name, name.endsWith("-font") ? fontStack(value) : value);
  }
  if (set.pattern) {
    push("theme-pattern", set.pattern.image ? `url('/patterns/${set.pattern.image}.svg')` : "none");
    push("theme-pattern-size", set.pattern.size);
    push("theme-pattern-opacity", String(set.pattern.opacity));
  }
  return out;
}

export function fullTokenMap(id, { touch = true } = {}) {
  const theme = themeById(id);
  const set = themeTokens[id];
  const map = new Map();
  for (const [name, value] of webDeclarations(themeTokenDefaults, { isDefault: true })) map.set(name, value);
  if (touch) for (const [name, value] of Object.entries(touchRules)) map.set(name, value);
  for (const [name, value] of webDeclarations(set, { isDefault: false })) map.set(name, value);
  return { theme, set, map };
}

function closingParen(text, open) {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === "(") depth++;
    else if (text[index] === ")" && --depth === 0) return index;
  }
  throw new Error(`Unbalanced parentheses in ${text}`);
}

function splitTopLevel(text, separator = ",") {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

export function parseRgba(value) {
  const text = value.trim().toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3,8})$/.exec(text);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) digits = [...digits].map((digit) => digit + digit).join("");
    const channel = (index) => parseInt(digits.slice(index, index + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: digits.length === 8 ? channel(6) / 255 : 1 };
  }
  const functional = /^rgba?\((.+)\)$/.exec(text);
  if (!functional) return null;
  const body = functional[1].trim();
  const [channels, slashAlpha] = body.includes("/") ? body.split("/").map((part) => part.trim()) : [body, undefined];
  const parts = channels.includes(",") ? channels.split(",").map((part) => part.trim()) : channels.split(/\s+/);
  const readAlpha = (raw) => (raw === undefined ? 1 : raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw));
  const alphaRaw = slashAlpha ?? (parts.length === 4 ? parts[3] : undefined);
  const [r, g, b] = parts.slice(0, 3).map(Number);
  const rgba = { r, g, b, a: readAlpha(alphaRaw) };
  return Object.values(rgba).every(Number.isFinite) ? rgba : null;
}

export function formatRgba({ r, g, b, a }) {
  const hex = (number) => Math.round(Math.min(255, Math.max(0, number))).toString(16).padStart(2, "0");
  const base = `#${hex(r)}${hex(g)}${hex(b)}`;
  return a >= 1 ? base : `${base}${hex(a * 255)}`;
}

function mix(first, firstPct, second, secondPct) {
  const total = firstPct + secondPct;
  const p = firstPct / total;
  const q = secondPct / total;
  const a = first.a * p + second.a * q;
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const channel = (key) => (first[key] * first.a * p + second[key] * second.a * q) / a;
  return { r: channel("r"), g: channel("g"), b: channel("b"), a: a * (total < 100 ? total / 100 : 1) };
}

function evaluateColorMix(args) {
  const [space, ...colors] = splitTopLevel(args);
  if (space !== "in srgb" || colors.length !== 2) throw new Error(`Unsupported color-mix(${args})`);
  const read = (part) => {
    const match = /^(.*?)(?:\s+(\d+(?:\.\d+)?)%)?$/.exec(part);
    const color = parseRgba(match[1]);
    if (!color) throw new Error(`Unsupported colour ${match[1]}`);
    return { color, pct: match[2] === undefined ? undefined : Number(match[2]) };
  };
  const [first, second] = colors.map(read);
  const firstPct = first.pct ?? (second.pct === undefined ? 50 : 100 - second.pct);
  const secondPct = second.pct ?? 100 - firstPct;
  return formatRgba(mix(first.color, firstPct, second.color, secondPct));
}

function innermostCall(text, names) {
  const last = [...text.matchAll(new RegExp(`(?<![\\w-])(${names.join("|")})\\(`, "g"))].at(-1);
  if (!last) return null;
  const open = last.index + last[1].length;
  const close = closingParen(text, open);
  return { name: last[1], start: last.index, end: close + 1, args: text.slice(open + 1, close) };
}

export function resolveValue(value, map, scheme, trail = []) {
  let text = String(value);
  for (;;) {
    const call = innermostCall(text, ["var"]);
    if (!call) break;
    const [name, fallback] = splitTopLevel(call.args);
    const key = name.replace(/^--/, "");
    if (trail.includes(key)) throw new Error(`Cycle ${[...trail, key].join(" -> ")}`);
    let replacement;
    if (map.has(key)) replacement = resolveValue(map.get(key), map, scheme, [...trail, key]);
    else if (fallback !== undefined) replacement = fallback;
    else replacement = `\u0000${name}\u0000`;
    text = text.slice(0, call.start) + replacement + text.slice(call.end);
  }
  for (;;) {
    const call = innermostCall(text, ["light-dark", "color-mix"]);
    if (!call) break;
    let replacement;
    if (call.name === "light-dark") {
      const [light, dark] = splitTopLevel(call.args);
      replacement = scheme === "light" ? light : dark;
    } else {
      replacement = evaluateColorMix(call.args);
    }
    text = text.slice(0, call.start) + replacement + text.slice(call.end);
  }
  return text.replace(/\u0000(--[\w-]+)\u0000/g, "var($1)");
}

export function resolvedTokens(id, options) {
  const { theme, set, map } = fullTokenMap(id, options);
  const resolved = {};
  for (const name of map.keys()) resolved[name] = resolveValue(`var(--${name})`, map, theme.scheme);
  return { theme, set, resolved };
}

export function resolvedColor(id, name, options) {
  const { resolved } = resolvedTokens(id, options);
  const color = parseRgba(resolved[name]);
  if (!color) throw new Error(`${id}: --${name} is not a colour (${resolved[name]})`);
  return formatRgba(color);
}

function splitSpaces(text) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of text.trim()) {
    if (char === "(") depth++;
    else if (char === ")") depth--;
    if (/\s/.test(char) && depth === 0) {
      if (current) parts.push(current);
      current = "";
    } else current += char;
  }
  if (current) parts.push(current);
  return parts;
}

function paintColor(text) {
  const color = parseRgba(text);
  if (!color) throw new Error(`Unsupported paint colour ${text}`);
  return formatRgba(color);
}

function linearConfig(config) {
  if (config === null) return { angle: 180 };
  const match = /^(-?\d+(?:\.\d+)?)deg$/.exec(config.trim());
  if (!match) throw new Error(`Unsupported linear-gradient direction ${config}`);
  return { angle: Number(match[1]) };
}

function radialConfig(config) {
  const [shapePart, atPart] = (config ?? "").split(/\bat\b/).map((part) => part.trim());
  const words = splitSpaces(shapePart ?? "");
  const shape = words.includes("circle") ? "circle" : "ellipse";
  const sizeWords = words.filter((word) => word !== "circle" && word !== "ellipse");
  const at = atPart ? splitSpaces(atPart) : ["50%", "50%"];
  return { shape, size: sizeWords.length ? sizeWords : ["farthest-corner"], at: at.length === 1 ? [at[0], "50%"] : at };
}

function placement(text) {
  if (!text) return null;
  const [position, rest = ""] = text.split("/").map((part) => part.trim());
  const restWords = splitSpaces(rest);
  const repeat = restWords.find((word) => /repeat/.test(word)) ?? "repeat";
  return { position: splitSpaces(position), size: restWords.filter((word) => !/repeat/.test(word)), repeat };
}

export function parsePaint(value) {
  const paint = { color: null, layers: [] };
  for (const layer of splitTopLevel(value)) {
    const match = /^(repeating-)?(linear|radial)-gradient\(/.exec(layer);
    if (!match) {
      paint.color = paintColor(layer);
      continue;
    }
    const open = match[0].length - 1;
    const close = closingParen(layer, open);
    const args = splitTopLevel(layer.slice(open + 1, close));
    const tail = splitSpaces(layer.slice(close + 1));
    if (tail.length && parseRgba(tail.at(-1))) paint.color = paintColor(tail.pop());
    const config = parseRgba(splitSpaces(args[0])[0]) ? null : args.shift();
    const stops = args.map((stop) => {
      const [color, ...positions] = splitSpaces(stop);
      return { color: paintColor(color), positions };
    });
    paint.layers.push({
      type: match[2],
      repeating: Boolean(match[1]),
      ...(match[2] === "linear" ? linearConfig(config) : radialConfig(config)),
      stops,
      placement: placement(tail.join(" ")),
    });
  }
  return paint;
}

export function linearGradientCss(layer) {
  const stops = layer.stops.map((stop) => [stop.color, ...stop.positions].join(" "));
  return `linear-gradient(${layer.angle}deg, ${stops.join(", ")})`;
}
