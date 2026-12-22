import { profileMetadata } from "@/lib/share-preview/pages";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return profileMetadata((await params).id);
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
