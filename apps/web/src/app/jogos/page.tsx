import { SearchScreen } from "@/components/search/search-screen";
import { readCatalogSeed } from "@/lib/page-seed";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("buscar", "/jogos", "Buscar");

export const revalidate = 3600;

export default async function SearchPage() {
  return <SearchScreen seed={await readCatalogSeed()} />;
}
