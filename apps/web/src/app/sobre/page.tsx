import { Landing } from "@/components/landing/landing";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("landing", "/", "Sobre");

export default function AboutPage() {
  return <Landing />;
}
