"use client";

import { useParams } from "next/navigation";
import { ProfileListsScreen } from "@/components/diary/profile-pages";

export default function ProfileListsPage() {
  const params = useParams<{ id: string }>();
  return <ProfileListsScreen profileId={params.id} />;
}
