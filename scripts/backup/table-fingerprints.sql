SET default_transaction_read_only = on;
SET TimeZone = 'UTC';
SET extra_float_digits = 1;
SELECT format('%I.%I', n.nspname, c.relname) AS table_name,
       (xpath('/row/n/text()', x.result))[1]::text AS row_count,
       (xpath('/row/h/text()', x.result))[1]::text AS content_md5
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL (
  SELECT query_to_xml(format('SELECT count(*) AS n, md5(coalesce(string_agg(md5(fingerprint_row::text), %L ORDER BY md5(fingerprint_row::text)), %L)) AS h FROM %s fingerprint_row', '', '', c.oid::regclass), false, true, '') AS result
) x
WHERE c.relkind = 'r'
  AND n.nspname IN ('public', 'private', 'cgdb', 'app_migrations', 'auth_compat')
ORDER BY 1;
