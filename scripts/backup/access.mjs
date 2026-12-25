import { readFile } from "node:fs/promises";

const ACCESS_SQL = new URL("./access.sql", import.meta.url);
const ident = (name) => `"${name.replaceAll('"', '""')}"`;
const literal = (text) => `E'${text.replaceAll("\\", "\\\\").replaceAll("'", "''")}'`;
const roleSql = (name) => (name === "PUBLIC" ? "PUBLIC" : name === "@db" ? "CURRENT_USER" : ident(name));
const equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
  return value;
}

export const accessQuery = async () => `SET LOCAL search_path TO '';\n${await readFile(ACCESS_SQL, "utf8")}`;

export function parseAccess(text) {
  const access = JSON.parse(text);
  if (access?.version !== 1 || !access.roles || !access.memberships || !access.rowSecurity || !access.objects?.length || !access.defaults?.length)
    throw new Error("O retrato das permissões está vazio ou num formato desconhecido.");
  return access;
}

const attempt = (sql, label) =>
  `DO $attempt$ BEGIN ${sql} EXCEPTION WHEN insufficient_privilege OR undefined_object THEN RAISE WARNING 'sem permissão: %', ${literal(label)}; END $attempt$;`;

function settingChanges(label, target, wanted, current, serverRoles) {
  return [...new Set([...Object.keys(wanted), ...Object.keys(current)])].sort().flatMap((key) => {
    if (wanted[key] === current[key]) return [];
    const name = key.split(".").map(ident).join(".");
    const change = key in wanted
      ? `DECLARE previous text := current_setting(${literal(key)}, true); BEGIN PERFORM set_config(${literal(key)}, ${literal(wanted[key])}, true); EXECUTE format(${literal(`${target} SET ${name.replaceAll("%", "%%")} FROM CURRENT`)}, current_database()); PERFORM set_config(${literal(key)}, coalesce(previous, ''), true); END;`
      : `EXECUTE format(${literal(`${target} RESET ${name.replaceAll("%", "%%")}`)}, current_database());`;
    return [{ label: `${label}: configuração ${key}`, sql: attempt(change, `${label} ${key}`), serverRoles }];
  });
}

const ATTRIBUTES = { superuser: "SUPERUSER", inherit: "INHERIT", createrole: "CREATEROLE", createdb: "CREATEDB", replication: "REPLICATION", bypassrls: "BYPASSRLS" };
const attributesSql = (attributes) =>
  [...Object.entries(ATTRIBUTES).map(([key, word]) => (attributes[key] ? word : `NO${word}`)), `CONNECTION LIMIT ${Number(attributes.connectionLimit)}`];

function changedAttributes(wanted, current) {
  const from = attributesSql(current);
  return attributesSql(wanted).filter((word, index) => word !== from[index]).join(" ");
}

function planRoles(wanted, current) {
  const changes = [];
  for (const [name, role] of Object.entries(wanted.roles)) {
    if (role.platform) continue;
    const existing = current.roles[name];
    const serverRoles = [name];
    if (!existing) {
      const words = attributesSql(role.attributes).filter((word) => word !== "NOSUPERUSER").join(" ");
      changes.push({ label: `papel ${name}: falta`, sql: attempt(`CREATE ROLE ${ident(name)} NOLOGIN ${words};`, `criar ${name}`), serverRoles });
    } else {
      const words = changedAttributes(role.attributes, existing.attributes);
      if (words) changes.push({ label: `papel ${name}: ${words}`, sql: attempt(`ALTER ROLE ${ident(name)} ${words};`, `alterar ${name}`), serverRoles });
      if (existing.login && !role.login) changes.push({ label: `papel ${name}: tem LOGIN a mais`, sql: attempt(`ALTER ROLE ${ident(name)} NOLOGIN;`, `alterar ${name}`), serverRoles });
    }
    const quoted = ident(name).replaceAll("%", "%%");
    changes.push(...settingChanges(`papel ${name}`, `ALTER ROLE ${quoted}`, role.settings, existing?.settings ?? {}, serverRoles));
    changes.push(...settingChanges(`papel ${name} neste banco`, `ALTER ROLE ${quoted} IN DATABASE %1$I`, role.databaseSettings, existing?.databaseSettings ?? {}));
  }
  return changes;
}

function planMemberships(wanted, current) {
  return [...new Set([...Object.keys(wanted.memberships), ...Object.keys(current.memberships)])].sort().flatMap((key) => {
    const [want, have] = [wanted.memberships[key], current.memberships[key]];
    const { role, member } = want ?? have;
    if (equal(want ?? null, have ?? null) || (!want && member === "@db")) return [];
    const label = `participação de ${member} em ${role}`;
    if (role === "@db") return [{ label: `${member} ${have ? "participa" : "não participa"} do papel dono do banco, ao contrário da cópia: confira`, platform: true }];
    if (!want && (!wanted.roles[role] || !wanted.roles[member])) {
      return wanted.roles[role] && !wanted.roles[role].platform ? [{ label: `${label}: ${member} não está no retrato, confira`, platform: true }] : [];
    }
    const revoke = have ? `REVOKE ${ident(role)} FROM ${roleSql(member)};` : "";
    const options = want && `${want.admin ? "ADMIN TRUE, " : ""}INHERIT ${want.inherit}, SET ${want.set}`;
    const grant = want ? `GRANT ${ident(role)} TO ${roleSql(member)} WITH ${options};` : "";
    const platform = Boolean(want && !have && wanted.roles[role]?.platform);
    return [{ label: `${label}: ${want ? "difere" : "a mais"}`, sql: attempt(revoke + grant, label), platform, serverRoles: member === "@db" ? undefined : [role, member] }];
  });
}

function aclChanges(wantedAcl, currentAcl, { label, on, prefix = "", missingRole }) {
  const changes = [];
  for (const key of [...new Set([...Object.keys(currentAcl), ...Object.keys(wantedAcl)])].sort()) {
    const [want, have] = [wantedAcl[key], currentAcl[key]];
    if (want === have) continue;
    const split = key.lastIndexOf(" ");
    const grantee = key.slice(0, split);
    const privilege = key.slice(split + 1);
    const column = on.column ? ` (${on.column})` : "";
    const target = `${privilege}${column} ON ${on.target}`;
    if (want === undefined) changes.push({ label: `${label}: ${grantee} tem ${privilege} a mais`, sql: `${prefix}REVOKE ${target} FROM ${roleSql(grantee)};` });
    else if (missingRole(grantee)) changes.push({ label: `${label}: ${grantee} não existe aqui para receber ${privilege}`, platform: true });
    else if (have && !want) changes.push({ label: `${label}: ${grantee} pode repassar ${privilege}`, sql: `${prefix}REVOKE GRANT OPTION FOR ${target} FROM ${roleSql(grantee)};` });
    else changes.push({ label: `${label}: falta ${privilege} para ${grantee}`, sql: `${prefix}GRANT ${target} TO ${roleSql(grantee)}${want ? " WITH GRANT OPTION" : ""};` });
  }
  return changes;
}

const withoutOwners = (acl, owners) => Object.fromEntries(Object.entries(acl).filter(([key]) => !owners.some((owner) => key.startsWith(`${owner} `))));
const objectKey = (object) => `${object.kind} ${object.name}${object.column ? ` coluna ${object.column}` : ""}`.trim();
const defaultKey = (entry) => `${entry.type} de ${entry.owner} em ${entry.schema || "todo o banco"}`;

function planObjects(wanted, current, missingRole) {
  const changes = [];
  const have = new Map(current.objects.map((object) => [objectKey(object), object]));
  const want = new Map(wanted.objects.map((object) => [objectKey(object), object]));
  for (const key of [...new Set([...want.keys(), ...have.keys()])].sort()) {
    let [from, to] = [have.get(key), want.get(key)];
    const kind = (from ?? to).kind;
    if (kind === "COLUMN") {
      const table = `TABLE ${(from ?? to).name}`;
      if (!have.has(table) || !want.has(table)) continue;
      from ??= { ...to, owner: have.get(table).owner, acl: {} };
      to ??= { ...from, owner: want.get(table).owner, acl: {} };
    }
    if (!from) {
      changes.push({ label: `${key}: não existe no banco restaurado`, platform: to.platform });
      continue;
    }
    if (!to) {
      changes.push({ label: `${key}: não existia no banco copiado`, platform: from.platform });
      continue;
    }
    const target = kind === "DATABASE" ? `DATABASE ${ident(current.databaseName)}` : `${kind === "COLUMN" ? "TABLE" : kind} ${from.name}`;
    if (from.owner !== to.owner && kind !== "COLUMN") {
      const platform = from.platform || to.platform;
      changes.push({ label: `${key}: dono ${from.owner}, era ${to.owner}`, platform, sql: platform ? undefined : `ALTER ${target} OWNER TO ${roleSql(to.owner)};` });
    }
    const owners = from.platform || to.platform ? [from.owner, to.owner] : [];
    const differences = aclChanges(withoutOwners(to.acl, owners), withoutOwners(from.acl, owners), { label: key, on: { target, column: from.column }, missingRole });
    changes.push(...(from.platform ? differences.map(({ label }) => ({ label, platform: true })) : differences));
  }
  return changes;
}

function planDefaults(wanted, current, missingRole) {
  const changes = [];
  const have = new Map(current.defaults.map((entry) => [defaultKey(entry), entry]));
  const want = new Map(wanted.defaults.map((entry) => [defaultKey(entry), entry]));
  for (const key of [...new Set([...want.keys(), ...have.keys()])].sort()) {
    const [from, to] = [have.get(key), want.get(key)];
    if ((!to && from.builtin) || (!from && to.builtin)) continue;
    const { owner, schema, type, platform } = from ?? to;
    const prefix = `ALTER DEFAULT PRIVILEGES FOR ROLE ${roleSql(owner)}${schema ? ` IN SCHEMA ${schema}` : ""} `;
    const differences = aclChanges(to?.acl ?? {}, from?.acl ?? {}, { label: `padrão de ${key}`, on: { target: type }, prefix, missingRole });
    changes.push(...(platform ? differences.map(({ label }) => ({ label, platform: true })) : differences));
  }
  return changes;
}

function planRowSecurity(wanted, current) {
  return [...new Set([...Object.keys(wanted.rowSecurity), ...Object.keys(current.rowSecurity)])].sort()
    .filter((table) => !equal(wanted.rowSecurity[table] ?? null, current.rowSecurity[table] ?? null))
    .map((table) => ({ label: `RLS de ${table}: difere` }));
}

export const missingRoles = (wanted, current) => Object.keys(wanted.roles).filter((name) => !wanted.roles[name].platform && !current.roles[name]);

export const planMissingRoles = (wanted, current) => {
  const missing = missingRoles(wanted, current);
  return planRoles(wanted, current).filter((change) => change.serverRoles?.some((name) => missing.includes(name)));
};

export const foreignObjects = (access) => access.objects.filter(({ kind, name }) => kind !== "DATABASE" && !(kind === "SCHEMA" && name === "public"));

export function planAccess(wanted, current) {
  const missingRole = (name) => Boolean(wanted.roles[name]?.platform && !current.roles[name]);
  return [
    ...planRoles(wanted, current),
    ...planMemberships(wanted, current),
    ...settingChanges("banco", "ALTER DATABASE %1$I", wanted.databaseSettings, current.databaseSettings),
    ...planObjects(wanted, current, missingRole),
    ...planDefaults(wanted, current, missingRole),
    ...planRowSecurity(wanted, current),
  ];
}

export const rolesWithoutLogin = (wanted, current) =>
  Object.entries(wanted.roles).filter(([name, role]) => !role.platform && role.login && !current.roles[name]?.login).map(([name]) => name);

export function accessSummary(access) {
  return {
    roles: Object.values(access.roles).filter((role) => !role.platform).length,
    objects: access.objects.length,
    grants: access.objects.reduce((total, object) => total + Object.keys(object.acl).length, 0),
    policies: Object.values(access.rowSecurity).reduce((total, table) => total + Object.keys(table.policies ?? {}).length, 0),
  };
}
