import { apkAssetName, githubReleasesUrl, releaseAssetUrl, releaseTagOfPage, RELEASES_REPO } from "@clube-do-jogo/domain";

const FOUND = "public, s-maxage=600, stale-while-revalidate=86400";
const FALLBACK = "public, s-maxage=60";
const LIMIT_MS = 4000;

const moved = (location: string, cache: string) => new Response(null, { status: 307, headers: { Location: location, "Cache-Control": cache } });

export async function GET() {
  const releases = githubReleasesUrl(RELEASES_REPO);
  try {
    const page = await fetch(`${releases}/latest`, { method: "HEAD", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS) });
    const tag = releaseTagOfPage(page.headers.get("location"));
    if (tag) return moved(releaseAssetUrl(releases, tag, apkAssetName(tag)), FOUND);
  } catch (error) {
    console.warn("Não foi possível descobrir o último APK:", error);
  }
  return moved(`${releases}/latest`, FALLBACK);
}
