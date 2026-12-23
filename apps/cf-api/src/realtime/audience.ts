import { lowerUuid } from "./notifications";
import { eq, rowsOf, type Postgrest, type PostgrestRow } from "./postgrest";

export type EventContent = { message: PostgrestRow; readers: readonly string[] };

const MAX_MEMBERS = 500;
const MAX_BLOCKS = 100;

async function read(db: Postgrest, table: string, query: Record<string, string>): Promise<PostgrestRow[] | null> {
  const result = await db.call("GET", table, { query: new URLSearchParams(query) }).catch(() => null);
  return result?.ok ? rowsOf(result.body) : null;
}

function peopleShown(message: PostgrestRow): string[] | null {
  const author = lowerUuid(message.user_id);
  if (!author || !Array.isArray(message.reactions) || message.reactions.length) return null;
  if (!message.parent_id) return [author];
  const quoted = lowerUuid((message.parent as PostgrestRow | null)?.user_id);
  return quoted ? [...new Set([author, quoted])] : null;
}

export async function messageContent({ db, service }: { db: Postgrest; service: Postgrest }, table: string, message: PostgrestRow): Promise<EventContent | undefined> {
  const club = lowerUuid(message.club_id);
  const shown = peopleShown(message);
  if (!club || !shown) return undefined;
  const list = `in.(${shown.join(",")})`;
  const [members, blocks, quote] = await Promise.all([
    read(service, "club_memberships", { select: "user_id", club_id: eq(club), status: "eq.active", limit: String(MAX_MEMBERS) }),
    read(service, "user_blocks", { select: "user_id,blocked_user_id", or: `(user_id.${list},blocked_user_id.${list})`, limit: String(MAX_BLOCKS) }),
    message.parent_id ? read(db, table, { select: "id", id: eq(String(message.parent_id)) }) : null,
  ]);
  if (message.parent_id && !quote?.length) return undefined;
  if (!members || !blocks || blocks.length >= MAX_BLOCKS) return undefined;
  const readers = new Set(members.flatMap((row) => lowerUuid(row.user_id) ?? []));
  if (!shown.every((person) => readers.has(person))) return undefined;
  for (const { user_id, blocked_user_id } of blocks) for (const person of [user_id, blocked_user_id]) readers.delete(String(person).toLowerCase());
  return { message, readers: [...readers] };
}
