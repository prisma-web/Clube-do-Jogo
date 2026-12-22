import type { Metadata } from "next";
import { sharePages } from "@clube-do-jogo/domain";
import { Landing } from "@/components/landing/landing";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export async function generateMetadata(): Promise<Metadata> {
  return { ...(await sitePageMetadata("landing", "/")), title: { absolute: sharePages.landing.title } };
}

export default function Home() {
  return <Landing home />;
}
