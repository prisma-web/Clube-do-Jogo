import { HomeScreen } from "@/components/home/home-screen";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("inicio", "/inicio", "Início");

export default function InicioPage() {
  return <HomeScreen />;
}
