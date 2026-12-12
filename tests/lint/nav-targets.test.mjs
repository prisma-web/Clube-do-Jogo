import { test } from "node:test";
import { RuleTester } from "eslint";
import { navTargetsPlugin } from "../../eslint/nav-targets.mjs";

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: "module" } });

test("no-dynamic-push", () => {
  ruleTester.run("no-dynamic-push", navTargetsPlugin.rules["no-dynamic-push"], {
    valid: [
      'router.push("/clubes")',
      "router.replace(`/clubes`, { scroll: false })",
      "router.back()",
      "nav.push(`/jogos/${id}`)",
      "list.push(item)",
    ],
    invalid: [
      { code: "router.push(`/jogos/${id}`)", errors: [{ messageId: "dynamic" }] },
      { code: "router.replace(href)", errors: [{ messageId: "dynamic" }] },
      { code: "appRouter.push(gameHref(id))", errors: [{ messageId: "dynamic" }] },
    ],
  });
});
