import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { BOUNDED_LISTS_BASELINE } from "./eslint/bounded-lists-baseline.mjs";
import { boundedListsPlugin } from "./eslint/bounded-lists.mjs";
import { navTargetsPlugin } from "./eslint/nav-targets.mjs";
import { noUnnecessaryCommentsPlugin } from "./eslint/no-unnecessary-comments.mjs";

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
      regex: "^(?![./]|node:|@clube-do-jogo/domain(/|$)|@supabase/supabase-js$)",
      message: "packages/data may import only @clube-do-jogo/domain and @supabase/supabase-js (its package.json). Next, React Native and Expo code belongs in apps/web or apps/mobile.",
    },
    ...(tests ? [] : [noNodeInPackageSource]),
  ];
}

const noNodeInPackageSource = {
  regex: "^node:",
  message: "Both apps bundle this package, so Node built-ins are allowed only in *.test.ts. Node-only code goes in apps/web/src/lib or scripts.",
};

const TABLE_ACCESS_SELECTOR = [
  "CallExpression[callee.type='MemberExpression'][callee.property.name='from']",
  ":not([callee.object.name=/^[A-Z]/])",
  ":not([callee.object.property.name=/^[A-Z]/])",
  ":not([callee.object.property.name='storage'])",
  ":matches([arguments.0.type='Literal'], [arguments.0.type='TemplateLiteral'], [callee.object.name=/supabase|client/i], [callee.object.property.name=/supabase|client/i], [callee.object.callee.property.name='schema'])",
].join("");

const SKIPPED_CALL_SELECTOR = "ChainExpression > CallExpression[optional=true] > CallExpression.arguments";

const TABLE_ACCESS_PREDATING_RULE = [
  "apps/web/src/app/c/\\[slug\\]/configuracoes/page.tsx",
  "apps/web/src/app/c/\\[slug\\]/convites/page.tsx",
  "apps/web/src/app/c/\\[slug\\]/loja/page.tsx",
  "apps/web/src/components/club/members-tab.tsx",
  "apps/web/src/app/c/\\[slug\\]/moderacao/page.tsx",
  "apps/web/src/app/conta/page.tsx",
  "apps/web/src/components/club/voting-tab.tsx",
  "apps/web/src/components/account-data-controls.tsx",
  "apps/web/src/components/app-provider.tsx",
  "apps/web/src/components/club-game-admin-dialog.tsx",
  "apps/web/src/components/club-plan-panel.tsx",
  "apps/web/src/components/club-provider.tsx",
  "apps/web/src/components/club/club-art.tsx",
  "apps/web/src/components/club/club-picture-settings.tsx",
  "apps/web/src/components/club/club-sheets.tsx",
  "apps/web/src/components/diary/platforms-sheet.tsx",
  "apps/web/src/components/diary/profile-preview-banner.tsx",
  "apps/web/src/components/game/game-wheel.tsx",
  "apps/web/src/components/goty/goty-club-card.tsx",
  "apps/web/src/components/notes/cycle-note-snapshots.tsx",
  "apps/web/src/components/notes/use-cycle-periods.ts",
  "apps/web/src/components/notes/use-game-notes.ts",
  "apps/web/src/components/notifications/notification-center.tsx",
  "apps/web/src/components/progress-list.tsx",
  "apps/web/src/components/purchase-history.tsx",
  "apps/web/src/components/quick-voting-deck.tsx",
];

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
            importNames: ["SkeletonHold", "useDelayedFlag"],
            message: "Loading states go through one primitive so content reveals the same way everywhere: use Reveal, useReveal (with Arrival) or QueryState from @/ui/feedback instead of SkeletonHold and useDelayedFlag.",
          },
        ],
      })),
    ),
    {
      files: [`${app}/**/*.${SOURCE_EXT}`],
      ignores: TABLE_ACCESS_PREDATING_RULE,
      rules: {
        "no-restricted-syntax": ["error", {
          selector: TABLE_ACCESS_SELECTOR,
          message: "No table access in the app. Add or use a DataClient method in packages/data/src/client.ts.",
        }, {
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
    rules: {
      "no-restricted-syntax": ["error", {
        selector: TABLE_ACCESS_SELECTOR,
        message: "No table access in packages/client. Add or use a DataClient method in packages/data/src/client.ts.",
      }],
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
    ignores: ["apps/web/src/app/api/**", ...TABLE_ACCESS_PREDATING_RULE],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: TABLE_ACCESS_SELECTOR,
        message: "No table access in web UI. Use useApp().dataClient (DataClient in packages/data/src/client.ts); server-only queries go in apps/web/src/app/api.",
      }],
    },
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
    files: [
      "**/*.sh",
      ".agents/skills/verify-clube-do-jogo-mobile/scripts/verify-mobile",
      ".agents/skills/verify-clube-do-jogo-mobile/scripts/test-verify-mobile",
      ".agents/skills/verify-clube-do-jogo-web/scripts/verify-clube-do-jogo-web",
    ],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/shell",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
  {
    files: ["**/*.tla", ".agents/skills/formal-verify-pending-notes-mobile/model/*.cfg"],
    plugins: { local: noUnnecessaryCommentsPlugin },
    language: "local/tla",
    rules: {
      "local/no-unnecessary-comments": "error",
    },
  },
];

const eslintConfig = defineConfig([
  {
    files: [ALL_SOURCE_FILES],
    extends: [nextVitals, nextTs],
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
    ".agents/**/.cache/**",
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
