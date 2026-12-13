const NOT_A_CLASS = ":not([callee.object.name=/^[A-Z]/]):not([callee.object.property.name=/^[A-Z]/])";

export const TABLE_ACCESS_SELECTOR = [
  "CallExpression[callee.type='MemberExpression'][callee.property.name='from']",
  NOT_A_CLASS,
  ":not([callee.object.property.name='storage'])",
  ":matches([arguments.0.type='Literal'], [arguments.0.type='TemplateLiteral'], [callee.object.name=/supabase|client/i], [callee.object.property.name=/supabase|client/i], [callee.object.callee.property.name='schema'])",
].join("");

export const RPC_CALL_SELECTOR = `CallExpression[callee.type='MemberExpression'][callee.property.name='rpc']${NOT_A_CLASS}`;

export const CHANNEL_CALL_SELECTOR = `CallExpression[callee.type='MemberExpression'][callee.property.name='channel']${NOT_A_CLASS}`;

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
