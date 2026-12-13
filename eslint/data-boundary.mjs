const NOT_A_CLASS = ":not([callee.object.name=/^[A-Z]/]):not([callee.object.property.name=/^[A-Z]/])";

function memberProp(name) {
  return `:matches([callee.computed=false][callee.property.name='${name}'], [callee.computed=true][callee.property.type='Literal'][callee.property.value='${name}'], [callee.computed=true][callee.property.type='TemplateLiteral'][callee.property.expressions.length=0][callee.property.quasis.0.value.cooked='${name}'])`;
}

function patternProp(name) {
  return `ObjectPattern > Property:matches([computed=false][key.name='${name}'], [key.type='Literal'][key.value='${name}'], [key.type='TemplateLiteral'][key.expressions.length=0][key.quasis.0.value.cooked='${name}'])`;
}

function sourceAttr(attr) {
  return `:matches([${attr}.name=/supabase|client|database|port|realtime|^db$/i], [${attr}.property.name=/supabase|client|database|port|realtime|^db$/i], [${attr}.callee.name=/client|supabase|port|account|reader/i], [${attr}.callee.property.name=/client|supabase|port|account|reader/i], [${attr}.expression.name=/supabase|client|database|port|realtime|^db$/i], [${attr}.expression.property.name=/supabase|client|database|port|realtime|^db$/i])`;
}

function destructureSelector(name, requireDataSource) {
  const prop = patternProp(name);
  if (!requireDataSource) return `:matches(VariableDeclarator > ${prop}, AssignmentExpression > ${prop})`;
  return [
    `VariableDeclarator${sourceAttr("init")} > ${prop}`,
    `AssignmentExpression${sourceAttr("right")} > ${prop}`,
    `VariableDeclarator > ObjectPattern > Property[key.name=/^(database|realtime)$/] > ${prop}`,
    `AssignmentExpression > ObjectPattern > Property[key.name=/^(database|realtime)$/] > ${prop}`,
  ].join(", ");
}

export const TABLE_ACCESS_SELECTOR = [
  `CallExpression[callee.type='MemberExpression']${memberProp("from")}${NOT_A_CLASS}:not([callee.object.property.name='storage'])`,
  destructureSelector("from", true),
].join(", ");

export const RPC_CALL_SELECTOR = [
  `CallExpression[callee.type='MemberExpression']${memberProp("rpc")}${NOT_A_CLASS}`,
  destructureSelector("rpc", false),
].join(", ");

export const CHANNEL_CALL_SELECTOR = [
  `CallExpression[callee.type='MemberExpression']${memberProp("channel")}${NOT_A_CLASS}`,
  destructureSelector("channel", true),
].join(", ");

export function dataBoundaryRules(where, remedy) {
  return [
    { selector: TABLE_ACCESS_SELECTOR, message: `No table access in ${where}. ${remedy}` },
    { selector: RPC_CALL_SELECTOR, message: `No direct RPC call in ${where}. ${remedy}` },
    {
      selector: CHANNEL_CALL_SELECTOR,
      message: `No direct realtime channel in ${where}. Subscribe through DataPort: port.realtime.watch(bindings, listener).`,
    },
  ];
}
