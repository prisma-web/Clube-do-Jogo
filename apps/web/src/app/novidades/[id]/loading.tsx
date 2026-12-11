"use client";

import { useParams } from "next/navigation";
import { StaffPostScreen } from "@/components/home/staff-post-screen";

export default function StaffPostLoading() {
  return <StaffPostScreen id={useParams<{ id: string }>().id} />;
}
