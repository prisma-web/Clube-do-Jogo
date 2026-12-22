import ListPage from "@/components/diary/list-page";
import { listMetadata } from "@/lib/share-preview/pages";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return listMetadata((await params).id);
}

export default function Page() {
  return <ListPage />;
}
