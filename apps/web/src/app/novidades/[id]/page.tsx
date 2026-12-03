import type { Metadata } from "next";
import { StaffPostScreen } from "@/components/home/staff-post-screen";

export const metadata: Metadata = { title: "Novidade" };

export default async function StaffPostPage({ params }: { params: Promise<{ id: string }> }) {
  return <StaffPostScreen id={(await params).id} />;
}
