const ROUTER_NAME = /router$/i;

export const NAV_TARGETS_MESSAGE =
  "A dynamic destination that was never prefetched keeps the old page on screen until the server answers. Use useNav or useNavTarget (hooks/use-nav-target.ts), or a <Link>.";

function isLiteral(node) {
  return node?.type === "Literal" || (node?.type === "TemplateLiteral" && node.expressions.length === 0);
}

const noDynamicPush = {
  meta: { type: "problem", schema: [], messages: { dynamic: NAV_TARGETS_MESSAGE } },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.computed) return;
        if (callee.object.type !== "Identifier" || !ROUTER_NAME.test(callee.object.name)) return;
        if (callee.property.name !== "push" && callee.property.name !== "replace") return;
        if (node.arguments[0] && !isLiteral(node.arguments[0])) context.report({ node, messageId: "dynamic" });
      },
    };
  },
};

export const navTargetsPlugin = { rules: { "no-dynamic-push": noDynamicPush } };
