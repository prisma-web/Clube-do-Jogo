import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentLab, dbContainer } from "./lib/lab.mjs";
import { assertOwnStack, capture } from "./lib/ownership.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
const container = dbContainer(lab);
if (capture("docker", ["inspect", "--format", "{{.State.Running}} {{index .Config.Labels \"com.supabase.cli.project\"}}", container]) !== `true ${lab.projectId}`)
  throw Error(`${container} is not a running container of ${lab.projectId}`);
const { slug } = JSON.parse(readFileSync(join(evidence, "flow/hop1.json"), "utf8")).club;
if (!/^[a-z0-9-]{1,80}$/.test(slug)) throw Error(`unusable club slug ${slug}`);

const query = `
with club as (select id, slug, name, created_by, created_at from public.clubs where slug = :'slug')
select json_build_object(
  'container', :'container',
  'database', current_database(),
  'queriedAt', now(),
  'club', (select row_to_json(club) from club),
  'invites', coalesce((select json_agg(i order by i.created_at) from (
    select id, club_id, token_hash, code_hash, uses, max_uses, revoked_at, created_at
    from public.club_invites where club_id = (select id from club)) i), '[]'::json),
  'memberships', coalesce((select json_agg(m order by m.joined_at) from (
    select user_id, role, status, joined_at
    from public.club_memberships where club_id = (select id from club)) m), '[]'::json)
);
`;
const output = execFileSync(
  "docker",
  ["exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1", "-v", `slug=${slug}`, "-v", `container=${container}`, "-f", "-"],
  { input: query, encoding: "utf8", timeout: 60000 },
);
const state = JSON.parse(output.trim());
if (!state.club) throw Error(`club ${slug} is not in ${container}`);
writeFileSync(join(evidence, "flow/state.json"), JSON.stringify(state, null, 2) + "\n");
console.log(`${container}: club ${state.club.slug}, ${state.invites.length} invites, ${state.memberships.length} memberships`);
for (const row of state.memberships) console.log(`  ${row.user_id} ${row.role} ${row.status} ${row.joined_at}`);
