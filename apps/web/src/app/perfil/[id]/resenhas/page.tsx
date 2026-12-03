"use client";

import { useParams } from "next/navigation";
import { ProfileReviewsScreen } from "@/components/diary/profile-pages";

export default function ProfileReviewsPage() {
  const params = useParams<{ id: string }>();
  return <ProfileReviewsScreen profileId={params.id} />;
}
