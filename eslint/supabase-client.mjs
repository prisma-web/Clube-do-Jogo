import { posix } from "node:path";

const SOURCES = [
  { module: /^@supabase\//, allowed: () => false },
  { module: /\/apps\/web\/src\/lib\/supabase\/(client|browser|legacy-port)$/, allowed: (name) => name === "createDataPort" },
  { module: /\/apps\/web\/src\/lib\/supabase\/bearer$/, allowed: (name) => name === "bearerToken" },
  { module: /\/apps\/mobile\/src\/platform(\/supabase)?$/, allowed: (name) => !/^(\*|default|getMobile\w*SupabaseClient)$/.test(name) },
  { module: /^@clube-do-jogo\/data(\/(port|club-scope))?$/, allowed: (name) => !/^(\*|createSupabase\w+Port|createClubScopedClient)$/.test(name) },
];

function resolveModule(source, filename) {
  const appRoot = /^.*\/apps\/(web|mobile)\/src(?=\/)/.exec(filename)?.[0];
  let path = source;
  if (appRoot && source.startsWith("@/")) path = posix.join(appRoot, source.slice(1));
  else if (source.startsWith(".")) path = posix.resolve(posix.dirname(filename), source);
  return path.replace(/\/+$/, "").replace(/\.[cm]?[jt]sx?$/, "").replace(/\/index$/, "");
}

function literalPath(node) {
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return typeof node.value === "string" ? node.value : null;
}

const REMEDY =
  "Use the DataPort: createDataPort(clubId) on the web, getMobileDataPort(clubId) in the app, session.dataPort(clubId) in packages/client. Server code uses lib/supabase/server or lib/supabase/admin, which follow the backend. In Cloudflare mode a Supabase client reads stale data and writes to a frozen database.";

function nameOf(node) {
  return node.type === "Identifier" ? node.name : String(node.value);
}

const noSupabaseClient = {
  meta: { type: "problem", schema: [] },
  create(context) {
    function check(node, source, names) {
      const path = resolveModule(source, context.filename);
      const entry = SOURCES.find(({ module }) => module.test(path));
      if (!entry) return;
      for (const name of names) {
        if (!entry.allowed(name)) context.report({ node, message: `No Supabase client here (${name} from ${source}). ${REMEDY}` });
      }
    }

    return {
      ImportDeclaration(node) {
        if (node.importKind === "type") return;
        check(
          node,
          node.source.value,
          node.specifiers
            .filter((specifier) => specifier.importKind !== "type")
            .map((specifier) => {
              if (specifier.type === "ImportSpecifier") return nameOf(specifier.imported);
              return specifier.type === "ImportDefaultSpecifier" ? "default" : "*";
            }),
        );
      },
      ExportNamedDeclaration(node) {
        if (!node.source || node.exportKind === "type") return;
        check(node, node.source.value, node.specifiers.filter((specifier) => specifier.exportKind !== "type").map((specifier) => nameOf(specifier.local)));
      },
      ExportAllDeclaration(node) {
        if (node.exportKind !== "type") check(node, node.source.value, ["*"]);
      },
      ImportExpression(node) {
        const source = literalPath(node.source);
        if (source === null) context.report({ node, message: `import() needs a literal path here, so this rule can tell that it loads no Supabase client. ${REMEDY}` });
        else check(node, source, ["*"]);
      },
    };
  },
};

export const supabaseClientPlugin = { rules: { "no-supabase-client": noSupabaseClient } };

export const SUPABASE_CLIENT_ALLOWED = {
  adapters: ["apps/web/src/lib/supabase/{client,browser,legacy-port,server,admin,bearer}.ts", "apps/web/src/lib/web-session.ts", "apps/mobile/src/platform/{index,supabase,api-transport}.ts"],
  server: ["apps/web/src/proxy.ts", "apps/web/src/lib/{neon-server,rate-limit}.ts"],
  legacyAuth: [
    "apps/web/src/app/conta/seguranca/page.tsx",
    "apps/web/src/app/recuperar-senha/page.tsx",
    "apps/web/src/app/verificar/page.tsx",
    "apps/web/src/components/password-auth-screen.tsx",
    "apps/mobile/src/areas/account/SecurityScreen.tsx",
    "apps/mobile/src/areas/auth/{AuthCallbackScreen,EntrarScreen,RecoveryScreen,VerifyScreen}.tsx",
    "apps/mobile/src/areas/auth/oauth.ts",
    "apps/mobile/src/boot/{app-provider.tsx,mobile-auth.ts}",
    "apps/mobile/src/state/notification-bridge.tsx",
  ],
};
