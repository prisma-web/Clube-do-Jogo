import { clubMetadata } from "@/lib/share-preview/pages";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return clubMetadata((await params).slug);
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
