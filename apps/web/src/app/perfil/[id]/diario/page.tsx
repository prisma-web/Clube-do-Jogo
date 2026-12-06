"use client";

import { useParams } from "next/navigation";
import { ProfileDiaryScreen } from "@/components/diary/profile-pages";

export default function ProfileDiaryPage() {
  const params = useParams<{ id: string }>();
  return <ProfileDiaryScreen profileId={params.id} />;
}
