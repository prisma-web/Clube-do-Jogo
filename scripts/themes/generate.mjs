import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  derivedRules,
  formatRgba,
  fullTokenMap,
  linearGradientCss,
  parsePaint,
  parseRgba,
  resolveValue,
  themeFontFamilies,
  themeTokenDefaults,
  themeTokens,
  themes,
  touchRules,
  utilityColors,
  utilityRadii,
  webDeclarations,
} from "./tokens.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const outputs = {
  web: "apps/web/src/styles/themes.generated.css",
  uniwind: "apps/mobile-next/src/theme/themes.generated.css",
  shapes: "apps/mobile-next/src/theme/theme-shapes.generated.ts",
  ids: "apps/mobile-next/src/theme/theme-ids.generated.json",
  fonts: "apps/mobile-next/src/theme/theme-fonts.generated.json",
  patterns: "apps/mobile-next/src/theme/theme-patterns.generated.ts",
};

const patternSource = (image) => `apps/web/public/patterns/${image}.svg`;

const DEFAULT_THEME = "original";
const nonColorDerived = new Set(["surface-card", "r-field", "background"]);
const SOFT_BUTTONS = { gray: "soft", tinted: "tinted", destructive: "destructive" };
const stripeFill = (stripe, light) => `repeating-linear-gradient(135deg, ${stripe} 0 10px, ${light} 10px 20px)`;
const stepShadow = (depth, step) => `0 ${depth} 0 ${step}`;
const STEP_REST = "3px";
const STEP_PRESSED = "1px";

const hooks = [
  { selector: String.raw`:where(.rounded-\[30px\], .rounded-\[32px\], .rounded-\[28px\])`, decls: [["border-radius", "r-large", true]] },
  { selector: ":where(h1, h2)", decls: [["font-family", "heading-font"], ["font-weight", "heading-weight"], ["letter-spacing", "heading-tracking"]] },
  { selector: ":where(h3, .font-display)", decls: [["font-family", "subheading-font"], ["font-weight", "subheading-weight"]] },
  { selector: "h1", fixed: [["text-wrap", "balance"]], decls: [["text-shadow", "title-shadow"]] },
  { selector: ":where(.uppercase, [class*='tracking-'])", decls: [["font-family", "caps-font"]] },
  { selector: ":where(button, [role='menuitem'])", decls: [["text-transform", "control-case"], ["letter-spacing", "control-tracking"]] },
  { selector: ".goty-categories :where(button)", when: "control-case", fixed: [["text-transform", "none"], ["letter-spacing", "normal"]] },
  { selector: "[role='tab']", decls: [["font-size", "tab-label-size", true], ["text-transform", "tab-label-case"], ["letter-spacing", "tab-label-tracking"]] },
  { selector: ".card", decls: [["background", "card-fill"]] },
  {
    selector: "main :where(article, section[class*='border'])",
    decls: [
      ["border", "panel-border", true],
      ["border-color", "panel-edge", true],
      ["border-radius", "panel-radius", true],
      ["background", "panel-fill", true],
      ["background-color", "panel-paper", true],
      ["box-shadow", "panel-shadow", true],
    ],
  },
  { selector: "main .card", decls: [["border", "main-card-border"], ["box-shadow", "main-card-shadow"]] },
  {
    selector: ".theme-logo",
    decls: [
      ["border", "logo-border", true],
      ["border-radius", "logo-radius", true],
      ["background", "logo-fill", true],
      ["color", "logo-ink", true],
      ["box-shadow", "logo-shadow", true],
    ],
  },
  {
    selector: ":is(.shell-topbar, .shell-tabbar, .shell-sidebar, [role='radiogroup'], .ui-toast, [role='alertdialog']) :is(button, a)",
    when: "control-case",
    fixed: [["text-transform", "none"], ["letter-spacing", "normal"]],
  },
  { selector: ".club-badge-medal", decls: [["border-radius", "badge-medal-radius", true], ["border-color", "badge-medal-edge"], ["box-shadow", "badge-medal-shadow"]] },
  { selector: ".club-badge-cover", decls: [["border-radius", "badge-cover-radius", true], ["filter", "badge-cover-filter"]] },
  {
    selector: ".list-title",
    decls: [
      ["color", "list-title-color"],
      ["font-family", "list-title-font"],
      ["font-size", "list-title-size"],
      ["font-weight", "list-title-weight"],
      ["font-variant", "list-title-variant"],
      ["letter-spacing", "list-title-tracking"],
      ["text-transform", "list-title-case"],
    ],
  },
  {
    selector: ".ui-button-soft",
    when: "button-soft-stripe",
    fixed: [
      ["--stripe", "var(--button-soft-stripe)"],
      ["--stripe-light", "var(--button-soft-stripe-light)"],
      ["--button-step", "var(--button-soft-step)"],
      ["--button-soft-shadow", stepShadow(STEP_REST, "var(--button-step)")],
      ["background", stripeFill("var(--stripe)", "var(--stripe-light)")],
      ["color", "var(--button-soft-ink)"],
    ],
  },
  {
    selector: ".ui-button-tinted",
    when: "button-tinted-stripe",
    fixed: [
      ["--stripe", "var(--button-tinted-stripe)"],
      ["--stripe-light", "var(--button-tinted-stripe-light)"],
      ["--button-step", "var(--button-tinted-step)"],
    ],
  },
  {
    selector: ".ui-button-destructive",
    when: "button-destructive-stripe",
    fixed: [
      ["--stripe", "var(--button-destructive-stripe)"],
      ["--stripe-light", "var(--button-destructive-stripe-light)"],
      ["--button-step", "var(--button-destructive-step)"],
      ["color", "var(--button-destructive-ink)"],
    ],
  },
  {
    selector: ".ui-button-soft:enabled:active",
    when: "button-press-depth",
    fixed: [["box-shadow", stepShadow(STEP_PRESSED, "var(--button-step)")], ["transform", "translateY(var(--button-press-depth))"]],
  },
  {
    selector: ".ui-button-filled:active",
    when: "button-press-depth",
    fixed: [["box-shadow", stepShadow(STEP_PRESSED, "var(--button-fill-step)")], ["transform", "translateY(var(--button-press-depth))"]],
  },
  { selector: ".ui-button-soft", decls: [["background", "button-soft-fill"]] },
  { selector: ":is(.rating-star, .rating-star svg)", when: "rating-star-fill", fixed: [["color", "var(--rating-star)"]], decls: [["fill", "rating-star-fill"], ["stroke", "rating-star-stroke"]] },
  {
    selector: ".shell-topbar",
    decls: [["background", "topbar-fill"], ["-webkit-backdrop-filter", "topbar-blur"], ["backdrop-filter", "topbar-blur"], ["box-shadow", "topbar-shadow"]],
  },
  {
    selector: ".shell-tabbar",
    decls: [["border", "tabbar-border"], ["border-radius", "tabbar-radius"], ["background", "tabbar-fill"], ["box-shadow", "tabbar-shadow"]],
  },
  { selector: ".shell-sidebar", decls: [["border", "sidebar-border"], ["background", "sidebar-fill"]] },
  { selector: ".shell-tabbar a", decls: [["font-family", "tabbar-label-font"], ["font-size", "tabbar-label-size"], ["font-weight", "tabbar-label-weight"]] },
  { selector: ".shell-tab-indicator", decls: [["border-radius", "tab-indicator-radius"], ["background", "tab-indicator"]] },
  { selector: ".shell-tabbar a[aria-current='page']", decls: [["color", "tab-active-ink"]] },
  { selector: ".shell-sidebar [data-nav-active='true'],\n%ROOT% .shell-sidebar [data-nav-active='true'] :is(span, svg)", decls: [["color", "nav-active-ink"]] },
  { selector: ".shell-nav-indicator", decls: [["background", "nav-indicator"]] },
  { selector: ".shell-tabbar-fade", decls: [["background", "tabbar-fade"]] },
  { selector: ".shell-sidebar strong", decls: [["letter-spacing", "brand-tracking"]] },
  { selector: ".ui-button-filled:focus-visible", decls: [["outline-color", "button-focus-color"]] },
  { selector: ":focus-visible", layer: "base", decls: [["outline-color", "focus-color"], ["outline-style", "focus-style"]] },
  {
    selector: ".ui-sheet",
    decls: [["--fill", "sheet-fill"], ["--fill-2", "sheet-fill-2"], ["--fill-3", "sheet-fill-3"], ["--fill-4", "sheet-fill-4"]],
  },
];

function themeSelector(id) {
  return id === DEFAULT_THEME ? ":root:is(:not([data-theme]), [data-theme='original'])" : `:root[data-theme='${id}']`;
}

function block(selector, declarations, indent = "") {
  const body = declarations.map(([name, value, important]) => `${indent}  ${name}: ${value}${important ? " !important" : ""};`);
  return [`${indent}${selector} {`, ...body, `${indent}}`].join("\n");
}

function customProperties(entries) {
  return entries.map(([name, value]) => [`--${name}`, value]);
}

function sectionTokens(set) {
  return Object.entries(set.components ?? {}).filter(([, value]) => /var\(--section(-deep)?\)/.test(value));
}

function themeHooks(id, set) {
  const prefix = themeSelector(id);
  const defined = { ...set.components, ...set.radii };
  const rules = [];
  for (const hook of hooks) {
    const declarations = (hook.decls ?? []).filter(([, token]) => defined[token] !== undefined).map(([property, token, important]) => [property, `var(--${token})`, important]);
    const triggered = hook.when ? defined[hook.when] !== undefined : declarations.length > 0;
    if (!triggered) continue;
    const all = [...(hook.fixed ?? []), ...declarations];
    const selector = `${prefix} ${hook.selector.replaceAll("%ROOT%", prefix)}`;
    rules.push(hook.layer ? `@layer ${hook.layer} {\n${block(selector, all, "  ")}\n}` : block(selector, all));
  }
  return rules;
}

function colorScheme(id) {
  return themes.find((theme) => theme.id === id).scheme;
}

export function renderWebCss() {
  const parts = [];
  const themeInline = [
    ...Object.entries(utilityColors).map(([name, token]) => [`--color-${name}`, `var(--${token})`]),
    ...Object.entries(utilityRadii).map(([name, token]) => [`--radius-${name}`, `var(--${token})`]),
  ];
  parts.push(block("@theme inline", themeInline));
  parts.push(block(":root", [["color-scheme", colorScheme(DEFAULT_THEME)], ...customProperties(webDeclarations(themeTokenDefaults, { isDefault: true }))]));
  parts.push(`@media (pointer: coarse) {\n${block(":root", customProperties(Object.entries(touchRules)), "  ")}\n}`);
  for (const { id, scheme } of themes) {
    const set = themeTokens[id];
    const schemeDeclaration = scheme === colorScheme(DEFAULT_THEME) ? [] : [["color-scheme", scheme]];
    parts.push(block(themeSelector(id), [...schemeDeclaration, ...customProperties(webDeclarations(set, { isDefault: false }))]));
    const dependent = sectionTokens(set);
    if (set.sections && dependent.length) {
      parts.push(block(`${themeSelector(id)} .theme-shell`, customProperties(dependent)));
    }
    for (const [name, section] of Object.entries(set.sections ?? {})) {
      parts.push(block(`${themeSelector(id)} .theme-shell[data-section='${name}']`, [["--section", section.section], ["--section-deep", section.deep]]));
    }
    parts.push(...themeHooks(id, set));
  }
  return `${parts.join("\n")}\n`;
}

function hex(value, where) {
  const color = parseRgba(value);
  if (!color) throw new Error(`${where} is not a colour: ${value}`);
  return formatRgba(color);
}

function resolvedFor(id, overrides = {}) {
  const { theme, set, map } = fullTokenMap(id);
  for (const [name, value] of Object.entries(overrides)) map.set(name, value);
  const resolve = (name) => resolveValue(`var(--${name})`, map, theme.scheme);
  return { theme, set, map, resolve };
}

function fontsOf(set) {
  const body = set.fonts?.body ?? themeTokenDefaults.fonts.body;
  return { body, display: set.fonts?.display ?? body, mono: "geist-mono" };
}

function pixels(value) {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(value.trim());
  return match ? Number(match[1]) : value.trim() === "0" ? 0 : value;
}

function buttonLooks(set, surfaces, resolve, id) {
  const defined = (name) => set.components?.[name] !== undefined;
  const color = (name) => (defined(name) ? hex(resolve(name), `${id} --${name}`) : null);
  const pressed = defined("button-press-depth");
  const striped = defined("button-soft-stripe");
  const soft = (key) => {
    const stripe = color(`button-${key}-stripe`);
    const step = color(`button-${key}-step`);
    const paint = stripe ? { ...parsePaint(stripeFill(stripe, color(`button-${key}-stripe-light`))), color: stripe } : null;
    return {
      paint,
      fill: paint ? null : color("button-soft-fill"),
      ink: striped ? (color(`button-${key}-ink`) ?? color("button-soft-ink")) : null,
      shadow: stripe && step ? stepShadow(STEP_REST, step) : surfaces["button-soft-shadow"],
      pressShadow: pressed && step ? stepShadow(STEP_PRESSED, step) : null,
    };
  };
  return {
    pressDepth: pressed ? pixels(resolve("button-press-depth")) : null,
    filled: { shadow: surfaces["button-shadow"], pressShadow: pressed ? stepShadow(STEP_PRESSED, color("button-fill-step")) : null },
    ...Object.fromEntries(Object.entries(SOFT_BUTTONS).map(([variant, key]) => [variant, soft(key)])),
  };
}

function patternFile(image) {
  const svg = readFileSync(resolve(root, patternSource(image)), "utf8");
  const open = /<svg\b([^>]*)>/.exec(svg);
  if (!open) throw new Error(`${patternSource(image)} has no <svg> element`);
  const attribute = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(open[1])?.[1];
  const inner = svg
    .slice(open.index + open[0].length, svg.lastIndexOf("</svg>"))
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .replace(/>\s+</g, "><")
    .trim();
  const defs = /<defs>([\s\S]*?)<\/defs>/.exec(inner);
  return {
    viewBox: attribute("viewBox") ?? `0 0 ${attribute("width")} ${attribute("height")}`,
    defs: defs ? defs[1] : "",
    body: defs ? inner.replace(defs[0], "") : inner,
  };
}

export function renderPatterns() {
  const images = [...new Set(themes.map(({ id }) => themeTokens[id].pattern?.image).filter(Boolean))];
  const patterns = Object.fromEntries(images.map((image) => [image, patternFile(image)]));
  return [
    `export const themePatterns = ${JSON.stringify(patterns, null, 2)} as const;`,
    "",
    "export type ThemePatternImage = keyof typeof themePatterns;",
    "",
  ].join("\n");
}

function appTheme(id) {
  const { theme, set, map, resolve } = resolvedFor(id);
  const colorNames = [
    ...Object.keys(themeTokenDefaults.colors),
    ...Object.keys(derivedRules).filter((name) => !nonColorDerived.has(name)),
    ...Object.keys(set.palette ?? {}).filter((name) => parseRgba(resolve(name))),
  ];
  const colors = Object.fromEntries([...new Set(colorNames)].map((name) => [name, hex(resolve(name), `${id} --${name}`)]));
  const radii = Object.fromEntries(["r-control", "r-card", "r-sheet", "r-button", "r-field", "r-large"].map((name) => [name.slice(2), map.has(name) ? pixels(resolve(name)) : null]));
  const surfaces = Object.fromEntries([...Object.keys(themeTokenDefaults.surfaces), "surface-card"].map((name) => [name, resolve(name)]));
  const componentNames = new Set([...Object.keys(themeTokenDefaults.components), ...Object.keys(set.components ?? {})]);
  const rawComponents = { ...themeTokenDefaults.components, ...set.components };
  const components = Object.fromEntries(
    [...componentNames].map((name) => {
      if (name.endsWith("-font")) return [name, rawComponents[name]];
      const value = resolve(name);
      const color = parseRgba(value);
      return [name, color ? formatRgba(color) : value];
    }),
  );
  const sections = set.sections
    ? Object.fromEntries(
        Object.entries(set.sections).map(([name, section]) => {
          const scoped = resolvedFor(id, { section: section.section, "section-deep": section.deep });
          const values = { section: hex(section.section, name), "section-deep": hex(section.deep, name) };
          for (const [token] of sectionTokens(set)) values[token] = hex(scoped.resolve(token), `${id} ${name} --${token}`);
          return [name, values];
        }),
      )
    : null;
  const paints = Object.fromEntries(
    [...Object.keys(surfaces), ...componentNames]
      .map((name) => [name, resolve(name)])
      .filter(([, value]) => /gradient\(/.test(value))
      .map(([name, value]) => [name, parsePaint(value)]),
  );
  return {
    scheme: theme.scheme,
    fonts: fontsOf(set),
    displayTracking: resolve("display-tracking"),
    colors,
    radii,
    surfaces,
    components,
    paints,
    buttons: buttonLooks(set, surfaces, resolve, id),
    pattern: set.pattern ?? themeTokenDefaults.pattern,
    sections,
    scene: set.scene ?? null,
  };
}

function uniwindVariables(id) {
  const shape = appTheme(id);
  const { resolve } = resolvedFor(id);
  const families = Object.fromEntries(Object.entries(shape.fonts).map(([role, key]) => [role, themeFontFamilies[key].family]));
  const paintColor = (name) => parsePaint(resolve(name)).color ?? hex(resolve("bg"), `${id} --bg`);
  const buttonBody = parsePaint(resolve("button-fill")).layers.findLast((layer) => layer.type === "linear" && !layer.repeating);
  return [
    ...Object.entries(utilityColors).map(([name, token]) => [`--color-${name}`, hex(resolve(token), `${id} --${token}`)]),
    ["--color-surface-card", paintColor("surface-card")],
    ["--color-button-fill", paintColor("button-fill")],
    ["--button-fill", buttonBody ? linearGradientCss(buttonBody) : "none"],
    ...Object.entries(utilityRadii).map(([name, token]) => [`--radius-${name}`, resolve(token)]),
    ["--font-sans", `'${families.body}'`],
    ["--font-display", `'${families.display}'`],
    ["--font-mono", `'${families.mono}'`],
  ];
}

export function renderUniwindCss() {
  const variants = [
    ["light", themes.find((theme) => theme.scheme === "light").id],
    ["dark", DEFAULT_THEME],
    ...themes.map(({ id }) => [id, id]),
  ];
  const blocks = variants.map(([name, id]) => block(`@variant ${name}`, uniwindVariables(id), "    "));
  return `@layer theme {\n  :root {\n${blocks.join("\n")}\n  }\n}\n`;
}

function fontFiles() {
  return Object.fromEntries(
    Object.entries(themeFontFamilies).map(([key, font]) => [
      key,
      {
        family: font.family,
        weights: font.weights,
        files: Object.fromEntries(font.weights.map((weight) => [weight, `${font.files}-${weight}.ttf`])),
        licence: font.licence,
        ...(font.replaces ? { replaces: font.replaces } : {}),
      },
    ]),
  );
}

export function renderShapes() {
  const ids = themes.map(({ id }) => id);
  const shapes = Object.fromEntries(ids.map((id) => [id, appTheme(id)]));
  return [
    `export const themeIds = ${JSON.stringify(ids)} as const;`,
    "",
    "export type GeneratedThemeId = (typeof themeIds)[number];",
    "",
    `export const themeFonts = ${JSON.stringify(fontFiles(), null, 2)} as const;`,
    "",
    "export type ThemeFontKey = keyof typeof themeFonts;",
    "",
    `export const themeShapes = ${JSON.stringify(shapes, null, 2)} as const;`,
    "",
    "export type GeneratedThemeShape = (typeof themeShapes)[GeneratedThemeId];",
    "",
  ].join("\n");
}

export function renderIds() {
  return `${JSON.stringify(themes.map(({ id }) => id), null, 2)}\n`;
}

export function renderFonts() {
  return `${JSON.stringify(fontFiles(), null, 2)}\n`;
}

export function renderAll() {
  return {
    [outputs.web]: renderWebCss(),
    [outputs.uniwind]: renderUniwindCss(),
    [outputs.shapes]: renderShapes(),
    [outputs.ids]: renderIds(),
    [outputs.fonts]: renderFonts(),
    [outputs.patterns]: renderPatterns(),
  };
}

function main() {
  const check = process.argv.includes("--check");
  const stale = [];
  for (const [file, content] of Object.entries(renderAll())) {
    const path = resolve(root, file);
    let current = null;
    try {
      current = readFileSync(path, "utf8");
    } catch {
      current = null;
    }
    if (current === content) continue;
    if (check) stale.push(file);
    else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
      console.log(`wrote ${file}`);
    }
  }
  if (stale.length) {
    console.error(`Theme outputs are stale; run npm run themes:generate:\n${stale.map((file) => `  ${file}`).join("\n")}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
