import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { BOUNDED_LISTS_BASELINE } from "./eslint/bounded-lists-baseline.mjs";
import { boundedListsPlugin } from "./eslint/bounded-lists.mjs";
import { dataBoundaryPlugin } from "./eslint/data-boundary.mjs";
import { navTargetsPlugin } from "./eslint/nav-targets.mjs";
import { noUnnecessaryCommentsPlugin } from "./eslint/no-unnecessary-comments.mjs";
import { SUPABASE_CLIENT_ALLOWED, supabaseClientPlugin } from "./eslint/supabase-client.mjs";

const SOURCE_EXT = "{ts,tsx,mts,cts,js,jsx,mjs,cjs}";
const ALL_SOURCE_FILES = `**/*.${SOURCE_EXT}`;
const MAX_DEPTH = 12;

function escapesRoot(depth, rest = "") {
  return `^(\\./)?(\\.\\./){${depth + 1}}${rest}`;
}

function perDepth(root, buildPatterns, fileName = `*.${SOURCE_EXT}`) {
  return Array.from({ length: MAX_DEPTH + 1 }, (_, depth) => {
    const restrictions = buildPatterns(depth);
    return {
      files: [`${root}/${"*/".repeat(depth)}${fileName}`],
      rules: {
        "no-restricted-imports": ["error", Array.isArray(restrictions) ? { patterns: restrictions } : restrictions],
      },
    };
  });
}

function domainImports(depth, { tests = false } = {}) {
  return [
    {
      regex: escapesRoot(depth),
      message: "packages/domain must not import outside itself by path. Platform code belongs in apps/web or apps/mobile.",
    },
    {
      regex: "^(?![./]|node:)",
      message: "packages/domain has no dependencies. Supabase/data access goes in packages/data; React, Next and Expo code in apps/web or apps/mobile.",
    },
    ...(tests ? [] : [noNodeInPackageSource]),
  ];
}

function dataImports(depth, { tests = false } = {}) {
  return [
    {
      regex: escapesRoot(depth),
      message: "packages/data must not import outside itself by path. Use @clube-do-jogo/domain; platform code belongs in apps/web or apps/mobile.",
    },
    {
      regex: "^(?![./]|node:|@clube-do-jogo/domain(/|$)|@supabase/(supabase-js|postgrest-js)$)",
      message: "packages/data may import only @clube-do-jogo/domain, @supabase/supabase-js and @supabase/postgrest-js (its package.json). Next, React Native and Expo code belongs in apps/web or apps/mobile.",
    },
    ...(tests ? [] : [noNodeInPackageSource]),
  ];
}

const noNodeInPackageSource = {
  regex: "^node:",
  message: "Both apps bundle this package, so Node built-ins are allowed only in *.test.ts. Node-only code goes in apps/web/src/lib or scripts.",
};

const SKIPPED_CALL_SELECTOR = "ChainExpression > CallExpression[optional=true] > CallExpression.arguments";

const webImportsApps = "The web must not import apps/. Move shared code to packages/domain or packages/data.";

function appBoundaryPatterns(app, depth) {
  return [
    {
      regex: escapesRoot(depth, "web/"),
      message: `${app} must not import apps/web. Move shared code to packages/domain, packages/data or packages/client and import it by name.`,
    },
    {
      regex: escapesRoot(depth + 1, "packages/"),
      message: "Import shared packages by name (@clube-do-jogo/domain, @clube-do-jogo/data, @clube-do-jogo/client), not by path.",
    },
  ];
}

const boundaryConfigs = [
  ...perDepth("packages/domain", (depth) => domainImports(depth)),
  ...perDepth("packages/domain", (depth) => domainImports(depth, { tests: true }), "*.test.ts"),
  ...perDepth("packages/data", (depth) => dataImports(depth)),
  ...perDepth("packages/data", (depth) => dataImports(depth, { tests: true }), "*.test.ts"),

  ...["apps/mobile"].flatMap((app) => [
    ...perDepth(app, (depth) => appBoundaryPatterns(app, depth)),
    ...["areas", "components"].flatMap((folder) =>
      perDepth(`${app}/src/${folder}`, (depth) => ({
        patterns: appBoundaryPatterns(app, depth + 2),
        paths: [
          {
            name: "@/ui/feedback",
            importNames: ["SkeletonHold"],
            message: "Loading states go through one primitive so content reveals the same way everywhere: use Reveal, useReveal or QueryState from @/ui/feedback instead of SkeletonHold.",
          },
        ],
      })),
    ),
    {
      files: [`${app}/**/*.${SOURCE_EXT}`],
      plugins: { data: dataBoundaryPlugin },
      rules: {
        "data/no-direct-access": ["error", { where: "the app", remedy: "Add or use a DataClient method in packages/data/src/client.ts." }],
        "no-restricted-syntax": ["error", {
          selector: SKIPPED_CALL_SELECTOR,
          message: "An optional call skips its arguments when the callee is missing (`onOpen?.(open())` never calls open()). Call it first, then pass the result.",
        }],
      },
    },
  ]),
  ...perDepth("packages/client", (depth) => [
    {
      regex: escapesRoot(depth),
      message: "packages/client must not import outside itself by path. Import @clube-do-jogo/domain and @clube-do-jogo/data by name.",
    },
  ]),
  {
    files: [`packages/client/**/*.${SOURCE_EXT}`],
    plugins: { data: dataBoundaryPlugin },
    rules: {
      "data/no-direct-access": ["error", { where: "packages/client", remedy: "Add or use a DataClient method in packages/data/src/client.ts." }],
    },
  },

  ...perDepth("apps/web/src", (depth) => [
    { regex: escapesRoot(depth + 2, "apps/"), message: webImportsApps },
    { regex: escapesRoot(depth + 1, "mobile/"), message: webImportsApps },
    { regex: "^@clube-do-jogo/mobile(/|$)", message: webImportsApps },
    {
      regex: "^next/navigation$",
      importNames: ["useRouter"],
      message: "Use useAppRouter (hooks/use-app-router.ts): the app owns the scroll, and Next would reset it later.",
    },
    {
      regex: escapesRoot(depth + 2, "packages/"),
      message: "Import shared packages by name (@clube-do-jogo/domain, @clube-do-jogo/data), not by path.",
    },
  ]),
  {
    files: [`apps/web/src/app/**/*.${SOURCE_EXT}`, `apps/web/src/components/**/*.${SOURCE_EXT}`, `apps/web/src/hooks/**/*.${SOURCE_EXT}`],
    ignores: ["apps/web/src/app/api/**"],
    plugins: { data: dataBoundaryPlugin },
    rules: {
      "data/no-direct-access": ["error", {
        where: "web UI",
        remedy: "Use useApp().dataClient or a packages/data function over createDataPort(clubId).database; server-only queries go in apps/web/src/app/api.",
      }],
    },
  },
  {
    files: [`apps/web/src/**/*.${SOURCE_EXT}`, `apps/mobile/src/**/*.${SOURCE_EXT}`, `packages/client/src/**/*.${SOURCE_EXT}`],
    ignores: Object.values(SUPABASE_CLIENT_ALLOWED).flat(),
    plugins: { supabase: supabaseClientPlugin },
    rules: { "supabase/no-supabase-client": "error" },
  },
];

export const BOUNDED_LISTS_FILES = ["apps/mobile/src/areas/**/*.tsx", "apps/mobile/src/components/**/*.tsx"];

const boundedListsConfigs = [
  {
    files: BOUNDED_LISTS_FILES,
    plugins: { lists: boundedListsPlugin },
    rules: {
      "lists/bounded-lists": ["error", { baseline: BOUNDED_LISTS_BASELINE }],
    },
  },
];

const navTargetsConfigs = [
  {
    files: [`apps/web/src/app/**/*.${SOURCE_EXT}`, `apps/web/src/components/**/*.${SOURCE_EXT}`, `apps/web/src/lib/**/*.${SOURCE_EXT}`],
    plugins: { nav: navTargetsPlugin },
    rules: {
      "nav/no-dynamic-push": "error",
    },
  },
];

const noUnnecessaryCommentsConfigs = [
  {
    files: [ALL_SOURCE_FILES],
    plugins: { local: noUnnecessaryCommentsPlugin },
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.css"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/css",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.sql"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/sql",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.{yml,yaml}"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/yaml",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.sh"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/shell",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.tla"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/tla",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
];

const RULE_SOURCES = ["package-lock.json", "eslint.config.mjs", ...readdirSync(new URL("eslint/", import.meta.url), { recursive: true }).filter((name) => name.endsWith(".mjs")).sort().map((name) => `eslint/${name}`)];
const rulesHash = createHash("sha256");
for (const path of RULE_SOURCES) rulesHash.update(`${path}\0`).update(readFileSync(new URL(path, import.meta.url))).update("\0");
const cacheKey = { settings: { rulesHash: rulesHash.digest("hex") } };

const withoutCheckoutPaths = ({ settings, ...config }) => (settings ? { ...config, settings: { react: settings.react } } : config);

const eslintConfig = defineConfig([
  cacheKey,
  {
    files: [ALL_SOURCE_FILES],
    extends: [nextVitals.map(withoutCheckoutPaths), nextTs],
    settings: { next: { rootDir: "apps/web/" } },
  },
  {
    files: [ALL_SOURCE_FILES],
    rules: {
      "@next/next/no-img-element": "off",
      "react/no-unstable-nested-components": ["error", { allowAsProps: true }],
    },
  },
  {
    files: ["apps/mobile/**/*.tsx"],
    rules: {
      "jsx-a11y/alt-text": "off",
    },
  },
  {
    files: ["tests/sql/**/*.ts", "packages/catalog-sources/src/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["apps/mobile/metro.config.js", "apps/mobile/src/ui/icons.gen.ts"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  ...boundaryConfigs,
  ...boundedListsConfigs,
  ...navTargetsConfigs,
  ...noUnnecessaryCommentsConfigs,
  globalIgnores([
    "**/.next/**",
    "**/.next-*/**",
    "out/**",
    "build/**",
    "coverage/**",
    "test-results/**",
    "playwright-report/**",
    "evidence/**",
    "state/**",
    "supabase/.temp/**",
    ".vercel/**",
    ".claude/**",
    "**/next-env.d.ts",
    ".local/**",
    "apps/mobile/expo-env.d.ts",
    "apps/mobile/.expo/**",
    "apps/mobile/dist/**",
    "apps/mobile/android/**",
    "apps/mobile/ios/**",
    "apps/mobile/src/uniwind-types.d.ts",
  ]),
]);

export default eslintConfig;
