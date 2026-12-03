import { canShare, copyText } from "./invites";

export async function shareLink(data: { title: string; url: string }): Promise<"shared" | "copied" | "failed"> {
  if (canShare()) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "shared";
    }
  }
  return (await copyText(data.url)) ? "copied" : "failed";
}
