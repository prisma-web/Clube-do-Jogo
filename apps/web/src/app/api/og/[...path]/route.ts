import { shareImageResponse } from "@/lib/share-preview/respond";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return shareImageResponse(request, (await params).path ?? []);
}
