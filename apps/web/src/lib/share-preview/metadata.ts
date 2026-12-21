import type { Metadata } from "next";
import { SHARE_IMAGE_SIZE, SHARE_SITE_NAME, sharePages, type ShareText } from "@clube-do-jogo/domain";

export interface SharePage {
  path: string;
  text: ShareText;
  image: string;
  tab?: string;
}

export function shareMetadata(site: string, { path, text, image, tab }: SharePage): Metadata {
  const url = new URL(path, site).href;
  const picture = { url: new URL(image, site).href, ...SHARE_IMAGE_SIZE, alt: text.alt, type: "image/jpeg" };
  return {
    ...(tab ? { title: tab } : {}),
    description: text.description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: SHARE_SITE_NAME,
      url,
      title: text.title,
      description: text.description,
      images: [picture],
    },
    twitter: {
      card: "summary_large_image",
      title: text.title,
      description: text.description,
      images: [{ url: picture.url, alt: text.alt }],
    },
  };
}

export const neutralSharePage = (path: string, image: string): SharePage => ({ path, text: sharePages.inicio, image });

export function withinTime<T>(work: () => Promise<T>, limit: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), limit);
  });
  const done = work().catch((error: unknown) => {
    console.error("Prévia de link sem metadados:", error);
    return null;
  });
  return Promise.race([done, late]).finally(() => clearTimeout(timer));
}
