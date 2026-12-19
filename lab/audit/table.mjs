export function parseStepTable(source) {
  const body = /^lab_steps=\(\n([\s\S]*?)\n\)$/m.exec(source)?.[1];
  if (body === undefined) throw Error("the step table has no lab_steps list");
  return body.split("\n").map((line) => {
    const entry = /^ {2}'([a-z0-9-]+) ([^']+)'$/.exec(line);
    if (!entry) throw Error(`unreadable step "${line}"`);
    return { label: entry[1], command: entry[2] };
  });
}
