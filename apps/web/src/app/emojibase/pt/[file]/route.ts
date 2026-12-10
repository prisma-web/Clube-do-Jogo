import data from "emojibase-data/pt/data.json";
import messages from "emojibase-data/pt/messages.json";

const files: Record<string, unknown> = { "data.json": data, "messages.json": messages };

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(files).map((file) => ({ file }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return Response.json(files[(await params).file]);
}
