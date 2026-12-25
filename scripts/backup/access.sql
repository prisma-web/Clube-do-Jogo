WITH RECURSIVE db AS (
  SELECT oid, datname, datdba, coalesce(datacl, acldefault('d', datdba)) AS acl
  FROM pg_database WHERE datname = current_database()
),
roles AS (
  SELECT r.oid,
         CASE WHEN r.oid = db.datdba OR r.rolname = 'pg_database_owner' THEN '@db' ELSE r.rolname::text END AS name,
         r.oid <> db.datdba AND r.rolname <> 'pg_database_owner' AND (r.rolsuper OR r.rolname ~ '^(pg|neon|databricks)_') AS platform,
         jsonb_build_object('superuser', r.rolsuper, 'inherit', r.rolinherit, 'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb,
           'replication', r.rolreplication, 'bypassrls', r.rolbypassrls, 'connectionLimit', r.rolconnlimit) AS attributes,
         r.rolcanlogin AS login
  FROM pg_roles r CROSS JOIN db
  UNION ALL
  SELECT 0, 'PUBLIC', false, '{}', false
),
schemas AS (
  SELECT oid, nspname, nspowner, nspacl FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'
),
objects(kind, name, col, owner, acl) AS (
  SELECT 'DATABASE', '', '', datdba, acl FROM db
  UNION ALL
  SELECT 'SCHEMA', quote_ident(nspname), '', nspowner, coalesce(nspacl, acldefault('n', nspowner)) FROM schemas
  UNION ALL
  SELECT CASE c.relkind WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, format('%I.%I', n.nspname, c.relname), '', c.relowner,
         coalesce(c.relacl, acldefault(CASE c.relkind WHEN 'S' THEN 's' ELSE 'r' END::"char", c.relowner))
  FROM pg_class c JOIN schemas n ON n.oid = c.relnamespace WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
  UNION ALL
  SELECT 'COLUMN', format('%I.%I', n.nspname, c.relname), quote_ident(a.attname), c.relowner, a.attacl
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN schemas n ON n.oid = c.relnamespace
  WHERE a.attacl IS NOT NULL AND NOT a.attisdropped
  UNION ALL
  SELECT 'ROUTINE', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)), '', p.proowner,
         coalesce(p.proacl, acldefault('f', p.proowner))
  FROM pg_proc p JOIN schemas n ON n.oid = p.pronamespace
  UNION ALL
  SELECT 'TYPE', format('%I.%I', n.nspname, t.typname), '', t.typowner, coalesce(t.typacl, acldefault('T', t.typowner))
  FROM pg_type t JOIN schemas n ON n.oid = t.typnamespace LEFT JOIN pg_class c ON c.oid = t.typrelid
  WHERE t.typtype IN ('c', 'd', 'e', 'r') AND (c.oid IS NULL OR c.relkind = 'c')
),
default_types(code, acl_code, name) AS (
  VALUES ('r'::"char", 'r'::"char", 'TABLES'), ('S', 's', 'SEQUENCES'), ('f', 'f', 'FUNCTIONS'), ('T', 'T', 'TYPES'), ('n', 'n', 'SCHEMAS')
),
defaults(owner, schema, type, acl, builtin) AS (
  SELECT o.owner, '', t.name, coalesce(d.defaclacl, acldefault(t.acl_code, o.owner)), d.oid IS NULL
  FROM (SELECT datdba AS owner FROM db UNION SELECT oid FROM roles WHERE NOT platform AND name NOT IN ('@db', 'PUBLIC') UNION SELECT defaclrole FROM pg_default_acl) o
  CROSS JOIN default_types t
  LEFT JOIN pg_default_acl d ON d.defaclrole = o.owner AND d.defaclnamespace = 0 AND d.defaclobjtype = t.code
  UNION ALL
  SELECT d.defaclrole, quote_ident(n.nspname), t.name, d.defaclacl, false
  FROM pg_default_acl d JOIN schemas n ON n.oid = d.defaclnamespace JOIN default_types t ON t.code = d.defaclobjtype
),
entries AS (
  SELECT 'object' AS source, o.kind AS a, o.name AS b, o.col AS c, o.owner, r.name AS grantee, x.privilege_type AS privilege, bool_or(x.is_grantable) AS grantable, false AS builtin
  FROM objects o LEFT JOIN LATERAL aclexplode(o.acl) x ON true LEFT JOIN roles r ON r.oid = x.grantee
  GROUP BY 2, 3, 4, 5, 6, 7
  UNION ALL
  SELECT 'default', d.type, d.schema, '', d.owner, r.name, x.privilege_type, bool_or(x.is_grantable), bool_and(d.builtin)
  FROM defaults d LEFT JOIN LATERAL aclexplode(d.acl) x ON true LEFT JOIN roles r ON r.oid = x.grantee
  GROUP BY 2, 3, 4, 5, 6, 7
),
grants AS (
  SELECT e.source, e.a, e.b, e.c, o.name AS owner, o.platform, bool_and(e.builtin) AS builtin,
         coalesce(jsonb_object_agg(e.grantee || ' ' || e.privilege, e.grantable) FILTER (WHERE e.privilege IS NOT NULL), '{}') AS acl
  FROM entries e JOIN roles o ON o.oid = e.owner
  GROUP BY 1, 2, 3, 4, 5, 6
),
settings AS (
  SELECT s.setrole, s.setdatabase <> 0 AS in_database, jsonb_object_agg(split_part(v, '=', 1), substr(v, strpos(v, '=') + 1)) AS entries
  FROM pg_db_role_setting s CROSS JOIN db CROSS JOIN LATERAL unnest(s.setconfig) v
  WHERE s.setdatabase IN (0, db.oid)
  GROUP BY 1, 2
)
SELECT jsonb_build_object(
  'version', 1,
  'connectedAsOwner', (SELECT datdba = current_user::regrole FROM db),
  'databaseName', (SELECT datname FROM db),
  'databaseSettings', coalesce((SELECT entries FROM settings WHERE setrole = 0 AND in_database), '{}'),
  'roles', (SELECT jsonb_object_agg(r.name, jsonb_build_object('platform', r.platform, 'login', r.login, 'attributes', r.attributes,
      'settings', coalesce((SELECT entries FROM settings s WHERE s.setrole = r.oid AND NOT s.in_database), '{}'),
      'databaseSettings', coalesce((SELECT entries FROM settings s WHERE s.setrole = r.oid AND s.in_database), '{}')))
    FROM roles r WHERE r.oid <> 0 AND r.name <> '@db'),
  'memberships', coalesce((SELECT jsonb_object_agg(m.role || ' ' || m.member, jsonb_build_object('role', m.role, 'member', m.member, 'admin', m.admin, 'inherit', m.inherit, 'set', m.can_set))
    FROM (SELECT g.name AS role, u.name AS member, bool_or(a.admin_option AND u.name <> '@db') AS admin, bool_or(a.inherit_option) AS inherit, bool_or(a.set_option) AS can_set
          FROM pg_auth_members a JOIN roles g ON g.oid = a.roleid JOIN roles u ON u.oid = a.member
          WHERE NOT u.platform GROUP BY 1, 2) m
    WHERE m.inherit OR m.can_set), '{}'),
  'objects', (SELECT jsonb_agg(jsonb_build_object('kind', a, 'name', b, 'column', c, 'owner', owner, 'platform', platform, 'acl', acl) ORDER BY a, b, c) FROM grants WHERE source = 'object'),
  'defaults', (SELECT jsonb_agg(jsonb_build_object('type', a, 'schema', b, 'owner', owner, 'platform', platform, 'builtin', builtin, 'acl', acl) ORDER BY owner, a, b) FROM grants WHERE source = 'default'),
  'rowSecurity', coalesce((SELECT jsonb_object_agg(format('%I.%I', n.nspname, c.relname), jsonb_build_object('enabled', c.relrowsecurity, 'forced', c.relforcerowsecurity,
      'policies', (SELECT jsonb_object_agg(p.polname, jsonb_build_object('command', p.polcmd, 'permissive', p.polpermissive,
          'roles', (SELECT jsonb_agg(r.name ORDER BY r.name) FROM roles r WHERE r.oid = ANY (p.polroles)),
          'using', pg_get_expr(p.polqual, p.polrelid), 'check', pg_get_expr(p.polwithcheck, p.polrelid)))
        FROM pg_policy p WHERE p.polrelid = c.oid)))
    FROM pg_class c JOIN schemas n ON n.oid = c.relnamespace
    WHERE c.relrowsecurity OR c.relforcerowsecurity OR EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)), '{}')
);
