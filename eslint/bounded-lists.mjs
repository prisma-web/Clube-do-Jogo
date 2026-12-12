import path from "node:path";

const CONSTANT = /^[A-Z][A-Z0-9_]*$/;
const OBJECT_READERS = new Set(["keys", "values", "entries"]);

export const BOUNDED_LISTS_MESSAGE =
  "Rendering an array with .map() mounts every item at once. Render data lists with PageList, ScreenList or ListScreen (FlashList, src/ui/screen.tsx); wrap a list that is small by design in bounded(items, max) from @/ui/bounded.";

function lastName(node) {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") return node.property.name;
  return null;
}

function isConstantRef(node) {
  if (!node) return false;
  if (node.type === "Literal") return typeof node.value === "number";
  const name = lastName(node);
  return name !== null && CONSTANT.test(name);
}

function isFixedLengthObject(node) {
  return (
    node?.type === "ObjectExpression" &&
    node.properties.some((property) => property.type === "Property" && !property.computed && property.key.type === "Identifier" && property.key.name === "length" && isConstantRef(property.value))
  );
}

function unwrap(node) {
  let current = node;
  while (current && (current.type === "TSAsExpression" || current.type === "TSNonNullExpression" || current.type === "TSSatisfiesExpression" || current.type === "ChainExpression")) current = current.expression;
  return current;
}

export function isBoundedSource(source) {
  const node = unwrap(source);
  if (!node) return false;
  if (node.type === "ArrayExpression") return true;
  if (isConstantRef(node)) return true;
  if (node.type !== "CallExpression") return false;
  const callee = unwrap(node.callee);
  if (callee.type === "Identifier") return callee.name === "bounded";
  if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return false;
  const method = callee.property.name;
  const owner = unwrap(callee.object);
  if (owner.type === "Identifier" && owner.name === "Array" && method === "from") return isFixedLengthObject(node.arguments[0]) || isBoundedSource(node.arguments[0]);
  if (owner.type === "Identifier" && owner.name === "Object" && OBJECT_READERS.has(method)) return isConstantRef(node.arguments[0]);
  if (method === "slice") return node.arguments.length === 2 && isConstantRef(node.arguments[1]) && (node.arguments[0].type === "Literal" || isConstantRef(node.arguments[0]));
  if (method === "filter" || method === "toSorted" || method === "toReversed") return isBoundedSource(callee.object);
  return false;
}

function isJsx(node) {
  const value = unwrap(node);
  if (!value) return false;
  if (value.type === "JSXElement" || value.type === "JSXFragment") return true;
  if (value.type === "ConditionalExpression") return isJsx(value.consequent) || isJsx(value.alternate);
  if (value.type === "LogicalExpression") return isJsx(value.right);
  return false;
}

function returnsJsx(fn) {
  if (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression") return false;
  if (fn.body.type !== "BlockStatement") return isJsx(fn.body);
  const pending = [...fn.body.body];
  while (pending.length) {
    const statement = pending.pop();
    if (!statement) continue;
    if (statement.type === "ReturnStatement" && isJsx(statement.argument)) return true;
    if (statement.type === "BlockStatement") pending.push(...statement.body);
    else if (statement.type === "IfStatement") pending.push(statement.consequent, statement.alternate);
    else if (statement.type === "ReturnStatement" || statement.type === "ExpressionStatement" || statement.type === "VariableDeclaration") continue;
    else if ("body" in statement && statement.body && statement.body.type === "BlockStatement") pending.push(statement.body);
  }
  return false;
}

export function isRenderedMap(node) {
  const callee = node.callee;
  return callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier" && callee.property.name === "map" && node.arguments.length > 0 && returnsJsx(node.arguments[0]);
}

const boundedListsRule = {
  meta: {
    type: "problem",
    docs: { description: "Data lists in the app render through a virtualized list; only lists that are small by design may render with .map()." },
    schema: [{ type: "object", properties: { baseline: { type: "object", additionalProperties: { type: "integer", minimum: 1 } } }, additionalProperties: false }],
    messages: {
      unbounded: BOUNDED_LISTS_MESSAGE,
      overBaseline: `${BOUNDED_LISTS_MESSAGE} This file predates the rule with {{baseline}} such .map() calls and now has {{count}}.`,
    },
  },
  create(context) {
    const baseline = context.options[0]?.baseline ?? {};
    const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");
    const allowed = baseline[file] ?? 0;
    const found = [];
    return {
      CallExpression(node) {
        if (isRenderedMap(node) && !isBoundedSource(node.callee.object)) found.push(node);
      },
      "Program:exit"() {
        if (found.length <= allowed) return;
        for (const node of found) {
          if (allowed) context.report({ node: node.callee.property, messageId: "overBaseline", data: { baseline: String(allowed), count: String(found.length) } });
          else context.report({ node: node.callee.property, messageId: "unbounded" });
        }
      },
    };
  },
};

export const boundedListsPlugin = { rules: { "bounded-lists": boundedListsRule } };
