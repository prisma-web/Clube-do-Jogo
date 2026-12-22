import { SearchScreen } from "@/components/search/search-screen";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("buscar", "/jogos", "Buscar");

export default function SearchPage() {
  return <SearchScreen />;
}
