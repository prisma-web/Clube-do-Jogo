import { createClient } from "@/lib/supabase/server";
// Stable legacy aliases preserve existing user_platforms preferences without provider calls.
const platforms = [
  { id: 6, name: "PC", abbreviation: "PC" },
  { id: 48, name: "PlayStation 4", abbreviation: "PS4" },
  { id: 167, name: "PlayStation 5", abbreviation: "PS5" },
  { id: 49, name: "Xbox One", abbreviation: "XOne" },
  { id: 169, name: "Xbox Series X|S", abbreviation: "XSX" },
  { id: 130, name: "Nintendo Switch", abbreviation: "Switch" },
  { id: 3, name: "Linux", abbreviation: "Linux" },
  { id: 14, name: "macOS", abbreviation: "Mac" },
];
export async function GET(request: Request) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user)
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") || "").toLowerCase();
  return Response.json(
    platforms
      .filter((p) => p.name.toLowerCase().includes(q))
      .map((p) => ({ ...p, igdb_platform_id: p.id })),
  );
}
