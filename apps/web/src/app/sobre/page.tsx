import { AboutContent } from "@/components/about/about-content";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("sobre", "/sobre", "Sobre");

export default function AboutPage() {
  return <AboutContent />;
}
