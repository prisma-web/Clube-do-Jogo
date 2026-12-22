import { HomeScreen } from "@/components/home/home-screen";
import { readHomeSeed } from "@/lib/page-seed";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("inicio", "/inicio", "Início");

export const revalidate = 3600;

export default async function InicioPage() {
  return <HomeScreen seed={await readHomeSeed()} />;
}
