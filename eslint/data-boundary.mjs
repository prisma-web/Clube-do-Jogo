const DATA_SOURCE_WORDS = new Set([
  "supabase",
  "client",
  "database",
  "port",
  "realtime",
  "db",
  "sb",
  "account",
  "reader",
]);

const FORBIDDEN_METHODS = new Set(["from", "rpc", "channel"]);
const INDIRECT_CALLS = new Set(["bind", "call", "apply"]);

function unwrap(node) {
  let current = node;
  while (current) {
    if (
      current.type === "TSNonNullExpression" ||
      current.type === "TSAsExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "ChainExpression"
    ) {
      current = current.expression;
      continue;
    }
    if (current.type === "AwaitExpression") {
      current = current.argument;
      continue;
    }
    break;
  }
  return current;
}

function staticKey(node, computed) {
  if (!node) return null;
  if (!computed) return node.type === "Identifier" ? node.name : null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0]?.value?.cooked ?? null;
  return null;
}

function isCapitalizedClass(node) {
  const target = unwrap(node);
  if (!target) return false;
  if (target.type === "Identifier") return /^[A-Z]/.test(target.name);
  if (target.type === "MemberExpression") {
    const key = staticKey(target.property, target.computed);
    return typeof key === "string" && /^[A-Z]/.test(key);
  }
  return false;
}

function isDataSourceName(name) {
  if (!name) return false;
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((part) => DATA_SOURCE_WORDS.has(part));
}

function findVariable(scope, name) {
  let current = scope;
  while (current) {
    const found = current.set.get(name);
    if (found) return found;
    current = current.upper;
  }
  return null;
}

function messageFor(method, where, remedy) {
  if (method === "from") return `No table access in ${where}. ${remedy}`;
  if (method === "rpc") return `No direct RPC call in ${where}. ${remedy}`;
  return `No direct realtime channel in ${where}. Subscribe through DataPort: port.realtime.watch(bindings, listener).`;
}

const noDirectAccess = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: {
          where: { type: "string" },
          remedy: { type: "string" },
        },
        required: ["where", "remedy"],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { where, remedy } = context.options[0];
    const dataVars = new WeakSet();
    const storageVars = new WeakSet();
    const reportedMembers = new WeakSet();

    function variableOf(node, name) {
      return findVariable(context.sourceCode.getScope(node), name);
    }

    function markData(node, name) {
      const variable = variableOf(node, name);
      if (!variable) return;
      storageVars.delete(variable);
      dataVars.add(variable);
    }

    function markStorage(node, name) {
      const variable = variableOf(node, name);
      if (!variable || dataVars.has(variable)) return;
      storageVars.add(variable);
    }

    function isStorageObject(node) {
      const target = unwrap(node);
      if (!target) return false;
      if (target.type === "MemberExpression") return staticKey(target.property, target.computed) === "storage";
      if (target.type === "Identifier") {
        const variable = variableOf(target, target.name);
        return Boolean(variable && storageVars.has(variable));
      }
      return false;
    }

    function isDataSource(node) {
      const target = unwrap(node);
      if (!target) return false;
      if (target.type === "Identifier") {
        const variable = variableOf(target, target.name);
        if (variable && storageVars.has(variable)) return false;
        return isDataSourceName(target.name) || Boolean(variable && dataVars.has(variable));
      }
      if (target.type === "MemberExpression") {
        const key = staticKey(target.property, target.computed);
        if (key === "storage") return false;
        if (key && isDataSourceName(key)) return true;
        return isDataSource(target.object);
      }
      if (target.type === "CallExpression") return isDataSource(target.callee);
      return false;
    }

    function report(node, method) {
      context.report({ node, message: messageFor(method, where, remedy) });
    }

    function checkMemberTarget(member, reportNode) {
      const method = staticKey(member.property, member.computed);
      if (!method || !FORBIDDEN_METHODS.has(method)) return false;
      if (isCapitalizedClass(member.object)) return false;
      if (method === "from" && isStorageObject(member.object)) return false;
      reportedMembers.add(member);
      report(reportNode, method);
      return true;
    }

    function checkPattern(pattern, source, sourceIsData) {
      if (!pattern || pattern.type !== "ObjectPattern") return;
      for (const prop of pattern.properties) {
        if (prop.type !== "Property") continue;
        const key = staticKey(prop.key, prop.computed);
        if (!key) continue;
        if (FORBIDDEN_METHODS.has(key)) {
          if (sourceIsData && !(key === "from" && source && isStorageObject(source))) {
            report(prop, key);
          }
          continue;
        }
        const hasDefault = prop.value?.type === "AssignmentPattern";
        const defaultIsData = hasDefault && isDataSource(prop.value.right);
        const value = hasDefault ? prop.value.left : prop.value;
        if (value?.type === "ObjectPattern") {
          const nextIsData = key === "storage" && sourceIsData && !hasDefault ? false : isDataSourceName(key) || sourceIsData || defaultIsData;
          checkPattern(value, null, nextIsData);
        } else if (value?.type === "Identifier") {
          if (key === "storage" && sourceIsData && !hasDefault) markStorage(value, value.name);
          else if (defaultIsData || isDataSourceName(key) || (sourceIsData && (key === "database" || key === "realtime"))) markData(value, value.name);
        }
      }
    }

    return {
      VariableDeclarator(node) {
        if (!node.init) return;
        const sourceIsData = isDataSource(node.init);
        const sourceIsStorage = isStorageObject(node.init);
        if (node.id.type === "Identifier") {
          if (sourceIsStorage) markStorage(node.id, node.id.name);
          else if (sourceIsData) markData(node.id, node.id.name);
        } else if (node.id.type === "ObjectPattern") {
          checkPattern(node.id, node.init, sourceIsData);
        }
      },
      AssignmentExpression(node) {
        const sourceIsData = isDataSource(node.right);
        const sourceIsStorage = isStorageObject(node.right);
        if (node.left.type === "Identifier") {
          if (sourceIsStorage) markStorage(node.left, node.left.name);
          else if (sourceIsData) markData(node.left, node.left.name);
          else {
            const variable = variableOf(node.left, node.left.name);
            if (variable) storageVars.delete(variable);
          }
        } else if (node.left.type === "ObjectPattern") {
          checkPattern(node.left, node.right, sourceIsData);
        }
      },
      CallExpression(node) {
        const callee = unwrap(node.callee);
        if (!callee || callee.type !== "MemberExpression") return;
        if (checkMemberTarget(callee, node)) return;
        const indirect = staticKey(callee.property, callee.computed);
        if (!indirect || !INDIRECT_CALLS.has(indirect)) return;
        const inner = unwrap(callee.object);
        if (inner?.type === "MemberExpression") checkMemberTarget(inner, node);
      },
      "MemberExpression:exit"(node) {
        if (reportedMembers.has(node)) return;
        const method = staticKey(node.property, node.computed);
        if (!method || !FORBIDDEN_METHODS.has(method)) return;
        if (isCapitalizedClass(node.object)) return;
        if (method === "from" && isStorageObject(node.object)) return;
        if (!isDataSource(node.object)) return;
        report(node, method);
      },
    };
  },
};

export const dataBoundaryPlugin = {
  rules: {
    "no-direct-access": noDirectAccess,
  },
};
